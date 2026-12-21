import ApiError from '../utils/ApiError.js';
import { env } from '../config/env.js';

const SANDBOX_BASE = 'https://sandbox.sslcommerz.com';
const LIVE_BASE = 'https://securepay.sslcommerz.com';

const baseUrl = () => (env.sslcommerz.isLive ? LIVE_BASE : SANDBOX_BASE);

export function isConfigured() {
  return Boolean(env.sslcommerz.storeId && env.sslcommerz.storePassword);
}

function requireConfig() {
  if (!isConfigured()) {
    throw ApiError.serviceUnavailable(
      'Online payments are not configured on this server. Please use Cash on Delivery.',
    );
  }
}

/** Opens an SSLCommerz session and returns the URL the browser must redirect to. */
export async function createSession({ tranId, amount, customer, delivery, items, valueA }) {
  requireConfig();

  const body = new URLSearchParams({
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    total_amount: Number(amount).toFixed(2),
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${env.serverUrl}/api/payments/success`,
    fail_url: `${env.serverUrl}/api/payments/fail`,
    cancel_url: `${env.serverUrl}/api/payments/cancel`,
    ipn_url: `${env.serverUrl}/api/payments/ipn`,
    shipping_method: 'NO',
    product_name: items.map((item) => item.name).join(', ').slice(0, 240) || 'Grocery order',
    product_category: 'Groceries',
    product_profile: 'general',
    cus_name: customer.name,
    cus_email: customer.email || 'customer@greenbasket.local',
    cus_add1: delivery.address,
    cus_add2: delivery.address,
    cus_city: 'Dhaka',
    cus_state: 'Dhaka',
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: delivery.phone,
    ship_name: customer.name,
    ship_add1: delivery.address,
    ship_city: 'Dhaka',
    ship_postcode: '1000',
    ship_country: 'Bangladesh',
    value_a: valueA,
    num_items: String(items.length),
  });

  let response;
  try {
    response = await fetch(`${baseUrl()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch {
    throw ApiError.serviceUnavailable('Could not reach the payment gateway');
  }

  const data = await response.json().catch(() => null);
  const gatewayUrl = data?.GatewayPageURL || data?.redirectGatewayURL || data?.gwUrl;
  if (!data || data.status !== 'SUCCESS' || !gatewayUrl) {
    throw ApiError.badGateway(
      `Payment gateway error: ${data?.failedreason || data?.status || 'no response'}`,
    );
  }
  return { gatewayUrl, sessionKey: data.sessionkey };
}

/** Asks the gateway to confirm a transaction (PAY-2: never trust the redirect alone). */
export async function validatePayment(valId) {
  requireConfig();
  const query = new URLSearchParams({
    val_id: valId,
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    format: 'json',
  });

  let response;
  try {
    response = await fetch(`${baseUrl()}/validator/api/validationserverAPI.php?${query}`);
  } catch {
    throw ApiError.serviceUnavailable('Could not reach the payment gateway');
  }
  return response.json();
}
