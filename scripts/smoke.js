/**
 * End-to-end API smoke test.
 *
 * Boots an ephemeral in-memory MongoDB, starts the real Express app on a
 * random port and walks the full journey: auth, RBAC, manager CRUD,
 * catalogue filters, cart rules, checkout, order state machine, admin
 * aggregations and payment callback redirects.
 *
 *   npm run smoke
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

let passed = 0;
let failed = 0;

function assert(label, condition, extra = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS ${label}${extra ? ` -> ${extra}` : ''}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${label}${extra ? ` -> ${extra}` : ''}`);
  }
}

function section(name) {
  console.log(`\n== ${name} ==`);
}

// ---------------------------------------------------------------------------
// 1. In-memory database + env BEFORE any app module loads
// ---------------------------------------------------------------------------
const mongod = await MongoMemoryServer.create();
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = mongod.getUri('greenbasket_test');
process.env.JWT_SECRET = 'smoke-test-secret';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.SERVER_URL = 'http://localhost:8000';
process.env.DELIVERY_CHARGE = '60';

// Optional integrations must be absent: several assertions below require a
// clear 503 ("not configured on this server"). Assign '' rather than delete —
// dotenv (loaded when the app imports env.js) only fills keys that are
// missing, so deleting would let a developer's local .env sneak back in and
// turn these checks into live calls to the real services.
process.env.GEMINI_API_KEY = '';
process.env.IMGBB_API_KEY = '';
process.env.SSLCOMMERZ_STORE_ID = '';
process.env.SSLCOMMERZ_STORE_PASSWORD = '';
process.env.SMTP_HOST = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '';
process.env.GOOGLE_APPLICATION_CREDENTIALS = '';

const { default: app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: User } = await import('../src/models/User.js');
const { default: Category } = await import('../src/models/Category.js');
const { default: Product } = await import('../src/models/Product.js');
const { default: Payment } = await import('../src/models/Payment.js');
const { hashPassword } = await import('../src/utils/password.js');

await connectDB();

// Direct DB fixtures (what scripts/seed.js would create).
const category = await Category.create({ name: 'Fruits', slug: 'fruits', image: '' });
await User.create({
  name: 'Smoke Admin',
  email: 'admin@smoke.test',
  passwordHash: await hashPassword('Admin1234'),
  role: 'admin',
  provider: 'local',
});

const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(method, path, { token, body, expect } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    // Keep 30x responses so we can assert on the Location header instead of
    // following them (the client URL has no server running in tests).
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    /* redirects and non-JSON responses */
  }
  if (expect !== undefined && response.status !== expect) {
    console.log(
      `    !! ${method} ${path} expected ${expect} got ${response.status}: ${JSON.stringify(data)?.slice(0, 300)}`,
    );
  }
  return { status: response.status, data, headers: response.headers };
}

// Auth tokens are shared by every later section (assigned in the Auth block).
let customerToken;
let mgr1Token;
let mgr2Token;
let adminToken;

