import ApiError from '../utils/ApiError.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import { computePricing } from './pricing.js';
import { reserveStock, restoreStock } from './stock.js';
import { generateOrderNo } from '../utils/orderNo.js';
import {
  ORDER_STATUS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  STATUS_TRANSITIONS,
} from '../utils/constants.js';

/**
 * Creates an order from the customer's server-side cart:
 * re-price from the DB (BR-1), reserve stock atomically (BR-2), snapshot the
 * items, create the Unpaid payment record and clear the cart for COD.
 */
export async function placeOrder({ userId, delivery, paymentMethod }) {
  const cart = await Cart.findOne({ userId }).populate('items.productId');
  if (!cart || cart.items.length === 0) throw ApiError.badRequest('Your cart is empty');

  const items = cart.items.map((entry) => ({ product: entry.productId, qty: entry.qty }));

  for (const { product } of items) {
    if (!product) throw ApiError.badRequest('A product in your cart is no longer available. Please review your cart.');
    if (!product.isActive) throw ApiError.badRequest(`"${product.name}" is no longer available`);
    if (cart.storeId && product.storeId?.toString() !== cart.storeId.toString()) {
      throw ApiError.badRequest('Your cart contains items from multiple stores. Please start a new cart.');
    }
  }

  const reserveItems = items.map(({ product, qty }) => ({ productId: product._id, qty }));
  await reserveStock(reserveItems);

  try {
    const pricing = computePricing(items);

    const order = await Order.create({
      orderNo: generateOrderNo(),
      customerId: userId,
      storeId: cart.storeId,
      items: items.map(({ product, qty }) => ({
        productId: product._id,
        name: product.name,
        imageUrl: product.imageUrl,
        unit: product.unit,
        price: product.price,
        discountPrice: product.discountPrice ?? null,
        qty,
      })),
      pricing,
      delivery,
      paymentMethod,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      status: ORDER_STATUS.PENDING,
      statusHistory: [{ status: ORDER_STATUS.PENDING, by: userId, note: 'Order placed' }],
    });

    await Payment.create({
      orderId: order._id,
      customerId: userId,
      tranId: order.orderNo,
      amount: pricing.total,
      status: PAYMENT_STATUS.UNPAID,
      method: paymentMethod,
    });

    // COD is placed now; online payments clear the cart only after the gateway
    // confirms success (CHK-4), so a failed payment keeps the cart intact.
    if (paymentMethod === PAYMENT_METHODS.COD) {
      await Cart.deleteOne({ userId });
    }

    return order;
  } catch (error) {
    await restoreStock(reserveItems);
    throw error;
  }
}

/**
 * The single place where an order status actually changes: validates the
 * transition, records history, restores stock on cancellation and settles COD
 * payments when the order is delivered (BR-5).
 */
export async function transitionOrder(order, nextStatus, actor, note = '') {
  const allowed = STATUS_TRANSITIONS[order.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw ApiError.badRequest(`An order cannot move from "${order.status}" to "${nextStatus}"`);
  }

  if (nextStatus === ORDER_STATUS.CANCELLED) {
    if (order.paymentStatus === PAYMENT_STATUS.PAID) {
      throw ApiError.badRequest('Paid orders cannot be cancelled automatically. Please contact support.');
    }
    await restoreStock(order.items.map((item) => ({ productId: item.productId, qty: item.qty })));
  }

  order.status = nextStatus;
  order.statusHistory.push({
    status: nextStatus,
    at: new Date(),
    by: actor?._id ?? actor ?? null,
    note,
  });

  if (nextStatus === ORDER_STATUS.DELIVERED && order.paymentMethod === PAYMENT_METHODS.COD) {
    order.paymentStatus = PAYMENT_STATUS.PAID;
    await Payment.updateOne(
      { orderId: order._id, status: PAYMENT_STATUS.UNPAID },
      { $set: { status: PAYMENT_STATUS.PAID, paidAt: new Date() } },
    );
  }

  await order.save();
  return order;
}
