import { NextRequest } from 'next/server';
import crypto from 'crypto';
import connectDB from '@/lib/mongoose';
import Product from '@/models/Product';
import Subscriber from '@/models/Subscriber';
import CheckoutToken from '@/models/CheckoutToken';
import { ensureCustomer, createIframeUrl, paExternalId } from '@/lib/payAdvantage';
import { successResponse, errorResponse } from '@/lib/apiResponse';

export async function POST(req: NextRequest) {
  const { planSlug, saleOffer, name, email } = await req.json();
  if (!planSlug) return errorResponse('planSlug required');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return errorResponse('Valid email is required');
  }

  await connectDB();
  const product = await Product.findOne({ slug: planSlug, status: 'published', isActive: true });
  if (!product) return errorResponse('Product not found', 404);

  const now = new Date();
  const isSaleActive = saleOffer === true && product.salePrice != null &&
    (!product.saleStartDate || new Date(product.saleStartDate) <= now) &&
    (!product.saleEndDate || new Date(product.saleEndDate) >= now);
  const isSaleEnded = saleOffer === true && product.saleEndDate && new Date(product.saleEndDate) < now;
  const price = isSaleActive
    ? product.salePrice!
    : isSaleEnded && product.saleOverPrice != null
      ? product.saleOverPrice
      : product.regularPrice;

  if (price <= 0) return errorResponse('Use free checkout for zero-price products');

  const normalEmail = email.trim().toLowerCase();
  let subscriber = await Subscriber.findOne({ email: normalEmail });
  let isNewAccount = false;

  if (!subscriber) {
    isNewAccount = true;
    const tempPassword = crypto.randomBytes(12).toString('hex');
    const displayName = name?.trim() || normalEmail.split('@')[0];
    subscriber = await Subscriber.create({
      name: displayName,
      email: normalEmail,
      password: tempPassword,
      plainPassword: tempPassword,
      phone: 'N/A',
      isActive: true,
      isEmailVerified: true,
    });
  }

  try {
    const subscriberId = subscriber._id.toString();
    const customerCode = await ensureCustomer(subscriberId, subscriber.name as string, normalEmail);

    const externalId = paExternalId();
    const iframeUrl = await createIframeUrl({
      customerCode,
      amount: price,
      description: `PristineGaze - ${product.name}`,
      externalId,
    });

    const checkoutToken = crypto.randomBytes(32).toString('hex');
    await CheckoutToken.create({
      token: checkoutToken,
      subscriberId,
      planSlug,
      saleOffer: saleOffer === true,
      externalId,
      expectedAmount: price,
      isNewAccount,
    });

    return successResponse({
      iframeUrl,
      checkoutToken,
      isNewAccount,
      subscriberName: subscriber.name,
      subscriberEmail: normalEmail,
    });
  } catch (e) {
    return errorResponse('Failed to create payment form: ' + String(e), 500);
  }
}
