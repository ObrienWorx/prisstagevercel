import mongoose, { Schema, Document } from 'mongoose';

export interface ICheckoutToken extends Document {
  token: string;
  subscriberId: string;
  planSlug: string;
  saleOffer: boolean;
  externalId: string;
  expectedAmount: number;
  isNewAccount: boolean;
  createdAt: Date;
}

const CheckoutTokenSchema = new Schema<ICheckoutToken>({
  token: { type: String, required: true, unique: true, index: true },
  subscriberId: { type: String, required: true },
  planSlug: { type: String, required: true },
  saleOffer: { type: Boolean, default: false },
  externalId: { type: String, required: true },
  expectedAmount: { type: Number, required: true },
  isNewAccount: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 1800 }, // TTL: 30 min
});

export default mongoose.models.CheckoutToken ||
  mongoose.model<ICheckoutToken>('CheckoutToken', CheckoutTokenSchema);
