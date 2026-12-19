import { Router } from 'express';
import * as cart from '../controllers/cart.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { addToCartSchema, updateCartItemSchema, cartItemParams } from '../validation/cart.schema.js';

const router = Router();

router.use(verifyToken);

router.get('/', cart.getCart);
router.post('/items', validateBody(addToCartSchema), cart.addItem);
router.patch('/items/:productId', validateParams(cartItemParams), validateBody(updateCartItemSchema), cart.updateItem);
router.delete('/items/:productId', validateParams(cartItemParams), cart.removeItem);
router.delete('/', cart.clearCart);

export default router;
