import asyncHandler from '../utils/asyncHandler.js';
import * as catalogue from '../services/catalogue.js';

/** PUB-5/6: filtered, sorted, paginated product listing. */
export const list = asyncHandler(async (req, res) => {
  const result = await catalogue.listProducts(req.validatedQuery);
  res.json({ success: true, ...result });
});

/** PUB-3: newest active products for the Home page. */
export const featured = asyncHandler(async (req, res) => {
  const result = await catalogue.listProducts({
    sort: 'newest',
    page: 1,
    limit: req.validatedQuery.limit ?? 12,
  });
  res.json({ success: true, ...result });
});

/** PUB-3: products with a real, active discount (BR-6). */
export const offers = asyncHandler(async (req, res) => {
  const result = await catalogue.listProducts({
    onOffer: true,
    sort: 'discount',
    page: 1,
    limit: req.validatedQuery.limit ?? 12,
  });
  res.json({ success: true, ...result });
});

/** PUB-7: full product detail with store and category. */
export const getById = asyncHandler(async (req, res) => {
  const product = await catalogue.getProductById(req.validatedParams.id);
  res.json({ success: true, product });
});
