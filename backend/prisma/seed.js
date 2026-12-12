import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV !== 'development' || !process.env.DIRECT_URL) {
  throw new Error('Set NODE_ENV=development and verify DIRECT_URL before seeding.');
}
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
const businessId = '80d84873-e43e-4776-8a62-8210ad929da0';
const postId = 'f83a0e18-4904-4a0f-ad22-631ce2d4038e';
const content = {
  topic: 'Meet the studio', caption: 'Welcome to our fictional design studio.',
  hashtags: ['Design'], cta: 'Follow our studio',
};
try {
  await db.$transaction(async tx => {
    await tx.business.upsert({
      where: { id: businessId }, update: {},
      create: {
        id: businessId, name: 'Paper Kite Studio', industry: 'Design',
        description: 'Fictional design studio', targetAudience: 'Local makers',
        preferredTone: 'Friendly', verifiedFacts: ['Creates paper designs'],
      },
    });
    await tx.post.upsert({
      where: { id: postId }, update: {},
      create: { id: postId, businessId, ...content,
        history: { create: { revision: 1, action: 'CREATED', snapshot: content } } },
    });
  });
} catch {
  console.error('Seed failed. Check development database configuration and migration status.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
