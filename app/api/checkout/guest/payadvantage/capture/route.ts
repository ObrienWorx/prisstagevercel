import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongoose';
import Product from '@/models/Product';
import Subscriber from '@/models/Subscriber';
import CheckoutToken from '@/models/CheckoutToken';
import { verifyCharge } from '@/lib/payAdvantage';
import { createOrderRecord } from '@/lib/createOrderRecord';
import { signSubscriberToken } from '@/lib/subscriberJwt';
import { successResponse, errorResponse } from '@/lib/apiResponse';

export async function POST(req: NextRequest) {
  const { chargeCode, cardCode, checkoutToken } = await req.json();
  if (!chargeCode || !cardCode || !checkoutToken) return errorResponse('chargeCode, cardCode and checkoutToken required');

  await connectDB();

  const ct = await CheckoutToken.findOneAndDelete({ token: checkoutToken });
  if (!ct) return errorResponse('Invalid or expired checkout session', 400);

  const subscriber = await Subscriber.findById(ct.subscriberId);
  if (!subscriber) return errorResponse('Subscriber not found', 404);

  const product = await Product.findOne({ slug: ct.planSlug, status: 'published', isActive: true });
  if (!product) return errorResponse('Product not found', 404);

  // Server-side charge verification
  try {
    const charge = await verifyCharge(chargeCode, cardCode);
    console.log('[PA guest capture] chargeCode:', chargeCode, 'charge:', JSON.stringify(charge));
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
    // paymentReference unique index prevents the same charge from activating two orders
    const order = await createOrderRecord({
      subscriberId: ct.subscriberId,
      productId: product._id.toString(),
      pricePaid: ct.expectedAmount,
      paymentGateway: 'payadvantage',
      paymentStatus: 'completed',
      notes: `Pay Advantage charge: ${chargeCode}`,
      paymentReference: `pa_${chargeCode}`,
    });

    // Only issue a JWT for newly-created accounts — existing accounts must log in normally
    const jwtToken = ct.isNewAccount
      ? signSubscriberToken({
          subscriberId: subscriber._id.toString(),
          email: subscriber.email,
          name: subscriber.name,
        })
      : null;

    return successResponse({
      orderNumber: order.orderNumber,
      ...(jwtToken ? { token: jwtToken } : {}),
      subscriber: { name: subscriber.name, email: subscriber.email },
      isNewAccount: ct.isNewAccount,
    }, 'Payment successful! Subscription activated.');
  } catch (e: any) {
    if (e?.code === 11000) return errorResponse('This payment has already been used', 409);
    return errorResponse('Order creation failed: ' + String(e), 500);
  }
}
