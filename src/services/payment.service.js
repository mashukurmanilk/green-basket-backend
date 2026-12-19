import ApiError from '../utils/ApiError.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import Payment from '../models/Payment.js';
import * as sslcommerz from './sslcommerz.js';
import { transitionOrder } from './checkout.service.js';
import { ORDER_STATUS, PAYMENT_METHODS, PAYMENT_STATUS } from '../utils/constants.js';

/** Starts an SSLCommerz session for an existing online order (PAY-1). */
export async function initOnlinePayment({ orderId, user }) {
  const order = await Order.findById(orderId);
  if (!order) throw ApiError.notFound('Order not found');
  if (order.customerId.toString() !== user._id.toString()) {
    throw ApiError.forbidden('This order does not belong to you');
  }
  if (order.paymentMethod !== PAYMENT_METHODS.ONLINE) {
    throw ApiError.badRequest('This order is set to Cash on Delivery');
  }
  if (order.paymentStatus === PAYMENT_STATUS.PAID) throw ApiError.badRequest('This order is already paid');
  if (order.status === ORDER_STATUS.CANCELLED) throw ApiError.badRequest('This order was cancelled');

  const payment = await Payment.findOne({ orderId: order._id });
  if (!payment) throw ApiError.notFound('Payment record not found');

  const session = await sslcommerz.createSession({
    tranId: payment.tranId,
    amount: payment.amount,
    customer: { name: user.name, email: user.email },
    delivery: order.delivery,
    items: order.items,
    valueA: order._id.toString(),
  });

  payment.gatewayResponse = { ...(payment.gatewayResponse || {}), sessionKey: session.sessionKey, initiatedAt: new Date() };
  await payment.save();

  return { gatewayURL: session.gatewayUrl, tranId: payment.tranId, amount: payment.amount };
}

/**
 * Idempotent finaliser shared by /success, /fail, /cancel and IPN (PAY-5).
 * Never marks a payment Paid without a VALID gateway validation (PAY-2),
 * never double-processes a repeated callback, and on failure cancels the
 * order while restoring reserved stock (BR-4).
 *
 * @param {{ valId?: string, tranId?: string, outcome: 'success'|'fail'|'cancel'|'ipn' }} input
 * @returns {Promise<{ state: 'paid'|'failed'|'unchanged', payment: object, order: object }>}
 */
export async function finalizePayment({ valId, tranId, outcome }) {
  let validation = null;
  if (valId) {
    validation = await sslcommerz.validatePayment(valId).catch((error) => {
      console.warn(`[payments] validation call failed for ${valId}: ${error.message}`);
      return null;
    });
  }

  const resolvedTranId = validation?.tran_id || tranId || '';
  const filters = [];
  if (resolvedTranId) filters.push({ tranId: resolvedTranId });
  if (valId) filters.push({ valId });
  if (filters.length === 0) throw ApiError.badRequest('Missing payment reference');

  const payment = await Payment.findOne({ $or: filters });
  if (!payment) throw ApiError.notFound('No payment found for this transaction');

  const order = await Order.findById(payment.orderId);
  if (!order) throw ApiError.notFound('No order found for this payment');

  // Already finalised: return the current state without changing anything.
  if (payment.status === PAYMENT_STATUS.PAID || order.status === ORDER_STATUS.CANCELLED) {
    return {
      state: payment.status === PAYMENT_STATUS.PAID ? 'paid' : 'unchanged',
      payment,
      order,
    };
  }

  const gatewayValid = validation && ['VALID', 'VALIDATED'].includes(String(validation.status).toUpperCase());
  const amountMatches = validation
    ? Math.abs(Number(validation.amount) - Number(payment.amount)) < 0.5
    : true;

  if (gatewayValid && amountMatches) {
    payment.status = PAYMENT_STATUS.PAID;
    if (valId) payment.valId = valId;
    payment.gatewayResponse = { ...(payment.gatewayResponse || {}), validation };
    payment.paidAt = new Date();
    await payment.save();

    order.paymentStatus = PAYMENT_STATUS.PAID;
    if (order.status === ORDER_STATUS.PENDING) {
      // Paid online orders start as Confirmed so the manager can process them.
      await transitionOrder(order, ORDER_STATUS.CONFIRMED, null, 'Online payment received');
    } else {
      await order.save();
    }

    // Cart is cleared only after a successful order placement (CHK-4).
    await Cart.deleteOne({ userId: order.customerId });

    return { state: 'paid', payment, order };
  }

  if (!validation && (outcome === 'success' || outcome === 'ipn')) {
    // Could not reach the validator right now: leave the order Pending/Unpaid.
    // A later IPN (or retry) finalises it idempotently.
    return { state: 'unchanged', payment, order };
  }

  // Validation says failed, or the browser hit /fail or /cancel: cancel the
  // order and give the reserved stock back (BR-4).
  payment.gatewayResponse = { ...(payment.gatewayResponse || {}), validation, outcome };
  await payment.save();

  if (order.status !== ORDER_STATUS.CANCELLED) {
    await transitionOrder(order, ORDER_STATUS.CANCELLED, null, `Online payment ${outcome === 'cancel' ? 'cancelled' : 'failed'}`);
  }

  return { state: 'failed', payment, order };
}
