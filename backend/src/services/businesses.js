import { prisma } from '../config/database.js';
import { ApiError } from '../utils/api-error.js';

export const createBusiness = data => prisma.business.create({ data });
export const listBusinesses = () => prisma.business.findMany({ orderBy: { createdAt: 'desc' } });
export async function getBusiness(id) {
  const business = await prisma.business.findUnique({ where: { id } });
  if (!business) throw new ApiError(404, 'Business not found.');
  return business;
}
