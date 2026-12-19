import User from '../models/User.js';
import Store from '../models/Store.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import { env } from '../config/env.js';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from '../utils/constants.js';

const sumCounts = (grouped, statuses) =>
  grouped
    .filter((entry) => statuses.includes(entry._id))
    .reduce((total, entry) => total + entry.count, 0);

/** Admin overview: every counter comes from an aggregation, never constants (ADM-1). */
export async function adminStats() {
  const since = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);

  const [roleCounts, orderFacets, totalProducts, totalStores, paidRevenue] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    Order.aggregate([
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          perDay: [
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Product.countDocuments(),
    Store.countDocuments(),
    Payment.aggregate([
      { $match: { status: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const byStatus = orderFacets?.[0]?.byStatus ?? [];
  const statusMap = Object.fromEntries(byStatus.map((entry) => [entry._id, entry.count]));
  const countFor = (status) => statusMap[status] ?? 0;

  return {
    totalCustomers: roleCounts.find((entry) => entry._id === 'user')?.count ?? 0,
    totalManagers: roleCounts.find((entry) => entry._id === 'manager')?.count ?? 0,
    totalAdmins: roleCounts.find((entry) => entry._id === 'admin')?.count ?? 0,
    totalStores,
    totalProducts,
    totalOrders: byStatus.reduce((total, entry) => total + entry.count, 0),
    pendingOrders: sumCounts(byStatus, ACTIVE_ORDER_STATUSES),
    deliveredOrders: countFor(ORDER_STATUS.DELIVERED),
    cancelledOrders: countFor(ORDER_STATUS.CANCELLED),
    totalRevenue: paidRevenue?.[0]?.total ?? 0,
    ordersPerDay: (orderFacets?.[0]?.perDay ?? []).map((entry) => ({ date: entry._id, count: entry.count })),
    lowStockProducts: await Product.countDocuments({ stock: { $gt: 0, $lte: env.lowStockThreshold } }),
    outOfStockProducts: await Product.countDocuments({ stock: 0 }),
  };
}

/** Store Manager overview scoped to a single store (MGR-1, BR-3). */
export async function managerStats(storeId) {
  const threshold = env.lowStockThreshold;

  const [productBuckets, statusGroups, salesGroups, topProducts, recentOrders] = await Promise.all([
    Product.aggregate([
      { $match: { storeId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          // Disjoint buckets: available + lowStock + outOfStock === total.
          available: { $sum: { $cond: [{ $gt: ['$stock', threshold] }, 1, 0] } },
          lowStock: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', threshold] }] }, 1, 0] } },
          outOfStock: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } },
          inactive: { $sum: { $cond: [{ $eq: ['$isActive', false] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([{ $match: { storeId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { storeId, paymentStatus: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, total: { $sum: '$pricing.total' }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { storeId, status: { $ne: ORDER_STATUS.CANCELLED } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.productId',
          name: { $first: '$items.name' },
          unitsSold: { $sum: '$items.qty' },
          revenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } },
        },
      },
      { $sort: { unitsSold: -1 } },
      { $limit: 5 },
    ]),
    Order.find({ storeId })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('customerId', 'name photoURL')
      .select('orderNo status paymentStatus paymentMethod pricing.total createdAt items'),
  ]);

  const buckets = productBuckets[0] || { total: 0, available: 0, lowStock: 0, outOfStock: 0, inactive: 0 };
  const statusMap = Object.fromEntries((statusGroups || []).map((entry) => [entry._id, entry.count]));
  const countFor = (status) => statusMap[status] ?? 0;

  return {
    products: {
      total: buckets.total,
      available: buckets.available,
      lowStock: buckets.lowStock,
      outOfStock: buckets.outOfStock,
      inactive: buckets.inactive,
    },
    orders: {
      total: (statusGroups || []).reduce((total, entry) => total + entry.count, 0),
      pending: sumCounts(statusGroups || [], ACTIVE_ORDER_STATUSES),
      completed: countFor(ORDER_STATUS.DELIVERED),
      cancelled: countFor(ORDER_STATUS.CANCELLED),
      byStatus: statusMap,
    },
    totalSales: salesGroups?.[0]?.total ?? 0,
    paidOrders: salesGroups?.[0]?.orders ?? 0,
    topProducts: topProducts.map((entry) => ({
      productId: entry._id,
      name: entry.name,
      unitsSold: entry.unitsSold,
      revenue: Math.round(entry.revenue * 100) / 100,
    })),
    recentOrders: recentOrders.map((order) => ({
      id: order._id,
      orderNo: order.orderNo,
      customer: order.customerId ? { name: order.customerId.name, photoURL: order.customerId.photoURL } : null,
      total: order.pricing.total,
      itemCount: order.items.length,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
    })),
  };
}

/** Customer overview: totals by status plus the most recent orders (CUS-1). */
export async function customerStats(userId) {
  const [facets] = await Order.aggregate([
    { $match: { customerId: userId } },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        total: [{ $count: 'n' }],
        recent: [
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          { $lookup: { from: 'stores', localField: 'storeId', foreignField: '_id', as: 'store', pipeline: [{ $project: { name: 1 } }] } },
          { $unwind: { path: '$store', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              orderNo: 1,
              status: 1,
              paymentStatus: 1,
              paymentMethod: 1,
              total: '$pricing.total',
              createdAt: 1,
              storeName: '$store.name',
              items: { $slice: ['$items', 3] },
            },
          },
        ],
      },
    },
  ]);

  const byStatus = facets?.byStatus ?? [];
  const statusMap = Object.fromEntries(byStatus.map((entry) => [entry._id, entry.count]));

  return {
    total: facets?.total?.[0]?.n ?? 0,
    pending: sumCounts(byStatus, ACTIVE_ORDER_STATUSES),
    completed: statusMap[ORDER_STATUS.DELIVERED] ?? 0,
    cancelled: statusMap[ORDER_STATUS.CANCELLED] ?? 0,
    byStatus: statusMap,
    recentOrders: (facets?.recent ?? []).map((order) => ({
      id: order._id,
      orderNo: order.orderNo,
      storeName: order.storeName || '',
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      total: order.total,
      createdAt: order.createdAt,
      items: (order.items || []).map((item) => ({ name: item.name, qty: item.qty, imageUrl: item.imageUrl })),
    })),
  };
}
