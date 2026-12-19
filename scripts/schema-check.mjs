// One-off schema sanity check (deleted after running).
import { registerSchema, loginSchema, updateMeSchema, forgotSchema, resetSchema, googleSchema } from '../src/validation/auth.schema.js';
import { productListQuerySchema } from '../src/validation/product.schema.js';
import { addToCartSchema, updateCartItemSchema } from '../src/validation/cart.schema.js';
import { checkoutSchema, orderListQuerySchema } from '../src/validation/order.schema.js';
import { productCreateSchema, productUpdateSchema, managerProductQuerySchema, orderStatusSchema, storeUpdateSchema } from '../src/validation/manager.schema.js';
import { managerStatusSchema, transactionQuerySchema, managerListQuerySchema } from '../src/validation/admin.schema.js';
import { chatSchema } from '../src/validation/ai.schema.js';
import { uploadImageSchema } from '../src/validation/upload.schema.js';

let failures = 0;
function check(label, schema, input, expectOk, extract) {
  const result = schema.safeParse(input);
  const ok = result.success === expectOk;
  const extra = result.success && extract ? ` -> ${JSON.stringify(extract(result.data))}` : (!result.success ? ` -> ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` : '');
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra}`);
}

// Auth
check('register valid (Store Manager)', registerSchema, { name: 'Rahim Uddin', email: 'rahim@example.com', photoURL: '', password: 'Secret1', role: 'Store Manager' }, true, (d) => d.role);
check('register role admin downgraded', registerSchema, { name: 'Evil Admin', email: 'evil@example.com', password: 'Secret1', role: 'admin' }, true, (d) => d.role);
check('register weak password rejected', registerSchema, { name: 'Rahim', email: 'r@e.com', password: 'secret', role: 'user' }, false);
check('register bad email rejected', registerSchema, { name: 'Rahim', email: 'nope', password: 'Secret1', role: 'user' }, false);
check('login valid', loginSchema, { email: 'a@b.com', password: 'x' }, true);
check('google token required', googleSchema, { idToken: 'short' }, false);
check('updateMe empty rejected', updateMeSchema, {}, false);
check('updateMe name only', updateMeSchema, { name: 'New Name' }, true);
check('updateMe photo bad scheme', updateMeSchema, { photoURL: 'javascript:alert(1)' }, false);
check('forgot valid', forgotSchema, { email: 'a@b.com' }, true);
check('reset valid', resetSchema, { token: 'a'.repeat(30), password: 'Secret1' }, true);

// Products
check('product query defaults', productListQuerySchema, {}, true, (d) => ({ page: d.page, limit: d.limit, sort: d.sort }));
check('product query full', productListQuerySchema, { q: 'milk', category: 'dairy', minPrice: '10', maxPrice: '99.5', inStock: 'true', onOffer: 'true', sort: 'price_asc', page: '2', limit: '24' }, true, (d) => d);
check('product query bad sort', productListQuerySchema, { sort: 'cheapest' }, false);
check('product query limit too high', productListQuerySchema, { limit: '500' }, false);
check('product query page zero', productListQuerySchema, { page: '0' }, false);

// Cart
check('add to cart default qty', addToCartSchema, { productId: '507f1f77bcf86cd799439011' }, true, (d) => d.qty);
check('add to cart string qty coerced', addToCartSchema, { productId: '507f1f77bcf86cd799439011', qty: '3' }, true, (d) => d.qty);
check('cart qty zero rejected', updateCartItemSchema, { qty: 0 }, false);
check('cart bad product id', addToCartSchema, { productId: 'nope' }, false);

// Orders
check('checkout COD', checkoutSchema, { delivery: { name: 'Karim', phone: '01712345678', address: 'House 12, Road 5, Dhaka' }, paymentMethod: 'COD' }, true, (d) => d.paymentMethod);
check('checkout sslcommerz case-insensitive', checkoutSchema, { delivery: { name: 'Karim', phone: '+8801712345678', address: 'House 12, Road 5, Dhaka' }, paymentMethod: 'sslcommerz' }, true, (d) => d.paymentMethod);
check('checkout bad phone', checkoutSchema, { delivery: { name: 'Karim', phone: 'abc', address: 'House 12, Road 5, Dhaka' }, paymentMethod: 'COD' }, false);
check('checkout short address', checkoutSchema, { delivery: { name: 'Karim', phone: '01712345678', address: 'short' }, paymentMethod: 'COD' }, false);
check('orders list defaults', orderListQuerySchema, {}, true, (d) => ({ page: d.page, limit: d.limit }));
check('orders list status filter', orderListQuerySchema, { status: 'Pending' }, true);

// Manager
check('product create valid', productCreateSchema, { name: 'Fresh Apples', categoryId: '507f1f77bcf86cd799439011', unit: '1 kg', price: 120, discountPrice: 99, stock: 20 }, true, (d) => ({ price: d.price, stock: d.stock, isActive: d.isActive }));
check('product create price zero', productCreateSchema, { name: 'X', categoryId: '507f1f77bcf86cd799439011', unit: 'kg', price: 0, stock: 1 }, false);
check('product create string price coerced', productCreateSchema, { name: 'Apple', categoryId: '507f1f77bcf86cd799439011', unit: 'kg', price: '99.9', stock: '5' }, true, (d) => ({ price: d.price, stock: d.stock }));
check('product update empty rejected', productUpdateSchema, {}, false);
check('product update partial', productUpdateSchema, { price: 150, discountPrice: null }, true, (d) => d);
check('manager product query stock filter', managerProductQuerySchema, { stock: 'low' }, true);
check('order status enum', orderStatusSchema, { status: 'Ready for Delivery' }, true);
check('order status invalid', orderStatusSchema, { status: 'Shipped' }, false);
check('store update empty rejected', storeUpdateSchema, {}, false);
check('store update name', storeUpdateSchema, { name: 'New Store Name' }, true);

// Admin
check('manager status toggle', managerStatusSchema, { isActive: false }, true, (d) => d.isActive);
check('manager status string bool', managerStatusSchema, { isActive: 'true' }, true, (d) => d.isActive);
check('manager status missing', managerStatusSchema, {}, false);
check('transactions status filter', transactionQuerySchema, { status: 'Paid', page: '1', limit: '50' }, true);
check('manager list query', managerListQuerySchema, { q: 'rah' }, true);

// AI + upload
check('chat valid', chatSchema, { message: 'Suggest a weekly list' }, true, (d) => d.history);
check('chat empty message', chatSchema, { message: '   ' }, false);
check('chat history too long', chatSchema, { message: 'hi', history: Array.from({ length: 25 }, () => ({ role: 'user', content: 'x' })) }, false);
check('upload valid', uploadImageSchema, { image: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }, true);
check('upload too small', uploadImageSchema, { image: 'abc' }, false);

console.log(failures === 0 ? '\nALL SCHEMA CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
