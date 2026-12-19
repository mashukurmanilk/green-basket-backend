import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const storeSchema = new Schema(
  {
    // One store per manager; auto-created when a Store Manager registers.
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: [true, 'Store name is required'], trim: true, maxlength: 100 },
    address: { type: String, trim: true, default: '', maxlength: 300 },
    logo: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);

export default model('Store', storeSchema);
