import asyncHandler from '../utils/asyncHandler.js';
import Product from '../models/Product.js';
import { chat as geminiChat } from '../services/gemini.js';
import { blockedStoreIds, findCatalogueMatches, shapeProduct } from '../services/catalogue.js';
import { isDiscounted } from '../services/pricing.js';

function shape(doc) {
  return shapeProduct({
    ...doc.toObject(),
    store: doc.storeId,
    category: doc.categoryId,
    onOffer: isDiscounted(doc),
    effectivePrice: isDiscounted(doc) ? doc.discountPrice : doc.price,
    discountPct: 0,
  });
}

/**
 * AI-1..4: grocery-only assistant. The server injects a keyword-matched
 * catalogue, validates every suggested product id against the database and
 * appends in-stock alternatives when a suggestion is out of stock.
 */
export const chat = asyncHandler(async (req, res) => {
  const { message, history } = req.body;

  const catalogueDocs = await findCatalogueMatches(message);
  const { reply, productIds } = await geminiChat({ message, history, catalogue: catalogueDocs });

  let recommended = [];
  if (productIds.length > 0) {
    recommended = await Product.find({ _id: { $in: productIds }, isActive: true })
      .populate('storeId', 'name logo')
      .populate('categoryId', 'name slug');
  }

  const blocked = await blockedStoreIds();
  const visible = recommended.filter(
    (doc) => !blocked.some((id) => id.toString() === doc.storeId?._id?.toString()),
  );

  // AI-3: recommend alternatives when a suggested item is unavailable.
  const outOfStock = visible.filter((doc) => doc.stock <= 0);
  let alternatives = [];
  if (outOfStock.length > 0) {
    alternatives = await Product.find({
      categoryId: { $in: outOfStock.map((doc) => doc.categoryId?._id).filter(Boolean) },
      stock: { $gt: 0 },
      isActive: true,
      _id: { $nin: visible.map((doc) => doc._id) },
      ...(blocked.length ? { storeId: { $nin: blocked } } : {}),
    })
      .limit(4)
      .populate('storeId', 'name logo')
      .populate('categoryId', 'name slug');
  }

  res.json({
    success: true,
    reply,
    products: [...visible, ...alternatives].map(shape),
  });
});
