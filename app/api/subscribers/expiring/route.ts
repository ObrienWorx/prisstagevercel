import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongoose';
import UserProduct from '@/models/UserProduct';
import '@/models/Subscriber';
import '@/models/Product';
import { requireAdmin } from '@/middleware/authMiddleware';
import { paginatedResponse, escapeRegex } from '@/lib/apiResponse';
import type { PipelineStage } from 'mongoose';

const PER_PAGE = 20;

export async function GET(req: NextRequest) {
  const { error } = await requireAdmin(req);
  if (error) return error;
  await connectDB();

  const { searchParams } = new URL(req.url);
  const page   = Math.max(1, parseInt(searchParams.get('page')  || '1', 10));
  const limit  = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || String(PER_PAGE), 10)));
  const filter = searchParams.get('filter') || 'all'; // all | soon | expired | all-expired
  const search = (searchParams.get('search') || '').trim();

  const now = new Date();
  const oneMonthLater = new Date(now);
  oneMonthLater.setMonth(oneMonthLater.getMonth() + 1);

  // Shared join stages reused by both pipeline shapes
  const joinStages: PipelineStage[] = [
    {
      $lookup: {
        from: 'subscribers',
        localField: 'subscriber',
        foreignField: '_id',
        as: 'subscriberArr',
      },
    },
    { $unwind: '$subscriberArr' },
    {
      $lookup: {
        from: 'products',
        localField: 'product',
        foreignField: '_id',
        as: 'productArr',
      },
    },
    { $unwind: { path: '$productArr', preserveNullAndEmptyArrays: true } },
  ];

  const searchStage = (rx: string): PipelineStage => ({
    $match: {
      $or: [
        { 'subscriberArr.name':  { $regex: rx, $options: 'i' } },
        { 'subscriberArr.email': { $regex: rx, $options: 'i' } },
        { 'subscriberArr.phone': { $regex: rx, $options: 'i' } },
      ],
    },
  });

  const groupStage: PipelineStage = {
    $group: {
      _id: '$subscriberArr._id',
      subscriber: {
        $first: {
          _id:      '$subscriberArr._id',
          name:     '$subscriberArr.name',
          email:    '$subscriberArr.email',
          phone:    '$subscriberArr.phone',
          isActive: '$subscriberArr.isActive',
        },
      },
      products: {
        $push: {
          _id:        '$_id',
          name:       '$productArr.name',
          expiryDate: '$expiryDate',
          startDate:  '$startDate',
          isActive:   '$isActive',
        },
      },
      minExpiryDate: { $min: '$expiryDate' },
      maxExpiryDate: { $max: '$expiryDate' },
    },
  };

  let pipeline: PipelineStage[];

  if (filter === 'all-expired') {
    // Subscribers where every single product they have is expired (maxExpiryDate <= now)
    pipeline = [
      ...joinStages,
      ...(search ? [searchStage(escapeRegex(search))] : []),
      groupStage,
      { $match: { maxExpiryDate: { $lte: now } } },
      { $sort: { maxExpiryDate: -1 } },
    ];
  } else {
    let dateMatch: Record<string, unknown>;
    if (filter === 'soon')         dateMatch = { expiryDate: { $gt: now, $lte: oneMonthLater } };
    else if (filter === 'expired') dateMatch = { expiryDate: { $lte: now } };
    else                           dateMatch = { expiryDate: { $lte: oneMonthLater } };

    pipeline = [
      { $match: dateMatch },
      ...joinStages,
      ...(search ? [searchStage(escapeRegex(search))] : []),
      groupStage,
      { $sort: { minExpiryDate: filter === 'expired' ? -1 : 1 } },
    ];
  }

  const countResult = await UserProduct.aggregate([...pipeline, { $count: 'total' }]);
  const total = countResult[0]?.total ?? 0;

  pipeline.push({ $skip: (page - 1) * limit }, { $limit: limit });
  const data = await UserProduct.aggregate(pipeline);

  return paginatedResponse(data, { total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}
