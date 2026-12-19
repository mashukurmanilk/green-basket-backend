import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import Order from '../models/Order.js';
import { placeOrder, transitionOrder } from '../services/checkout.service.js';
import { customerStats as fetchCustomerStats } from '../services/stats.js';
import { CUSTOMER_CANCELABLE, ORDER_STATUS, PAYMENT_STATUS } from '../utils/constants.js';

function serializeOrder(order) {
  return {
    id: order._id.toString(),
    orderNo: order.orderNo,
    storeName: order.storeId?.name || '',
    storeLogo: order.storeId?.logo || '',
    items: order.items.map((item) => ({
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      price: item.price,
      discountPrice: item.discountPrice ?? null,
      imageUrl: item.imageUrl,
    })),
    itemCount: order.items.length,
    pricing: order.pricing,
    total: order.pricing.total,
    delivery: order.delivery,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    status: order.status,
    statusHistory: order.statusHistory,
    canCancel:
      CUSTOMER_CANCELABLE.includes(order.status) && order.paymentStatus === PAYMENT_STATUS.UNPAID,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

/**
 * CHK-1..4: re-price from the DB, reserve stock, snapshot the order and
 * create the Unpaid payment record. The cart is cleared for COD immediately;
 * online payments clear it only after gateway success.
 */
export const checkout = asyncHandler(async (req, res) => {
  const { delivery, paymentMethod } = req.body;
  const order = await placeOrder({ userId: req.user._id, delivery, paymentMethod });
  const populated = await Order.findById(order._id).populate('storeId', 'name logo');

  res.status(201).json({
    success: true,
    message:
      paymentMethod === 'COD'
        ? 'Order placed successfully'
        : 'Order created. Continue to payment to confirm it.',
    order: serializeOrder(populated),
    requiresPayment: paymentMethod !== 'COD',
  });
});

/** ORD-2: the customer's order history. */
export const myOrders = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery;
  const filter = { customerId: req.user._id, ...(status ? { status } : {}) };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('storeId', 'name logo'),
    Order.countDocuments(filter),
  ]);

  res.json({
    success: true,
    items: orders.map(serializeOrder),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasMore: page * limit < total,
  });
});

/** ORD-2b / BR-7: customers cancel only while the order is still Pending. */
export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.validatedParams.id, customerId: req.user._id });
  if (!order) throw ApiError.notFound('Order not found');

  if (!CUSTOMER_CANCELABLE.includes(order.status)) {
    throw ApiError.badRequest('Only pending orders can be cancelled. Please contact the store for help.');
  }

  await transitionOrder(order, ORDER_STATUS.CANCELLED, req.user, 'Cancelled by customer');
  const populated = await order.populate('storeId', 'name logo');

  res.json({ success: true, message: 'Order cancelled', order: serializeOrder(populated) });
});

/** CUS-1: dashboard overview numbers, straight from aggregations. */
export const customerStats = asyncHandler(async (req, res) => {
  const stats = await fetchCustomerStats(req.user._id);
  res.json({ success: true, stats });
});
