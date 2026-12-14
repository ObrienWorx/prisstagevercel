import { NextRequest } from 'next/server';
import crypto from 'crypto';
import connectDB from '@/lib/mongoose';
import Product from '@/models/Product';
import Subscriber from '@/models/Subscriber';
import CheckoutToken from '@/models/CheckoutToken';
import { verifySubscriberToken } from '@/lib/subscriberJwt';
import { ensureCustomer, createIframeUrl, paExternalId } from '@/lib/payAdvantage';
import { successResponse, errorResponse } from '@/lib/apiResponse';

function getToken(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) return auth.substring(7);
  return req.cookies.get('subscriber_token')?.value ?? null;
}

export async function POST(req: NextRequest) {
  const authToken = getToken(req);
  if (!authToken) return errorResponse('Not authenticated', 401);
  const payload = verifySubscriberToken(authToken);
  if (!payload) return errorResponse('Invalid token', 401);

  const { planSlug, saleOffer } = await req.json();
  if (!planSlug) return errorResponse('planSlug required');

  await connectDB();
  const product = await Product.findOne({ slug: planSlug, status: 'published', isActive: true });
  if (!product) return errorResponse('Product not found', 404);

  const sub = await Subscriber.findById(payload.subscriberId).select('name email').lean() as { name: string; email: string } | null;
  if (!sub) return errorResponse('Subscriber not found', 404);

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

  try {
    // ensureCustomer searches by ExternalID=subscriberId, creates if missing, returns PA code
    const customerCode = await ensureCustomer(payload.subscriberId, sub.name, sub.email);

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
      subscriberId: payload.subscriberId,
      planSlug,
      saleOffer: saleOffer === true,
      externalId,
      expectedAmount: price,
    });

    return successResponse({ iframeUrl, checkoutToken });
  } catch (e) {
    return errorResponse('Failed to create payment form: ' + String(e), 500);
  }
}
