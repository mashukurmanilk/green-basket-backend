import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const productSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: [true, 'Product name is required'], trim: true, maxlength: 120 },
    description: { type: String, trim: true, default: '', maxlength: 2000 },
    imageUrl: { type: String, trim: true, default: '' },
    unit: { type: String, required: [true, 'Unit is required'], trim: true, maxlength: 40 },
    price: { type: Number, required: [true, 'Price is required'], min: [0, 'Price cannot be negative'] },
    discountPrice: {
      type: Number,
      min: [0, 'Discount price cannot be negative'],
      default: null,
      validate: {
        // BR-6: a discounted price must be lower than the regular price.
        validator(value) {
          if (value == null) return true;
          const price = typeof this.price === 'number' ? this.price : this.get?.('price');
          return typeof price === 'number' ? value < price : value >= 0;
        },
        message: 'Discount price must be lower than the regular price',
      },
    },
    stock: { type: Number, required: true, default: 0, min: [0, 'Stock cannot be negative'] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Challenge 2/4: fast text search and filtered, sorted, paginated listings.
productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ storeId: 1, categoryId: 1, price: 1 });

export default model('Product', productSchema);
