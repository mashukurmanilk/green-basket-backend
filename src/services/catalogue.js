import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Category from '../models/Category.js';
import Store from '../models/Store.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { isDiscounted } from './pricing.js';

const { Types } = mongoose;

/** Stores whose manager has been deactivated are hidden from public listings. */
export async function blockedStoreIds() {
  const inactiveManagers = await User.find({ role: 'manager', isActive: false }).select('_id');
  if (inactiveManagers.length === 0) return [];
  const stores = await Store.find({ managerId: { $in: inactiveManagers.map((u) => u._id) } }).select('_id');
  return stores.map((store) => store._id);
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { effectivePrice: 1 },
  price_desc: { effectivePrice: -1 },
  discount: { discountPct: -1, effectivePrice: 1 },
};

function emptyResult(query) {
  return { items: [], page: query.page, limit: query.limit, total: 0, totalPages: 0, hasMore: false };
}

export function shapeProduct(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description,
    imageUrl: doc.imageUrl,
    unit: doc.unit,
    price: doc.price,
    discountPrice: doc.discountPrice ?? null,
    effectivePrice: doc.effectivePrice ?? doc.price,
    discountPct: Number((doc.discountPct ?? 0).toFixed?.(4) ?? doc.discountPct ?? 0),
    onOffer: Boolean(doc.onOffer ?? isDiscounted(doc)),
    stock: doc.stock,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    store: doc.store
      ? { id: doc.store._id.toString(), name: doc.store.name, logo: doc.store.logo || '', address: doc.store.address || '' }
      : null,
    category: doc.category
      ? { id: doc.category._id.toString(), name: doc.category.name, slug: doc.category.slug, image: doc.category.image || '' }
      : null,
  };
}

/**
 * Advanced product search (Challenge 2): combinable text query, category,
 * store, price range, stock and offer filters plus sorting and pagination
 * (Challenge 4), all server-side via one aggregation pipeline.
 *
 * @param {{ q?: string, category?: string, store?: string, minPrice?: number,
 *           maxPrice?: number, inStock?: boolean, onOffer?: boolean,
 *           sort?: string, page?: number, limit?: number }} query
 */
export async function listProducts(query = {}) {
  const {
    q,
    category,
    store,
    minPrice,
    maxPrice,
    inStock,
    onOffer,
    sort = 'newest',
    page = 1,
    limit = 12,
  } = query;

  const blocked = await blockedStoreIds();
  const match = { isActive: true };

  if (store) {
    if (blocked.some((id) => id.toString() === store)) return emptyResult({ page, limit });
    match.storeId = new Types.ObjectId(store);
  } else if (blocked.length > 0) {
    match.storeId = { $nin: blocked };
  }

  if (category) {
    if (Types.ObjectId.isValid(category)) {
      match.categoryId = new Types.ObjectId(category);
    } else {
      const categoryDoc = await Category.findOne({ slug: category }).select('_id');
      if (!categoryDoc) return emptyResult({ page, limit });
      match.categoryId = categoryDoc._id;
    }
  }

  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    match.$or = [{ name: pattern }, { description: pattern }];
  }

  if (inStock) match.stock = { $gt: 0 };

  const computedMatch = {};
  if (minPrice !== undefined || maxPrice !== undefined) {
    computedMatch.effectivePrice = {};
    if (minPrice !== undefined) computedMatch.effectivePrice.$gte = minPrice;
    if (maxPrice !== undefined) computedMatch.effectivePrice.$lte = maxPrice;
  }
  if (onOffer) computedMatch.onOffer = true;

  const discountExpr = { $and: [{ $gt: ['$discountPrice', 0] }, { $lt: ['$discountPrice', '$price'] }] };
  const discountPctExpr = {
    $cond: [
      { $and: [discountExpr[0], discountExpr[1], { $gt: ['$price', 0] }] },
      { $divide: [{ $subtract: ['$price', '$discountPrice'] }, '$price'] },
      0,
    ],
  };

  const pipeline = [
    { $match: match },
    {
      $addFields: {
        onOffer: discountExpr,
        effectivePrice: { $cond: [discountExpr, '$discountPrice', { $ifNull: ['$price', 0] }] },
        discountPct: discountPctExpr,
      },
    },
    ...(Object.keys(computedMatch).length > 0 ? [{ $match: computedMatch }] : []),
    { $lookup: { from: 'stores', localField: 'storeId', foreignField: '_id', as: 'store', pipeline: [{ $project: { name: 1, logo: 1, address: 1 } }] } },
    { $lookup: { from: 'categories', localField: 'categoryId', foreignField: '_id', as: 'category', pipeline: [{ $project: { name: 1, slug: 1, image: 1 } }] } },
    { $unwind: { path: '$store', preserveNullAndEmptyArrays: true } },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    { $sort: SORTS[sort] || SORTS.newest },
    {
      $facet: {
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        meta: [{ $count: 'total' }],
      },
    },
  ];

  const [result] = await Product.aggregate(pipeline);
  const total = result?.meta?.[0]?.total ?? 0;

  return {
    items: (result?.data ?? []).map(shapeProduct),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasMore: page * limit < total,
  };
}

/** Single product with populated store and category (public detail page). */
export async function getProductById(id) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound('Product not found');

  const product = await Product.findById(id)
    .populate('storeId', 'name logo address managerId')
    .populate('categoryId', 'name slug image');

  if (!product || !product.isActive) throw ApiError.notFound('Product not found');

  const blocked = await blockedStoreIds();
  if (blocked.some((sid) => sid.toString() === product.storeId?._id?.toString())) {
    throw ApiError.notFound('Product not found');
  }

  return shapeProduct({
    ...product.toObject(),
    store: product.storeId,
    category: product.categoryId,
    onOffer: isDiscounted(product),
    effectivePrice: isDiscounted(product) ? product.discountPrice : product.price,
    discountPct: 0,
  });
}

/**
 * Compact, keyword-matched catalogue snippet injected into the Gemini prompt
 * so the assistant can recommend real, in-stock products.
 */
export async function findCatalogueMatches(message, limit = 25) {
  const keywords = String(message)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2)
    .slice(0, 6);

  const blocked = await blockedStoreIds();
  const baseMatch = { isActive: true, ...(blocked.length ? { storeId: { $nin: blocked } } : {}) };

  let filter = baseMatch;
  if (keywords.length > 0) {
    const pattern = keywords.map((word) => new RegExp(escapeRegex(word), 'i'));
    filter = { ...baseMatch, $or: [{ name: { $in: pattern } }, { description: { $in: pattern } }] };
  }

  const docs = await Product.find(filter)
    .sort(keywords.length > 0 ? { stock: -1 } : { createdAt: -1 })
    .limit(limit)
    .populate('storeId', 'name')
    .populate('categoryId', 'name');

  if (docs.length === 0 && keywords.length > 0) {
    return Product.find(baseMatch)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('storeId', 'name')
      .populate('categoryId', 'name');
  }
  return docs;
}
