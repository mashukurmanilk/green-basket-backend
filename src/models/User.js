import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 80 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    photoURL: { type: String, trim: true, default: '' },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ['admin', 'manager', 'user'], default: 'user' },
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
    isActive: { type: Boolean, default: true },
    resetTokenHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

/** Never leak password material or reset tokens to API consumers. */
userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    photoURL: this.photoURL,
    role: this.role,
    provider: this.provider,
    isActive: this.isActive,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default model('User', userSchema);
