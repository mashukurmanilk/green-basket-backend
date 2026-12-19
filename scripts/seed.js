/**
 * Idempotent seed: admin, demo Store Managers + stores, categories and
 * grocery products. Safe to run repeatedly — upserts only, never wipes edits.
 *
 *   npm run seed
 *
 * Override credentials with ADMIN_EMAIL / ADMIN_PASSWORD / MANAGER_PASSWORD
 * in .env.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
import User from '../src/models/User.js';
import Store from '../src/models/Store.js';
import Category from '../src/models/Category.js';
import Product from '../src/models/Product.js';

const img = (slug) => `https://cdn.dummyjson.com/product-images/groceries/${slug}/thumbnail.webp`;

const CATEGORIES = [
  { name: 'Fruits', slug: 'fruits' },
  { name: 'Vegetables', slug: 'vegetables' },
  { name: 'Dairy & Eggs', slug: 'dairy-eggs' },
  { name: 'Meat & Fish', slug: 'meat-fish' },
  { name: 'Beverages', slug: 'beverages' },
  { name: 'Snacks & Sweets', slug: 'snacks-sweets' },
  { name: 'Pantry Staples', slug: 'pantry-staples' },
  { name: 'Household', slug: 'household' },
  { name: 'Pet Supplies', slug: 'pet-supplies' },
  { name: 'Health & Fitness', slug: 'health-fitness' },
];

// store: 1 = Fresh Mart Downtown, 2 = Organic Corner
const PRODUCTS = [
  // Fruits
  { store: 1, category: 'fruits', name: 'Fresh Apples', slug: 'apple', unit: '1 kg', price: 180, discountPrice: 150, stock: 60, description: 'Crisp, juicy apples picked this morning. Great for snacks, salads and juicing.' },
  { store: 1, category: 'fruits', name: 'Green Kiwi', slug: 'kiwi', unit: '4 pcs', price: 240, stock: 28, description: 'Sweet-tart kiwis rich in vitamin C. Ready to eat.' },
  { store: 1, category: 'fruits', name: 'Lemons', slug: 'lemon', unit: '250 g', price: 60, stock: 3, description: 'Fresh lemons for drinks, curries and dressings.' },
  { store: 2, category: 'fruits', name: 'Strawberries', slug: 'strawberry', unit: '500 g', price: 220, stock: 18, description: 'Bright red strawberries, sweet and fragrant.' },
  { store: 2, category: 'fruits', name: 'Mulberries', slug: 'mulberry', unit: '500 g', price: 160, stock: 2, description: 'Fresh local mulberries, perfect with yogurt.' },

  // Vegetables
  { store: 1, category: 'vegetables', name: 'Cucumber', slug: 'cucumber', unit: '500 g', price: 40, stock: 45, description: 'Cooling fresh cucumbers for salads and water.' },
  { store: 1, category: 'vegetables', name: 'Green Bell Pepper', slug: 'green-bell-pepper', unit: '500 g', price: 90, stock: 22, description: 'Crunchy green capsicum, great for stir-fries.' },
  { store: 1, category: 'vegetables', name: 'Green Chili Peppers', slug: 'green-chili-pepper', unit: '250 g', price: 50, stock: 4, description: 'Spicy green chilies to heat up any dish.' },
  { store: 2, category: 'vegetables', name: 'Potatoes', slug: 'potatoes', unit: '1 kg', price: 60, stock: 80, description: 'Everyday potatoes for curries, fries and roasts.' },
  { store: 2, category: 'vegetables', name: 'Red Onions', slug: 'red-onions', unit: '1 kg', price: 70, stock: 55, description: 'Sharp red onions, a kitchen staple.' },

  // Dairy & Eggs
  { store: 1, category: 'dairy-eggs', name: 'Fresh Milk', slug: 'milk', unit: '1 L', price: 95, discountPrice: 85, stock: 40, description: 'Pasteurised full-cream milk, delivered cold.' },
  { store: 1, category: 'dairy-eggs', name: 'Farm Eggs', slug: 'eggs', unit: '12 pcs', price: 150, stock: 35, description: 'A dozen large farm-fresh eggs.' },

  // Meat & Fish
  { store: 1, category: 'meat-fish', name: 'Beef Steak', slug: 'beef-steak', unit: '500 g', price: 850, stock: 12, description: 'Tender beef cuts, hand-trimmed and chilled.' },
  { store: 1, category: 'meat-fish', name: 'Chicken Meat', slug: 'chicken-meat', unit: '1 kg', price: 340, discountPrice: 299, stock: 25, description: 'Fresh chicken, cleaned and ready to cook.' },
  { store: 2, category: 'meat-fish', name: 'Fish Steak', slug: 'fish-steak', unit: '500 g', price: 650, stock: 10, description: 'Meaty fish steaks, ideal for grilling.' },

  // Beverages
  { store: 1, category: 'beverages', name: 'Mango Juice', slug: 'juice', unit: '1 L', price: 120, stock: 30, description: 'Refreshing mango juice made from real fruit.' },
  { store: 1, category: 'beverages', name: 'Soft Drinks', slug: 'soft-drinks', unit: '1 L', price: 45, stock: 70, description: 'Chilled fizzy soft drinks for any occasion.' },
  { store: 2, category: 'beverages', name: 'Mineral Water', slug: 'water', unit: '1 L', price: 35, stock: 90, description: 'Clean drinking water, sealed bottle.' },
  { store: 2, category: 'beverages', name: 'Nescafe Coffee', slug: 'nescafe-coffee', unit: '200 g', price: 450, stock: 16, description: 'Instant coffee with a rich, bold aroma.' },

  // Snacks & Sweets
  { store: 1, category: 'snacks-sweets', name: 'Honey Jar', slug: 'honey-jar', unit: '500 g', price: 520, discountPrice: 470, stock: 14, description: 'Pure natural honey, raw and unfiltered.' },
  { store: 2, category: 'snacks-sweets', name: 'Vanilla Ice Cream', slug: 'ice-cream', unit: '1 L', price: 260, stock: 8, description: 'Creamy vanilla ice cream, keep frozen.' },

  // Pantry Staples
  { store: 1, category: 'pantry-staples', name: 'Soybean Cooking Oil', slug: 'cooking-oil', unit: '2 L', price: 420, stock: 48, description: 'Refined cooking oil for everyday meals.' },
  { store: 1, category: 'pantry-staples', name: 'Premium Rice', slug: 'rice', unit: '5 kg', price: 780, discountPrice: 720, stock: 36, description: 'Aromatic long-grain rice, aged to perfection.' },

  // Household
  { store: 1, category: 'household', name: 'Tissue Paper Box', slug: 'tissue-paper-box', unit: '250 sheets', price: 145, discountPrice: 120, stock: 50, description: 'Soft facial tissues, gentle on skin.' },

  // Pet Supplies
  { store: 2, category: 'pet-supplies', name: 'Cat Food', slug: 'cat-food', unit: '1 kg', price: 650, stock: 12, description: 'Complete dry food for adult cats.' },
  { store: 2, category: 'pet-supplies', name: 'Dog Food', slug: 'dog-food', unit: '1 kg', price: 720, stock: 0, description: 'Nutritious kibble for active dogs.' },

  // Health & Fitness
  { store: 2, category: 'health-fitness', name: 'Protein Powder', slug: 'protein-powder', unit: '500 g', price: 1500, stock: 6, description: 'Whey protein powder for workouts and recovery.' },
];

async function upsertUser(fields) {
  const existing = await User.findOne({ email: fields.email });
  if (existing) {
    // Never overwrite an existing password unless explicitly provided.
    delete fields.passwordHash;
    Object.assign(existing, fields);
    await existing.save({ validateBeforeSave: false });
    return { user: existing, created: false };
  }
  const user = await User.create(fields);
  return { user, created: true };
}

async function main() {
  await connectDB();
  console.log('Connected to MongoDB');

  // --- Admin (never self-registers) -------------------------------------
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@greenbasket.test').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin1234';
  const admin = await upsertUser({
    name: 'GreenBasket Admin',
    email: adminEmail,
    passwordHash: await hashPassword(adminPassword),
    role: 'admin',
    provider: 'local',
    photoURL: '',
    isActive: true,
  });
  console.log(`${admin.created ? 'Created' : 'Updated'} admin: ${adminEmail}`);

  // --- Categories --------------------------------------------------------
  for (const category of CATEGORIES) {
    await Category.updateOne(
      { slug: category.slug },
      { $setOnInsert: { name: category.name, slug: category.slug, image: img(category.slug === 'fruits' ? 'apple' : 'potatoes') } },
      { upsert: true },
    );
  }
  console.log(`Seeded ${CATEGORIES.length} categories`);

  // --- Store Managers (each auto-owns one store) -------------------------
  const managerPassword = process.env.MANAGER_PASSWORD || 'Manager123';
  const managers = [
    { email: 'manager@greenbasket.test', name: 'Rahim Uddin', store: { name: 'Fresh Mart Downtown', address: 'House 42, Road 7, Dhanmondi, Dhaka' } },
    { email: 'manager2@greenbasket.test', name: 'Fatema Akter', store: { name: 'Organic Corner', address: 'Shop 12, Gulshan Avenue, Dhaka' } },
  ];

  const storeIds = {};
  for (const [index, entry] of managers.entries()) {
    const { user } = await upsertUser({
      name: entry.name,
      email: entry.email,
      passwordHash: await hashPassword(managerPassword),
      role: 'manager',
      provider: 'local',
      photoURL: '',
      isActive: true,
    });

    let store = await Store.findOne({ managerId: user._id });
    if (!store) {
      store = await Store.create({ managerId: user._id, ...entry.store });
    }
    storeIds[index + 1] = store._id;
    console.log(`Seeded manager ${entry.email} -> ${store.name}`);
  }

  // --- Demo customer ------------------------------------------------------
  const customer = await upsertUser({
    name: 'Nusrat Jahan',
    email: 'customer@greenbasket.test',
    passwordHash: await hashPassword(process.env.CUSTOMER_PASSWORD || 'Customer123'),
    role: 'user',
    provider: 'local',
    photoURL: '',
    isActive: true,
  });
  console.log(`${customer.created ? 'Created' : 'Updated'} customer: customer@greenbasket.test`);

  // --- Products (match on store + name so reruns never duplicate) ---------
  const categorySlugMap = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c]));
  let created = 0;
  let updated = 0;

  for (const product of PRODUCTS) {
    const category = categorySlugMap[product.category];
    const storeId = storeIds[product.store];
    const { slug, store, category: categorySlug, ...fields } = product;

    const result = await Product.updateOne(
      { storeId, name: fields.name },
      {
        $set: {
          ...fields,
          imageUrl: img(slug),
          categoryId: (await Category.findOne({ slug: category.slug }).select('_id'))._id,
          isActive: true,
        },
        $setOnInsert: { storeId },
      },
      { upsert: true },
    );
    if (result.upsertedCount > 0) created += 1;
    else updated += 1;
  }
  console.log(`Products: ${created} created, ${updated} updated`);

  const [users, stores, categories, products] = await Promise.all([
    User.countDocuments(),
    Store.countDocuments(),
    Category.countDocuments(),
    Product.countDocuments(),
  ]);
  console.log(`Totals — users: ${users}, stores: ${stores}, categories: ${categories}, products: ${products}`);
  console.log('\nCredentials:');
  console.log(`  admin     ${adminEmail} / ${adminPassword}`);
  console.log(`  manager   manager@greenbasket.test / ${managerPassword}`);
  console.log(`  manager2  manager2@greenbasket.test / ${managerPassword}`);
  console.log(`  customer  customer@greenbasket.test / ${process.env.CUSTOMER_PASSWORD || 'Customer123'}`);
}

main()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('Seed failed:', error);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
