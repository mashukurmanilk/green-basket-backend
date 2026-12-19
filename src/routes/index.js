import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './users.routes.js';
import productRoutes from './products.routes.js';
import categoryRoutes from './categories.routes.js';
import storeRoutes from './stores.routes.js';
import managerRoutes from './manager.routes.js';
import uploadRoutes from './uploads.routes.js';
import cartRoutes from './cart.routes.js';
import orderRoutes from './orders.routes.js';
import customerRoutes from './customer.routes.js';
import paymentRoutes from './payments.routes.js';
import adminRoutes from './admin.routes.js';
import aiRoutes from './ai.routes.js';
import healthRoutes from './health.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/products', productRoutes);
router.use('/categories', categoryRoutes);
router.use('/stores', storeRoutes);
router.use('/manager', managerRoutes);
router.use('/uploads', uploadRoutes);
router.use('/cart', cartRoutes);
router.use('/orders', orderRoutes);
router.use('/customer', customerRoutes);
router.use('/payments', paymentRoutes);
router.use('/admin', adminRoutes);
router.use('/ai', aiRoutes);

export default router;
