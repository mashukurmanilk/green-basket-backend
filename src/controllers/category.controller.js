import asyncHandler from '../utils/asyncHandler.js';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import { blockedStoreIds } from '../services/catalogue.js';

/** Seeded, read-only category list with product counts for the filter UI. */
export const list = asyncHandler(async (req, res) => {
  const blocked = await blockedStoreIds();
  const [categories, counts] = await Promise.all([
    Category.find().sort({ name: 1 }),
    Product.aggregate([
      { $match: { isActive: true, ...(blocked.length ? { storeId: { $nin: blocked } } : {}) } },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = Object.fromEntries(counts.map((entry) => [entry._id.toString(), entry.count]));

  res.json({
    success: true,
    items: categories.map((category) => ({
      id: category._id.toString(),
      name: category.name,
      slug: category.slug,
      image: category.image,
      productCount: countMap[category._id.toString()] ?? 0,
    })),
  });
});
