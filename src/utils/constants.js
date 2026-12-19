export const ROLES = {
  ADMIN: 'admin',
  MANAGER: 'manager',
  USER: 'user',
};

export const ORDER_STATUS = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  READY: 'Ready for Delivery',
  OUT: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const ORDER_STATUSES = Object.values(ORDER_STATUS);

/** States from which no further transition is possible. */
export const TERMINAL_STATUSES = [ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED];

/** Allowed forward transitions (order status state machine). */
export const STATUS_TRANSITIONS = {
  [ORDER_STATUS.PENDING]: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.CONFIRMED]: [ORDER_STATUS.PROCESSING, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PROCESSING]: [ORDER_STATUS.READY],
  [ORDER_STATUS.READY]: [ORDER_STATUS.OUT],
  [ORDER_STATUS.OUT]: [ORDER_STATUS.DELIVERED],
  [ORDER_STATUS.DELIVERED]: [],
  [ORDER_STATUS.CANCELLED]: [],
};

/** Managers may cancel only from these states (BR-7). */
export const MANAGER_CANCELABLE = [ORDER_STATUS.PENDING, ORDER_STATUS.CONFIRMED];

/** Customers may cancel only while the order is still Pending (BR-7). */
export const CUSTOMER_CANCELABLE = [ORDER_STATUS.PENDING];

/** "Pending" counters on dashboards count every order that still needs work. */
export const ACTIVE_ORDER_STATUSES = [
  ORDER_STATUS.PENDING,
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PROCESSING,
  ORDER_STATUS.READY,
  ORDER_STATUS.OUT,
];

export const PAYMENT_METHODS = {
  COD: 'COD',
  ONLINE: 'SSLCommerz',
};

export const PAYMENT_STATUS = {
  PAID: 'Paid',
  UNPAID: 'Unpaid',
};

/** Product stock buckets: available > threshold, low 1..threshold, out = 0. */
export function stockBucket(stock, threshold) {
  if (stock <= 0) return 'outOfStock';
  if (stock <= threshold) return 'lowStock';
  return 'available';
}
