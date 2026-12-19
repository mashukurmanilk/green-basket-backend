import mongoose from 'mongoose';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import Store from '../models/Store.js';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Cart from '../models/Cart.js';
import { env } from '../config/env.js';
import { managerStats } from '../services/stats.js';
import { transitionOrder } from '../services/checkout.service.js';
import { isDiscounted } from '../services/pricing.js';
import { CUSTOMER_CANCELABLE, ORDER_STATUS } from '../utils/constants.js';

const { Types } = mongoose;

/** BR-3: a manager's store always comes from their authenticated record. */
async function getOwnStore(userId) {
  const store = await Store.findOne({ managerId: userId });
  if (!store) throw ApiError.notFound('No store is linked to your account yet');
  return store;
}

async function resolveCategory(value) {
  const category = Types.ObjectId.isValid(value)
    ? await Category.findById(value)
    : await Category.findOne({ slug: value });
  if (!category) throw ApiError.badRequest('Selected category does not exist');
  return category;
}

function assertDiscountValid(price, discountPrice) {
  if (discountPrice != null && price != null && discountPrice >= price) {
    throw ApiError.badRequest('Discount price must be lower than the regular price');
  }
}

function serializeProduct(product) {
  return {
    id: product._id.toString(),
    name: product.name,
    description: product.description,
    imageUrl: product.imageUrl,
    unit: product.unit,
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    onOffer: isDiscounted(product),
    stock: product.stock,
    isActive: product.isActive,
    category: product.categoryId
      ? { id: product.categoryId._id.toString(), name: product.categoryId.name, slug: product.categoryId.slug }
      : null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

function serializeOrder(order) {
  return {
    id: order._id.toString(),
    orderNo: order.orderNo,
    customer: order.customerId
      ? { id: order.customerId._id.toString(), name: order.customerId.name, photoURL: order.customerId.photoURL }
      : null,
    items: order.items.map((item) => ({ name: item.name, qty: item.qty, unit: item.unit, imageUrl: item.imageUrl })),
    itemCount: order.items.length,
    total: order.pricing.total,
    delivery: order.delivery,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    status: order.status,
    canCancel: CUSTOMER_CANCELABLE.includes(order.status) || order.status === ORDER_STATUS.CONFIRMED,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// My Store
// ---------------------------------------------------------------------------

export const getStore = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  res.json({ success: true, store });
});

export const updateStore = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const { name, address, logo } = req.body;

  if (name !== undefined) store.name = name;
  if (address !== undefined) store.address = address;
  if (logo !== undefined) store.logo = logo;

  await store.save();
  res.json({ success: true, message: 'Store updated', store });
});

// ---------------------------------------------------------------------------
// Product CRUD (own store only — MGR-2, MGR-3, MGR-6)
// ---------------------------------------------------------------------------

export const listProducts = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const { q, category, stock, page, limit } = req.validatedQuery;

  const filter = { storeId: store._id };
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: pattern }, { description: pattern }];
  }
  if (category) {
    const resolved = await resolveCategory(category);
    filter.categoryId = resolved._id;
  }
  if (stock === 'available') filter.stock = { $gt: env.lowStockThreshold };
  if (stock === 'low') filter.stock = { $gt: 0, $lte: env.lowStockThreshold };
  if (stock === 'out') filter.stock = 0;

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('categoryId', 'name slug'),
    Product.countDocuments(filter),
  ]);

  res.json({
    success: true,
    items: items.map(serializeProduct),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasMore: page * limit < total,
  });
});

export const createProduct = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const body = req.body;
  assertDiscountValid(body.price, body.discountPrice);

  const category = await resolveCategory(body.categoryId);
  const product = await Product.create({
    name: body.name,
    description: body.description,
    imageUrl: body.imageUrl,
    unit: body.unit,
    price: body.price,
    discountPrice: body.discountPrice ?? null,
    stock: body.stock,
    isActive: body.isActive,
    categoryId: category._id,
    storeId: store._id,
  });

  res.status(201).json({ success: true, message: 'Product added to your store', product: serializeProduct(product) });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const product = await Product.findOne({ _id: req.validatedParams.id, storeId: store._id });
  if (!product) throw ApiError.notFound('Product not found in your store');

  const body = req.body;
  const nextPrice = body.price !== undefined ? body.price : product.price;
  const nextDiscount = body.discountPrice !== undefined ? body.discountPrice : product.discountPrice;
  assertDiscountValid(nextPrice, nextDiscount);

  if (body.categoryId !== undefined) {
    const category = await resolveCategory(body.categoryId);
    product.categoryId = category._id;
  }
  for (const field of ['name', 'description', 'imageUrl', 'unit', 'price', 'stock', 'isActive']) {
    if (body[field] !== undefined) product[field] = body[field];
  }
  if (body.discountPrice !== undefined) product.discountPrice = body.discountPrice;

  await product.save();
  res.json({ success: true, message: 'Product updated', product: serializeProduct(product) });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const product = await Product.findOneAndDelete({ _id: req.validatedParams.id, storeId: store._id });
  if (!product) throw ApiError.notFound('Product not found in your store');

  // Remove the deleted product from every cart so checkout never breaks.
  await Cart.updateMany(
    { items: { $elemMatch: { productId: product._id } } },
    { $pull: { items: { productId: product._id } } },
  );
  await Cart.updateMany({ items: { $size: 0 }, storeId: { $ne: null } }, { $set: { storeId: null } });

  res.json({ success: true, message: 'Product deleted' });
});

// ---------------------------------------------------------------------------
// Dashboard and orders (MGR-1, MGR-4)
// ---------------------------------------------------------------------------

export const stats = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const data = await managerStats(store._id);
  res.json({ success: true, stats: data, store: { id: store._id.toString(), name: store.name } });
});

export const listOrders = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const { status, page, limit } = req.validatedQuery;

  const filter = { storeId: store._id, ...(status ? { status } : {}) };
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('customerId', 'name photoURL email'),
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

/** Status transitions validated against the state machine (incl. manager cancel). */
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const store = await getOwnStore(req.user._id);
  const { status } = req.body;

  const order = await Order.findOne({ _id: req.validatedParams.id, storeId: store._id });
  if (!order) throw ApiError.notFound('Order not found in your store');

  await transitionOrder(order, status, req.user, `Updated by store manager`);
  const populated = await order.populate('customerId', 'name photoURL email');

  res.json({ success: true, message: `Order marked ${status}`, order: serializeOrder(populated) });
});
