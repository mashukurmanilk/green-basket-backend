import { env } from '../config/env.js';

export const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

/** BR-6: only a discountPrice strictly below the price counts as an offer. */
export function isDiscounted(product) {
  return (
    typeof product.discountPrice === 'number' &&
    product.discountPrice > 0 &&
    product.discountPrice < product.price
  );
}

/** The unit price the customer actually pays. */
export function unitPrice(product) {
  return isDiscounted(product) ? product.discountPrice : product.price;
}

export function lineTotals(product, qty) {
  const subtotal = round2(product.price * qty);
  const discount = isDiscounted(product) ? round2((product.price - product.discountPrice) * qty) : 0;
  return { subtotal, discount, total: round2(subtotal - discount) };
}

/**
 * BR-1: every total is computed on the server from database prices.
 * @param {Array<{ product: object, qty: number }>} items
 */
export function computePricing(items, deliveryCharge = env.deliveryCharge) {
  let subtotal = 0;
  let discount = 0;
  for (const { product, qty } of items) {
    const line = lineTotals(product, qty);
    subtotal += line.subtotal;
    discount += line.discount;
  }
  subtotal = round2(subtotal);
  discount = round2(discount);
  const delivery = round2(deliveryCharge);
  return { subtotal, discount, delivery, total: round2(subtotal - discount + delivery) };
}

/** Cart summary: no delivery charge until checkout. */
export function computeCartSummary(items) {
  let subtotal = 0;
  let discount = 0;
  let totalQty = 0;
  for (const { product, qty } of items) {
    const line = lineTotals(product, qty);
    subtotal += line.subtotal;
    discount += line.discount;
    totalQty += qty;
  }
  subtotal = round2(subtotal);
  discount = round2(discount);
  return { totalQty, subtotal, discount, total: round2(subtotal - discount) };
}
