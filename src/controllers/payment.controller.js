import asyncHandler from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { initOnlinePayment, finalizePayment } from '../services/payment.service.js';

/** PAY-1: open an SSLCommerz session and hand the gateway URL to the client. */
export const init = asyncHandler(async (req, res) => {
  const result = await initOnlinePayment({ orderId: req.body.orderId, user: req.user });
  res.json({ success: true, message: 'Redirecting to the payment gateway', ...result });
});

function readGatewayParams(req) {
  const source = { ...(req.query || {}), ...(req.body || {}) };
  return {
    valId: String(source.val_id || '').trim(),
    tranId: String(source.tran_id || '').trim(),
  };
}

/** Every browser callback ends on a client page that works on the live domain (PAY-4). */
function clientRedirect(res, page, params) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== ''),
  ).toString();
  return res.redirect(`${env.clientUrl}/payment/${page}?${query}`);
}

function browserCallback(outcome) {
  return asyncHandler(async (req, res) => {
    const { valId, tranId } = readGatewayParams(req);
    let result;
    try {
      result = await finalizePayment({ valId, tranId, outcome });
    } catch (error) {
      console.error(`[payments] ${outcome} callback failed:`, error.message);
      return clientRedirect(res, 'failed', { tranId, reason: 'processing_error' });
    }

    const common = {
      orderId: result.order?._id?.toString() || '',
      tranId: result.payment?.tranId || tranId,
    };

    if (result.state === 'paid') return clientRedirect(res, 'success', { ...common, status: 'paid' });
    if (outcome === 'cancel') return clientRedirect(res, 'cancelled', { ...common, status: 'cancelled' });
    if (outcome === 'success') {
      // Could not reach the validator; IPN finalises it — show a verifying state.
      return clientRedirect(res, 'success', { ...common, status: 'verifying' });
    }
    return clientRedirect(res, 'failed', { ...common, status: 'failed' });
  });
}

export const success = browserCallback('success');
export const fail = browserCallback('fail');
export const cancel = browserCallback('cancel');

/** PAY-2/5: IPN uses the same idempotent finaliser and always answers 200. */
export const ipn = asyncHandler(async (req, res) => {
  const { valId, tranId } = readGatewayParams(req);
  try {
    const result = await finalizePayment({ valId, tranId, outcome: 'ipn' });
    return res.status(200).json({ success: true, state: result.state });
  } catch (error) {
    console.error('[payments] IPN processing failed:', error.message);
    return res.status(200).json({ success: false, message: 'IPN acknowledged but not processed' });
  }
});
