import asyncHandler from '../utils/asyncHandler.js';
import Store from '../models/Store.js';
import Product from '../models/Product.js';
import { blockedStoreIds } from '../services/catalogue.js';

/** Public store directory (stores of deactivated managers are hidden). */
export const list = asyncHandler(async (req, res) => {
  const blocked = await blockedStoreIds();
  const [stores, counts] = await Promise.all([
    Store.find(blocked.length ? { _id: { $nin: blocked } } : {}).sort({ name: 1 }),
    Product.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$storeId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = Object.fromEntries(counts.map((entry) => [entry._id.toString(), entry.count]));

  res.json({
    success: true,
    items: stores.map((store) => ({
      id: store._id.toString(),
      name: store.name,
      address: store.address,
      logo: store.logo,
      productCount: countMap[store._id.toString()] ?? 0,
    })),
  });
});
