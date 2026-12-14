import Order from '@/models/Order';
import Transaction from '@/models/Transaction';
import UserProduct from '@/models/UserProduct';
import Product from '@/models/Product';
import Subscriber from '@/models/Subscriber';
import { calculateExpiryDate } from './orderHelpers';
import { sendInvoiceEmail } from './email';

interface CreateOrderInput {
  subscriberId: string;
  productId: string;
  pricePaid: number;
  paymentGateway: string;
  paymentStatus: 'pending' | 'completed';
  startDate?: Date;
  notes?: string;
  paymentReference?: string;
}

export async function createOrderRecord({
  subscriberId, productId, pricePaid, paymentGateway, paymentStatus, startDate, notes, paymentReference,
}: CreateOrderInput) {
  const product = await Product.findById(productId);
  if (!product) throw new Error('Product not found');

  const purchaseDate = new Date();

  let start: Date;
  if (startDate) {
    start = startDate;
  } else {
    const existing = await UserProduct.findOne({
      subscriber: subscriberId,
      product: productId,
      isActive: true,
      expiryDate: { $gt: purchaseDate },
    }).sort({ expiryDate: -1 });
    if (existing) {
      start = new Date(existing.expiryDate);
      start.setDate(start.getDate() + 1);
    } else {
      start = purchaseDate;
    }
  }

  const expiry = calculateExpiryDate(start, product.durationType, product.durationValue);
  const orderStatus = paymentStatus === 'completed' ? 'completed' : 'pending';

  const order = await Order.create({
    subscriber: subscriberId,
    product: productId,
    pricePaid,
    paymentStatus,
    orderStatus,
    purchaseDate,
    expiryDate: expiry,
    notes: notes ?? '',
    ...(paymentReference ? { paymentReference } : {}),
  });

  await Transaction.create({
    order: order._id,
    subscriber: subscriberId,
    product: productId,
    amount: pricePaid,
    paymentGateway,
    paymentStatus,
    paymentDate: purchaseDate,
    notes: notes ?? '',
  });

  await UserProduct.create({
    subscriber: subscriberId,
    product: productId,
    order: order._id,
    startDate: start,
    expiryDate: expiry,
    isActive: paymentStatus === 'completed',
  });

  const bundled = (product.bundledProducts ?? [])
    .map((id) => id.toString())
    .filter((id) => id !== productId);
  const uniqueBundled = [...new Set(bundled)];
  if (uniqueBundled.length > 0) {
    await UserProduct.insertMany(
      uniqueBundled.map((bundledId) => ({
        subscriber: subscriberId,
        product: bundledId,
        order: order._id,
        startDate: start,
        expiryDate: expiry,
        isActive: paymentStatus === 'completed',
      }))
    );
  }

  // Send welcome + invoice email (non-blocking)
  try {
    const sub = await Subscriber.findById(subscriberId).select('name email phone').lean() as { name?: string; email?: string; phone?: string } | null;
    if (sub?.email) {
      await sendInvoiceEmail(sub.email, {
        orderNumber: order.orderNumber,
        invoiceDate: order.createdAt ?? purchaseDate,
        billTo: { name: sub.name || '', email: sub.email, phone: sub.phone },
        items: [{
          name: product.name,
          durationValue: product.durationValue,
          durationType: product.durationType,
          startDate: start,
          expiryDate: expiry,
          pricePaid,
        }],
        total: pricePaid,
      });
    }
  } catch { /* email failure must not fail the order */ }

  return order;
}
