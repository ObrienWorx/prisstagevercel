import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongoose';
import Product from '@/models/Product';
import CheckoutToken from '@/models/CheckoutToken';
import { verifySubscriberToken } from '@/lib/subscriberJwt';
import { verifyCharge } from '@/lib/payAdvantage';
import { createOrderRecord } from '@/lib/createOrderRecord';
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

  const { chargeCode, cardCode, checkoutToken } = await req.json();
  if (!chargeCode || !cardCode || !checkoutToken) return errorResponse('chargeCode, cardCode and checkoutToken required');

  await connectDB();

  const ct = await CheckoutToken.findOneAndDelete({ token: checkoutToken });
  if (!ct) return errorResponse('Invalid or expired checkout session', 400);
  if (ct.subscriberId !== payload.subscriberId) return errorResponse('Session mismatch', 403);

  const product = await Product.findOne({ slug: ct.planSlug, status: 'published', isActive: true });
  if (!product) return errorResponse('Product not found', 404);

  // Server-side charge verification
  try {
    const charge = await verifyCharge(chargeCode, cardCode);
    console.log('[PA capture] chargeCode:', chargeCode, 'charge:', JSON.stringify(charge));
    if ((charge.ChargeStatus ?? '').toLowerCase() !== 'approved') {
      return errorResponse(`Payment not approved (status: ${charge.ChargeStatus ?? 'null'})`, 400);
    }
    const chargedAmount = charge.Payment?.Amount;
    if (chargedAmount == null || Math.abs(chargedAmount - ct.expectedAmount) > 0.01) {
      return errorResponse('Payment amount mismatch', 400);
    }
  } catch (e) {
    return errorResponse('Payment verification failed: ' + String(e), 400);
  }

  try {
    // paymentReference is unique — prevents the same charge from activating two orders
    const order = await createOrderRecord({
      subscriberId: payload.subscriberId,
      productId: product._id.toString(),
      pricePaid: ct.expectedAmount,
      paymentGateway: 'payadvantage',
      paymentStatus: 'completed',
      notes: `Pay Advantage charge: ${chargeCode}`,
      paymentReference: `pa_${chargeCode}`,
    });

    return successResponse({ orderNumber: order.orderNumber }, 'Subscription activated.');
  } catch (e: any) {
    if (e?.code === 11000) return errorResponse('This payment has already been used', 409);
    return errorResponse('Order creation failed: ' + String(e), 500);
  }
}
