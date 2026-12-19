/** Short, unique, URL-safe order numbers (also used as the SSLCommerz tran_id). */
export function generateOrderNo() {
  const time = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `GB-${time}${random}`;
}
