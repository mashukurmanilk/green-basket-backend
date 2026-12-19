import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import Cart from '../models/Cart.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { computeCartSummary, isDiscounted, round2 } from '../services/pricing.js';

const emptySummary = () => ({ totalQty: 0, subtotal: 0, discount: 0, total: 0 });

/** Builds the client-facing cart with populated products and server totals. */
async function loadCart(userId) {
  const cart = await Cart.findOne({ userId }).populate({
    path: 'items.productId',
    populate: [
      { path: 'storeId', select: 'name logo' },
      { path: 'categoryId', select: 'name slug' },
    ],
  }).populate('storeId', 'name logo');

  if (!cart) return { store: null, items: [], summary: emptySummary() };

  const validEntries = cart.items.filter((entry) => entry.productId);
  if (validEntries.length !== cart.items.length) {
    // A product was deleted since it was added: persist the cleanup.
    cart.items = validEntries.map((entry) => ({ productId: entry.productId._id, qty: entry.qty }));
    if (cart.items.length === 0) cart.storeId = null;
    await cart.save();
  }

  const items = validEntries.map((entry) => {
    const product = entry.productId;
    const onOffer = isDiscounted(product);
    const unitPrice = onOffer ? product.discountPrice : product.price;
    return {
      productId: product._id.toString(),
      qty: entry.qty,
      unitPrice: round2(unitPrice),
      lineTotal: round2(unitPrice * entry.qty),
      available: product.isActive && product.stock > 0,
      product: {
        id: product._id.toString(),
        name: product.name,
        imageUrl: product.imageUrl,
        unit: product.unit,
        price: product.price,
        discountPrice: product.discountPrice ?? null,
        onOffer,
        stock: product.stock,
        store: product.storeId
          ? { id: product.storeId._id.toString(), name: product.storeId.name, logo: product.storeId.logo }
          : null,
        category: product.categoryId
          ? { id: product.categoryId._id.toString(), name: product.categoryId.name, slug: product.categoryId.slug }
          : null,
      },
    };
  });

  const summary = computeCartSummary(
    items.map((entry) => ({
      product: { price: entry.product.price, discountPrice: entry.product.discountPrice },
      qty: entry.qty,
    })),
  );

  return {
    store: cart.storeId
      ? { id: cart.storeId._id.toString(), name: cart.storeId.name, logo: cart.storeId.logo }
      : null,
    items,
    summary,
  };
}

export const getCart = asyncHandler(async (req, res) => {
  res.json({ success: true, cart: await loadCart(req.user._id) });
});

/** Adds an item; a different store triggers a 409 so the client can ask to clear (BR-8). */
export const addItem = asyncHandler(async (req, res) => {
  const { productId, qty } = req.body;

  const product = await Product.findById(productId).populate('storeId', 'name logo managerId');
  if (!product || !product.isActive || !product.storeId) {
    throw ApiError.notFound('Product not found or no longer available');
  }

  const manager = await User.findById(product.storeId.managerId).select('isActive');
  if (!manager || !manager.isActive) {
    throw ApiError.notFound('Product not found or no longer available');
  }
  if (product.stock <= 0) throw ApiError.badRequest('This product is out of stock');

  let cart = await Cart.findOne({ userId: req.user._id });
  if (!cart) cart = new Cart({ userId: req.user._id, items: [] });

  if (cart.storeId && cart.storeId.toString() !== product.storeId._id.toString()) {
    throw ApiError.conflict('Your cart has items from another store. Clear it to add this product.', {
      code: 'STORE_CONFLICT',
      store: { id: product.storeId._id.toString(), name: product.storeId.name },
    });
  }

  const existing = cart.items.find((entry) => entry.productId.toString() === productId);
  const nextQty = (existing?.qty || 0) + qty;
  if (nextQty > product.stock) {
    throw ApiError.badRequest(`Only ${product.stock} unit(s) of "${product.name}" are available`);
  }

  if (existing) existing.qty = nextQty;
  else cart.items.push({ productId, qty });
  cart.storeId = product.storeId._id;
  await cart.save();

  res.status(201).json({ success: true, message: 'Added to cart', cart: await loadCart(req.user._id) });
});

export const updateItem = asyncHandler(async (req, res) => {
  const { productId } = req.validatedParams;
  const { qty } = req.body;

  const product = await Product.findById(productId).select('name stock');
  if (!product) throw ApiError.notFound('Product not found');
  if (product.stock <= 0) throw ApiError.badRequest('This product is out of stock');
  if (qty > product.stock) {
    throw ApiError.badRequest(`Only ${product.stock} unit(s) of "${product.name}" are available`);
  }

  const cart = await Cart.findOne({ userId: req.user._id });
  if (!cart) throw ApiError.notFound('Your cart is empty');

  const item = cart.items.find((entry) => entry.productId.toString() === productId);
  if (!item) throw ApiError.notFound('This product is not in your cart');

  item.qty = qty;
  await cart.save();

  res.json({ success: true, message: 'Cart updated', cart: await loadCart(req.user._id) });
});

export const removeItem = asyncHandler(async (req, res) => {
  const { productId } = req.validatedParams;
  const cart = await Cart.findOne({ userId: req.user._id });
  if (!cart) throw ApiError.notFound('Your cart is empty');

  cart.items = cart.items.filter((entry) => entry.productId.toString() !== productId);
  if (cart.items.length === 0) cart.storeId = null;
  await cart.save();

  res.json({ success: true, message: 'Removed from cart', cart: await loadCart(req.user._id) });
});

export const clearCart = asyncHandler(async (req, res) => {
  await Cart.deleteOne({ userId: req.user._id });
  res.json({ success: true, message: 'Cart cleared', cart: await loadCart(req.user._id) });
});
