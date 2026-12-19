import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const orderSchema = new Schema(
  {
    orderNo: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    // Snapshot of the products at purchase time so history survives edits/deletes.
    items: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        name: { type: String, required: true },
        imageUrl: { type: String, default: '' },
        unit: { type: String, default: '' },
        price: { type: Number, required: true },
        discountPrice: { type: Number, default: null },
        qty: { type: Number, required: true, min: 1 },
        _id: false,
      },
    ],
    pricing: {
      subtotal: { type: Number, required: true },
      discount: { type: Number, required: true, default: 0 },
      delivery: { type: Number, required: true, default: 0 },
      total: { type: Number, required: true },
    },
    delivery: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
    },
    paymentMethod: { type: String, enum: ['COD', 'SSLCommerz'], required: true },
    paymentStatus: { type: String, enum: ['Paid', 'Unpaid'], default: 'Unpaid', index: true },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'Processing', 'Ready for Delivery', 'Out for Delivery', 'Delivered', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        note: { type: String, default: '' },
        _id: false,
      },
    ],
  },
  { timestamps: true },
);

orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ storeId: 1, status: 1 });

export default model('Order', orderSchema);
