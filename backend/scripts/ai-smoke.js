import 'dotenv/config';
import { requestJson } from '../src/providers/chat.js';
import { contentSchema } from '../src/validators/content.js';
import { validateClaims } from '../src/services/claims.js';

try {
  const business = { name: 'Paper Kite', verifiedFacts: ['We make paper kites.'] };
  const content = await requestJson('Write a short post. Return JSON with caption, hashtags (array of #tags) and cta. Use only supplied facts.', business, contentSchema);
  const review = await validateClaims(business, content);
  console.log('Generation schema valid. Review:', review.validationStatus);
  if (review.validationStatus !== 'PASSED') process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
