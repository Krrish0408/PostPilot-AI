import './env.js';
import { PrismaClient } from '@prisma/client';

// The native PostgreSQL connector is included with Prisma 6.
export const prisma = new PrismaClient();
