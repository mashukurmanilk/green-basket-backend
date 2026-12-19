import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/User.js';
import Store from '../models/Store.js';
import Payment from '../models/Payment.js';
import { adminStats } from '../services/stats.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ADM-1: platform-wide overview from aggregation pipelines. */
export const stats = asyncHandler(async (req, res) => {
  res.json({ success: true, stats: await adminStats() });
});

/** ADM-2: every registered Store Manager with their store. */
export const listManagers = asyncHandler(async (req, res) => {
  const { q } = req.validatedQuery;
  const filter = { role: 'manager' };
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const managers = await User.find(filter).sort({ createdAt: -1 }).limit(200);
  const stores = await Store.find({ managerId: { $in: managers.map((manager) => manager._id) } });
  const storeMap = Object.fromEntries(stores.map((store) => [store.managerId.toString(), store]));

  res.json({
    success: true,
    items: managers.map((manager) => {
      const store = storeMap[manager._id.toString()];
      return {
        id: manager._id.toString(),
        name: manager.name,
        email: manager.email,
        photoURL: manager.photoURL,
        isActive: manager.isActive,
        createdAt: manager.createdAt,
        store: store ? { id: store._id.toString(), name: store.name, address: store.address } : null,
      };
    }),
  });
});

/** ADM-2b: activate / deactivate a manager (their products disappear publicly). */
export const setManagerStatus = asyncHandler(async (req, res) => {
  const manager = await User.findOne({ _id: req.validatedParams.id, role: 'manager' });
  if (!manager) throw ApiError.notFound('Store Manager not found');

  manager.isActive = req.body.isActive;
  await manager.save({ validateBeforeSave: false });

  res.json({
    success: true,
    message: `Manager account ${manager.isActive ? 'activated' : 'deactivated'}`,
    manager: {
      id: manager._id.toString(),
      name: manager.name,
      email: manager.email,
      isActive: manager.isActive,
    },
  });
});

/** ADM-3: payment transactions with an optional status filter. */
export const listTransactions = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery;
  const filter = status ? { status } : {};

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'orderId', select: 'orderNo status paymentMethod' })
      .populate({ path: 'customerId', select: 'name email' }),
    Payment.countDocuments(filter),
  ]);

  res.json({
    success: true,
    items: payments.map((payment) => ({
      id: payment._id.toString(),
      tranId: payment.tranId,
      valId: payment.valId || '',
      orderNo: payment.orderId?.orderNo || '',
      orderStatus: payment.orderId?.status || '',
      customer: payment.customerId
        ? { id: payment.customerId._id.toString(), name: payment.customerId.name, email: payment.customerId.email }
        : null,
      amount: payment.amount,
      status: payment.status,
      method: payment.method,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
    })),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasMore: page * limit < total,
  });
});
