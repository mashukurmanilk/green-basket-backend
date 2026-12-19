import Product from '../models/Product.js';
import ApiError from '../utils/ApiError.js';

/**
 * BR-2: stock is decremented with a conditional update (stock >= qty), so it
 * can never go negative. If any item fails, everything already reserved is
 * restored before the error is thrown.
 * @param {Array<{ productId: string, qty: number }>} items
 */
export async function reserveStock(items) {
  const reserved = [];

  for (const item of items) {
    const result = await Product.updateOne(
      { _id: item.productId, stock: { $gte: item.qty }, isActive: true },
      { $inc: { stock: -item.qty } },
    );

    if (result.matchedCount === 0) {
      await restoreStock(reserved);
      const product = await Product.findById(item.productId).select('name stock isActive');
      if (!product) throw ApiError.badRequest('A product in your cart is no longer available');
      if (!product.isActive) throw ApiError.badRequest(`"${product.name}" is no longer available`);
      throw ApiError.badRequest(
        `Not enough stock for "${product.name}" (available: ${product.stock})`,
      );
    }
    reserved.push(item);
  }

  return reserved;
}

/** Puts reserved units back (cancellation, failed payment, order rollback). */
export async function restoreStock(items) {
  for (const item of items) {
    await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.qty } });
  }
}
