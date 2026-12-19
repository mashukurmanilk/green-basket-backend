import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // BR-8: a cart holds items from one store at a time (null while empty).
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', default: null },
    items: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        qty: { type: Number, required: true, min: 1, default: 1 },
        _id: false,
      },
    ],
  },
  { timestamps: true },
);

export default model('Cart', cartSchema);