try {
  // -------------------------------------------------------------------------
  section('Health & 404 shape');
  {
    const health = await call('GET', '/api/health');
    assert('GET /api/health -> 200', health.status === 200, health.data?.db);
    assert('health reports connected db', health.data?.db === 'connected');

    const missing = await call('GET', '/api/nope');
    assert('unknown API route -> JSON 404', missing.status === 404 && missing.data?.success === false);
  }

  // -------------------------------------------------------------------------
  section('Auth (AUTH-1..8)');
  {
    const gConfig = await call('GET', '/api/auth/google/config');
    assert(
      'google config -> 200 with null clientId (not configured)',
      gConfig.status === 200 && gConfig.data?.clientId === null,
      JSON.stringify(gConfig.data),
    );

    const gLogin = await call('POST', '/api/auth/google', {
      body: { idToken: 'x'.repeat(40), role: 'user' },
      expect: 503,
    });
    assert('google sign-in without config -> 503 friendly message', gLogin.status === 503, gLogin.data?.message);

    const weak = await call('POST', '/api/auth/register', {
      body: { name: 'Weak User', email: 'weak@smoke.test', password: 'secret', role: 'user' },
      expect: 400,
    });
    assert('weak password rejected with rule details', weak.status === 400 && Array.isArray(weak.data?.details));

    const dupRole = await call('POST', '/api/auth/register', {
      body: { name: 'Sneaky', email: 'sneaky@smoke.test', password: 'Secret1', role: 'admin' },
      expect: 201,
    });
    assert('role "admin" is downgraded to user', dupRole.data?.user?.role === 'user', dupRole.data?.user?.role);

    const customerReg = await call('POST', '/api/auth/register', {
      body: { name: 'Customer One', email: 'customer@smoke.test', password: 'Secret1', role: 'user' },
      expect: 201,
    });
    assert('customer registers', customerReg.status === 201);

    const mgrReg = await call('POST', '/api/auth/register', {
      body: { name: 'Manager One', email: 'mgr1@smoke.test', password: 'Secret1', role: 'Store Manager' },
      expect: 201,
    });
    assert('manager registers and store is auto-created', mgrReg.status === 201 && mgrReg.data?.user?.role === 'manager');

    const mgr2Reg = await call('POST', '/api/auth/register', {
      body: { name: 'Manager Two', email: 'mgr2@smoke.test', password: 'Secret1', role: 'manager' },
      expect: 201,
    });
    assert('second manager registers', mgr2Reg.status === 201);

    const badLogin = await call('POST', '/api/auth/login', {
      body: { email: 'customer@smoke.test', password: 'wrong' },
      expect: 401,
    });
    assert('wrong password -> 401', badLogin.status === 401);

    const customerLogin = await call('POST', '/api/auth/login', {
      body: { email: 'customer@smoke.test', password: 'Secret1' },
      expect: 200,
    });
    customerToken = customerLogin.data?.token;
    assert('customer logs in and receives JWT', Boolean(customerToken));

    const mgr1Login = await call('POST', '/api/auth/login', {
      body: { email: 'mgr1@smoke.test', password: 'Secret1' },
      expect: 200,
    });
    mgr1Token = mgr1Login.data?.token;
    assert('manager 1 logs in', Boolean(mgr1Token));

    const mgr2Login = await call('POST', '/api/auth/login', {
      body: { email: 'mgr2@smoke.test', password: 'Secret1' },
      expect: 200,
    });
    mgr2Token = mgr2Login.data?.token;
    assert('manager 2 logs in', Boolean(mgr2Token));

    const adminLogin = await call('POST', '/api/auth/login', {
      body: { email: 'admin@smoke.test', password: 'Admin1234' },
      expect: 200,
    });
    adminToken = adminLogin.data?.token;
    assert('admin logs in', Boolean(adminToken));

    const me = await call('GET', '/api/auth/me', { token: customerToken, expect: 200 });
    assert('GET /auth/me restores the session', me.data?.user?.email === 'customer@smoke.test');

    const noAuth = await call('GET', '/api/cart');
    assert('protected route without token -> 401', noAuth.status === 401);

    const roleGate = await call('GET', '/api/admin/stats', { token: customerToken });
    assert('customer cannot access admin stats -> 403', roleGate.status === 403);

    const forgot = await call('POST', '/api/auth/forgot-password', {
      body: { email: 'customer@smoke.test' },
      expect: 200,
    });
    assert('forgot-password returns generic success (+ dev link)', forgot.status === 200 && Boolean(forgot.data?.devResetUrl));

    // Password reset round trip using the dev link.
    const tokenMatch = String(forgot.data?.devResetUrl || '').match(/token=([a-f0-9]+)/);
    const reset = await call('POST', '/api/auth/reset-password', {
      body: { token: tokenMatch?.[1] || '', password: 'NewPass1' },
      expect: 200,
    });
    assert('reset-password consumes the token', reset.status === 200);
    const reuse = await call('POST', '/api/auth/reset-password', {
      body: { token: tokenMatch?.[1] || '', password: 'NewPass2' },
      expect: 400,
    });
    assert('reset token is single-use', reuse.status === 400);
    const relogin = await call('POST', '/api/auth/login', {
      body: { email: 'customer@smoke.test', password: 'NewPass1' },
      expect: 200,
    });
    assert('login works with the new password', relogin.status === 200);
  }

  // -------------------------------------------------------------------------
  section('Manager product CRUD (MGR-2, MGR-3, MGR-6)');
  let productAId;
  let productBId;
  let productCId;
  {
    const createA = await call('POST', '/api/manager/products', {
      token: mgr1Token,
      body: {
        name: 'Fresh Apples',
        description: 'Crisp juicy apples',
        categoryId: category._id.toString(),
        unit: '1 kg',
        price: 100,
        discountPrice: 80,
        stock: 10,
        imageUrl: 'https://example.com/apple.jpg',
      },
      expect: 201,
    });
    productAId = createA.data?.product?.id;
    assert('manager creates product A', createA.status === 201, `id=${productAId}`);

    const badDiscount = await call('POST', '/api/manager/products', {
      token: mgr1Token,
      body: { name: 'Bad Offer', categoryId: category._id.toString(), unit: 'kg', price: 100, discountPrice: 120, stock: 5 },
      expect: 400,
    });
    assert('discount >= price rejected (BR-6)', badDiscount.status === 400);

    const createB = await call('POST', '/api/manager/products', {
      token: mgr1Token,
      body: { name: 'Green Kiwi', description: 'Sweet kiwi', categoryId: category._id.toString(), unit: '4 pcs', price: 50, stock: 3 },
      expect: 201,
    });
    productBId = createB.data?.product?.id;
    assert('manager creates product B (stock 3)', createB.status === 201);

    const createC = await call('POST', '/api/manager/products', {
      token: mgr2Token,
      body: { name: 'Organic Honey', description: 'Raw honey', categoryId: category._id.toString(), unit: '500 g', price: 200, stock: 5 },
      expect: 201,
    });
    productCId = createC.data?.product?.id;
    assert('manager 2 creates product C in their own store', createC.status === 201);

    const myProducts = await call('GET', '/api/manager/products', { token: mgr1Token, expect: 200 });
    const names = (myProducts.data?.items || []).map((item) => item.name);
    assert(
      'manager sees only their own products',
      names.includes('Fresh Apples') && names.includes('Green Kiwi') && !names.includes('Organic Honey'),
      names.join(', '),
    );

    const editC = await call('PATCH', `/api/manager/products/${productCId}`, {
      token: mgr1Token,
      body: { price: 1 },
      expect: 404,
    });
    assert('manager 1 cannot edit manager 2 product -> 404 (BR-3)', editC.status === 404);

    const editA = await call('PATCH', `/api/manager/products/${productAId}`, {
      token: mgr1Token,
      body: { price: 110, discountPrice: 90 },
      expect: 200,
    });
    assert('manager edits own product', editA.data?.product?.price === 110);

    const storeInfo = await call('GET', '/api/manager/store', { token: mgr1Token, expect: 200 });
    assert('manager store auto-created', Boolean(storeInfo.data?.store?.name), storeInfo.data?.store?.name);

    const otherStore = await call('GET', '/api/manager/store', { token: customerToken });
    assert('non-manager cannot read /manager/store -> 403', otherStore.status === 403);
  }

  // -------------------------------------------------------------------------
  section('Catalogue (PUB-5/6, Challenge 2 & 4)');
  {
    const all = await call('GET', '/api/products', { expect: 200 });
    assert('public listing returns 3 products', all.data?.total === 3, `total=${all.data?.total}`);
    assert('listing has pagination fields', all.data?.page === 1 && all.data?.totalPages === 1);

    const searched = await call('GET', '/api/products?q=kiwi', { expect: 200 });
    assert('text search narrows results', searched.data?.total === 1 && searched.data?.items[0]?.name === 'Green Kiwi');

    const offers = await call('GET', '/api/products?onOffer=true', { expect: 200 });
    assert('onOffer filter returns discounted product A', offers.data?.total === 1 && offers.data?.items[0]?.name === 'Fresh Apples');

    const priceFiltered = await call('GET', '/api/products?minPrice=150&maxPrice=250', { expect: 200 });
    assert('price range filter (effective price) matches honey only', priceFiltered.data?.total === 1 && priceFiltered.data?.items[0]?.name === 'Organic Honey', `total=${priceFiltered.data?.total}`);

    const inStock = await call('GET', '/api/products?inStock=true', { expect: 200 });
    assert('inStock filter excludes nothing here', inStock.data?.total === 3);

    const sorted = await call('GET', '/api/products?sort=price_asc', { expect: 200 });
    const prices = (sorted.data?.items || []).map((item) => item.effectivePrice);
    assert('price_asc sorting uses effective price', prices.every((value, index) => index === 0 || prices[index - 1] <= value), prices.join(' < '));

    const paged = await call('GET', '/api/products?limit=2&page=2', { expect: 200 });
    assert('pagination page 2 returns the remainder', paged.data?.items?.length === 1 && paged.data?.hasMore === false);

    const featured = await call('GET', '/api/products/featured', { expect: 200 });
    assert('featured endpoint works', featured.data?.items?.length >= 1);

    const offerList = await call('GET', '/api/products/offers', { expect: 200 });
    assert('offers endpoint returns only discounts', offerList.data?.items?.length === 1);

    const detail = await call('GET', `/api/products/${productAId}`, { expect: 200 });
    assert('product detail includes store and category', detail.data?.product?.store?.name?.length > 0 && detail.data?.product?.category?.slug === 'fruits');

    const categories = await call('GET', '/api/categories', { expect: 200 });
    assert('categories list includes product counts', categories.data?.items?.[0]?.productCount >= 0);

    const stores = await call('GET', '/api/stores', { expect: 200 });
    assert('stores list returns both stores', stores.data?.items?.length === 2);
  }

  // -------------------------------------------------------------------------
  section('Cart rules (CART-1..4, BR-8)');
  {
    const empty = await call('GET', '/api/cart', { token: customerToken, expect: 200 });
    assert('empty cart shape', empty.data?.cart?.items?.length === 0 && empty.data?.cart?.summary?.totalQty === 0);

    const addA = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productAId, qty: 2 },
      expect: 201,
    });
    assert('add product A to cart', addA.status === 201 && addA.data?.cart?.summary?.totalQty === 2);

    const conflict = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productCId, qty: 1 },
      expect: 409,
    });
    assert('cross-store add blocked with STORE_CONFLICT (BR-8)', conflict.status === 409 && conflict.data?.details?.code === 'STORE_CONFLICT');

    const tooMany = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productBId, qty: 5 },
      expect: 400,
    });
    assert('quantity above stock rejected', tooMany.status === 400);

    const update = await call('PATCH', `/api/cart/items/${productAId}`, {
      token: customerToken,
      body: { qty: 3 },
      expect: 200,
    });
    const summary = update.data?.cart?.summary;
    assert('cart totals recomputed server-side (BR-1)', summary?.subtotal === 330 && summary?.discount === 60 && summary?.total === 270, JSON.stringify(summary));

    const lineTotal = update.data?.cart?.items?.[0]?.lineTotal;
    assert('line total uses discounted unit price', lineTotal === 270, `lineTotal=${lineTotal}`);
  }

  // -------------------------------------------------------------------------
  section('Checkout & orders (CHK, ORD, BR-2/4/5)');
  let orderId;
  let orderNo;
  {
    const noDelivery = await call('POST', '/api/orders/checkout', {
      token: customerToken,
      body: { paymentMethod: 'COD' },
      expect: 400,
    });
    assert('checkout requires delivery info (CHK-1)', noDelivery.status === 400);

    const checkout = await call('POST', '/api/orders/checkout', {
      token: customerToken,
      body: {
        delivery: { name: 'Customer One', phone: '01712345678', address: 'House 1, Road 1, Dhaka' },
        paymentMethod: 'COD',
      },
      expect: 201,
    });
    orderId = checkout.data?.order?.id;
    orderNo = checkout.data?.order?.orderNo;
    assert('COD checkout creates the order', checkout.status === 201 && Boolean(orderId), orderNo);
    assert('order starts Pending / Unpaid', checkout.data?.order?.status === 'Pending' && checkout.data?.order?.paymentStatus === 'Unpaid');
    assert('pricing includes flat delivery charge', checkout.data?.order?.pricing?.delivery === 60 && checkout.data?.order?.pricing?.total === 330, JSON.stringify(checkout.data?.order?.pricing));
    assert('cart cleared after COD checkout (CHK-4)', checkout.data?.requiresPayment === false);

    const cartAfter = await call('GET', '/api/cart', { token: customerToken, expect: 200 });
    assert('cart is empty after checkout', cartAfter.data?.cart?.items?.length === 0);

    const stockA = await Product.findById(productAId).select('stock');
    assert('stock A reserved atomically 10 -> 7 (BR-2)', stockA.stock === 7, `stock=${stockA.stock}`);

    const stockB = await Product.findById(productBId).select('stock');
    assert('stock B untouched (was never ordered)', stockB.stock === 3, `stock=${stockB.stock}`);

    const myOrders = await call('GET', '/api/orders/my', { token: customerToken, expect: 200 });
    assert('my orders lists the order', myOrders.data?.total === 1 && myOrders.data?.items[0]?.orderNo === orderNo);

    const doubleCheckout = await call('POST', '/api/orders/checkout', {
      token: customerToken,
      body: { delivery: { name: 'X', phone: '01711111111', address: 'Somewhere long enough' }, paymentMethod: 'COD' },
      expect: 400,
    });
    assert('second checkout with empty cart rejected', doubleCheckout.status === 400);
  }

  // -------------------------------------------------------------------------
  section('Manager order flow (MGR-4, status machine)');
  {
    const managerOrders = await call('GET', '/api/manager/orders', { token: mgr1Token, expect: 200 });
    assert('manager 1 sees the order for their store', managerOrders.data?.total === 1 && managerOrders.data?.items[0]?.customer?.name === 'Customer One');

    const manager2Orders = await call('GET', '/api/manager/orders', { token: mgr2Token, expect: 200 });
    assert('manager 2 does not see the order (scoped)', manager2Orders.data?.total === 0);

    const skip = await call('PATCH', `/api/manager/orders/${orderId}/status`, {
      token: mgr1Token,
      body: { status: 'Delivered' },
      expect: 400,
    });
    assert('invalid transition Pending -> Delivered rejected', skip.status === 400);

    const toConfirmed = await call('PATCH', `/api/manager/orders/${orderId}/status`, {
      token: mgr1Token,
      body: { status: 'Confirmed' },
      expect: 200,
    });
    assert('Pending -> Confirmed allowed', toConfirmed.data?.order?.status === 'Confirmed');

    const customerCancel = await call('PATCH', `/api/orders/${orderId}/cancel`, { token: customerToken });
    assert('customer cannot cancel a Confirmed order (BR-7)', customerCancel.status === 400);

    const mgr2Try = await call('PATCH', `/api/manager/orders/${orderId}/status`, {
      token: mgr2Token,
      body: { status: 'Processing' },
      expect: 404,
    });
    assert('manager 2 cannot touch manager 1 order -> 404', mgr2Try.status === 404);

    for (const status of ['Processing', 'Ready for Delivery', 'Out for Delivery', 'Delivered']) {
      const step = await call('PATCH', `/api/manager/orders/${orderId}/status`, {
        token: mgr1Token,
        body: { status },
        expect: 200,
      });
      assert(`transition to ${status}`, step.status === 200, step.data?.message);
    }

    const delivered = await call('GET', '/api/orders/my', { token: customerToken, expect: 200 });
    const deliveredOrder = delivered.data?.items?.[0];
    assert('COD payment becomes Paid on Delivered (BR-5)', deliveredOrder?.paymentStatus === 'Paid', deliveredOrder?.paymentStatus);
    assert('terminal order cannot be cancelled', deliveredOrder?.canCancel === false);

    const payment = await Payment.findOne({ orderId });
    assert('COD payment record marked Paid', payment?.status === 'Paid' && Boolean(payment?.paidAt));
  }

  // -------------------------------------------------------------------------
  section('Customer dashboard (CUS-1)');
  {
    const stats = await call('GET', '/api/customer/stats', { token: customerToken, expect: 200 });
    assert('customer stats total = 1', stats.data?.stats?.total === 1);
    assert('customer stats completed = 1', stats.data?.stats?.completed === 1);
    assert('recent order listed with store name', stats.data?.stats?.recentOrders?.[0]?.orderNo === orderNo && stats.data?.stats?.recentOrders?.[0]?.storeName?.length > 0);
  }

  // -------------------------------------------------------------------------
  section('Manager dashboard (MGR-1, Challenge 3)');
  {
    const stats = await call('GET', '/api/manager/stats', { token: mgr1Token, expect: 200 });
    const data = stats.data?.stats;
    assert('product counters add up', data?.products?.total === 2 && data?.products?.outOfStock === 0, JSON.stringify(data?.products));
    assert('low stock bucket counts kiwi (3 <= 5)', data?.products?.lowStock === 1, `low=${data?.products?.lowStock}`);
    assert('order counters: total 1, completed 1', data?.orders?.total === 1 && data?.orders?.completed === 1);
    assert('total sales equals the paid order', data?.totalSales === 330, `sales=${data?.totalSales}`);
    assert('top products computed via $unwind', data?.topProducts?.length >= 1);

    const manager2Stats = await call('GET', '/api/manager/stats', { token: mgr2Token, expect: 200 });
    assert('manager 2 stats scoped to own store', manager2Stats.data?.stats?.products?.total === 1 && manager2Stats.data?.stats?.orders?.total === 0);
  }

  // -------------------------------------------------------------------------
  section('Admin (ADM-1..3)');
  {
    const stats = await call('GET', '/api/admin/stats', { token: adminToken, expect: 200 });
    const data = stats.data?.stats;
    // customers = customer@smoke.test + the downgraded "sneaky" registration
    assert('admin counters: customers, managers, stores, products, orders', data?.totalCustomers === 2 && data?.totalManagers === 2 && data?.totalStores === 2 && data?.totalProducts === 3 && data?.totalOrders === 1, JSON.stringify(data));
    assert('admin delivered = 1, pending = 0', data?.deliveredOrders === 1 && data?.pendingOrders === 0);
    assert('revenue sums Paid payments only (BR-5)', data?.totalRevenue === 330, `revenue=${data?.totalRevenue}`);
    assert('orders-per-day series present', Array.isArray(data?.ordersPerDay) && data?.ordersPerDay.length >= 1);

    const managers = await call('GET', '/api/admin/managers', { token: adminToken, expect: 200 });
    assert('admin lists both managers with stores', managers.data?.items?.length === 2 && managers.data?.items?.every((m) => Boolean(m.store)));

    const mgr2Id = managers.data?.items?.find((m) => m.email === 'mgr2@smoke.test')?.id;
    const deactivate = await call('PATCH', `/api/admin/managers/${mgr2Id}/status`, {
      token: adminToken,
      body: { isActive: false },
      expect: 200,
    });
    assert('admin deactivates manager 2', deactivate.data?.manager?.isActive === false);

    const bannedLogin = await call('POST', '/api/auth/login', {
      body: { email: 'mgr2@smoke.test', password: 'Secret1' },
      expect: 403,
    });
    assert('deactivated manager cannot log in (AUTH-8)', bannedLogin.status === 403);

    const bannedRequest = await call('GET', '/api/manager/store', { token: mgr2Token });
    assert('deactivated manager rejected on protected routes (AUTH-8)', bannedRequest.status === 403);

    const publicAfter = await call('GET', '/api/products', { expect: 200 });
    const visibleNames = (publicAfter.data?.items || []).map((item) => item.name);
    assert('deactivated manager products hidden publicly', !visibleNames.includes('Organic Honey'), visibleNames.join(', '));

    const storesAfter = await call('GET', '/api/stores', { expect: 200 });
    assert('deactivated manager store hidden', storesAfter.data?.items?.length === 1);

    const transactions = await call('GET', '/api/admin/transactions', { token: adminToken, expect: 200 });
    assert('transactions list shows the COD payment', transactions.data?.total === 1 && transactions.data?.items[0]?.orderNo === orderNo);

    const paidFilter = await call('GET', '/api/admin/transactions?status=Paid', { token: adminToken, expect: 200 });
    assert('status filter: Paid returns 1', paidFilter.data?.total === 1);
    const unpaidFilter = await call('GET', '/api/admin/transactions?status=Unpaid', { token: adminToken, expect: 200 });
    assert('status filter: Unpaid returns 0', unpaidFilter.data?.total === 0);

    // Toggle back so the rest of the suite can use manager 2 again.
    const reactivate = await call('PATCH', `/api/admin/managers/${mgr2Id}/status`, {
      token: adminToken,
      body: { isActive: true },
      expect: 200,
    });
    assert('admin reactivates manager 2', reactivate.data?.manager?.isActive === true);
    const backIn = await call('POST', '/api/auth/login', {
      body: { email: 'mgr2@smoke.test', password: 'Secret1' },
      expect: 200,
    });
    assert('reactivated manager can log in again', backIn.status === 200);
  }

  // -------------------------------------------------------------------------
  section('Cart recovery after conflict + product delete cleanup');
  {
    const reAdd = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productAId, qty: 1 },
      expect: 201,
    });
    assert('product A re-added after conflict clear', reAdd.status === 201);

    const conflictAgain = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productCId, qty: 1 },
      expect: 409,
    });
    assert('conflict reported again', conflictAgain.status === 409);

    const cleared = await call('DELETE', '/api/cart', { token: customerToken, expect: 200 });
    assert('client clears cart on conflict', cleared.data?.cart?.items?.length === 0);

    const addC = await call('POST', '/api/cart/items', {
      token: customerToken,
      body: { productId: productCId, qty: 1 },
      expect: 201,
    });
    assert('product C adds after clear', addC.status === 201);

    // Delete a product that sits in a cart and confirm the cart is cleaned.
    const deleted = await call('DELETE', `/api/manager/products/${productCId}`, { token: mgr2Token, expect: 200 });
    assert('manager deletes own product', deleted.status === 200);

    const cartAfterDelete = await call('GET', '/api/cart', { token: customerToken, expect: 200 });
    assert('deleted product removed from cart', cartAfterDelete.data?.cart?.items?.length === 0);

    const goneDetail = await call('GET', `/api/products/${productCId}`);
    assert('deleted product 404s publicly', goneDetail.status === 404);
  }

  // -------------------------------------------------------------------------
  section('Integrations degrade gracefully');
  let onlineOrderId;
  {
    // Build a real online (SSLCommerz) order to probe the gateway path.
    await call('POST', '/api/cart/items', { token: customerToken, body: { productId: productAId, qty: 1 }, expect: 201 });
    const onlineCheckout = await call('POST', '/api/orders/checkout', {
      token: customerToken,
      body: {
        delivery: { name: 'Customer One', phone: '01712345678', address: 'House 1, Road 1, Dhaka' },
        paymentMethod: 'SSLCommerz',
      },
      expect: 201,
    });
    onlineOrderId = onlineCheckout.data?.order?.id;
    assert('online checkout creates an unpaid order', onlineCheckout.status === 201 && onlineCheckout.data?.requiresPayment === true);

    const cartBeforePayment = await call('GET', '/api/cart', { token: customerToken, expect: 200 });
    assert('cart still holds items before gateway success (CHK-4)', cartBeforePayment.data?.cart?.items?.length === 1);

    const ai = await call('POST', '/api/ai/chat', {
      token: customerToken,
      body: { message: 'Suggest a weekly list' },
    });
    assert('AI without GEMINI_API_KEY -> 503 friendly message', ai.status === 503, ai.data?.message);

    const upload = await call('POST', '/api/uploads/image', {
      token: customerToken,
      body: { image: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
    });
    assert('upload without IMGBB_API_KEY -> 503', upload.status === 503, upload.data?.message);

    const paymentInit = await call('POST', '/api/payments/init', {
      token: customerToken,
      body: { orderId: onlineOrderId },
    });
    assert('gateway init without credentials -> 503', paymentInit.status === 503, paymentInit.data?.message);

    const initCod = await call('POST', '/api/payments/init', {
      token: customerToken,
      body: { orderId },
    });
    assert('init on a COD order -> 400', initCod.status === 400, initCod.data?.message);

    const badCallback = await call('GET', '/api/payments/success?tran_id=DOES-NOT-EXIST');
    assert('payment callback redirects to client result page (PAY-4)', badCallback.status === 302 && String(badCallback.headers.get('location')).startsWith('http://localhost:5173/payment/'), String(badCallback.headers.get('location')));

    const ipn = await call('POST', '/api/payments/ipn', { body: {} });
    assert('IPN always answers 200', ipn.status === 200);
  }

  // -------------------------------------------------------------------------
  section('Validation & error shape');
  {
    const invalid = await call('GET', '/api/products?sort=bogus&limit=9999');
    assert('query validation -> 400 with details', invalid.status === 400 && Array.isArray(invalid.data?.details));

    const malformed = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ not json',
    });
    const malformedData = await malformed.json().catch(() => null);
    assert('malformed JSON -> 400 not HTML', malformed.status === 400 && malformedData?.success === false);
  }
} catch (error) {
  failed += 1;
  console.error('\nSMOKE TEST CRASHED:', error);
} finally {
  server.close();
  await disconnectDB().catch(() => {});
  await mongod.stop();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
