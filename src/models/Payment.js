import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tranId: { type: String, required: true, unique: true },
    valId: { type: String, default: '' },
    amount: { type: Number, required: true },
    status: { type: String, enum: ['Paid', 'Unpaid'], default: 'Unpaid', index: true },
    method: { type: String, enum: ['COD', 'SSLCommerz'], required: true },
    gatewayResponse: { type: Schema.Types.Mixed },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export default model('Payment', paymentSchema);
