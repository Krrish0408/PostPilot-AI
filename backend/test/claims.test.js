import { beforeEach, expect, it, vi } from 'vitest';
import { requestJson } from '../src/providers/chat.js';
import { ruleFindings, validateClaims } from '../src/services/claims.js';
import { ApiError } from '../src/utils/api-error.js';

vi.mock('../src/providers/chat.js', () => ({ requestJson: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

const facts = ['Cold coffee costs ₹99. Open daily from 10 AM to 9 PM.'];
const draft = caption => ({ caption, hashtags: [], cta: 'Come visit!' });

it('recognizes the exact product tag from the stored console fact without validating a quantity or promotion', async () => {
  const business = { verifiedFacts: ['PlayStation 5 consoles available'] };
  const content = { ...draft('Game night.'), hashtags: ['#PS5'] };
  expect(ruleFindings(content, business.verifiedFacts)).toEqual([]);
  requestJson.mockRejectedValue(new ApiError(503, 'Review unavailable.'));
  expect((await validateClaims(business, content)).validationStatus).toBe('PENDING');
  for (const tag of ['#PS50', '#FreePS5', '#PS5Discount', '#5Consoles']) {
    expect(ruleFindings({ ...content, hashtags: [tag] }, business.verifiedFacts)).toHaveLength(1);
  }
  expect(ruleFindings(draft('We have 5 consoles.'), business.verifiedFacts)).toHaveLength(1);
  for (const facts of [[], ['No PlayStation 5 consoles available'], ['PlayStation 5 available only on request']]) {
    expect(ruleFindings(content, facts)).toHaveLength(1);
  }
});

it.each([
  'Enjoy our cold coffee for just ₹99!',
  'Our cold coffee is priced at INR 99.00.',
  "We're open between 10:00 am and 9:00 pm every day.",
  'We are open every day from 10:00 to 21:00.',
  "Get a cold coffee for ₹99, and we're open daily from 10am to 9pm.",
  'We are open daily between 10 AM and 9 PM and cold coffee is ₹99.',
  'We are open every day between 10:00 and 21:00; our cold coffee is ₹99.',
])('recognizes supported claims: %s', caption => {
  expect(ruleFindings(draft(caption), facts)).toEqual([]);
});

it.each([
  'Cold coffee costs ₹99.50.',
  'Cold coffee costs $99.',
  'Hot coffee costs ₹99.',
  'Cold coffee costs ₹99 for two.',
  'Cold coffee costs ₹99 and includes free delivery.',
  'Cold coffee costs ₹99, now 20% off.',
  'Cold coffee costs ₹99 and is guaranteed to cure fatigue.',
  'Cold coffee costs ₹99 and is ranked first in India.',
  'Cold coffee costs ₹99 and is certified organic.',
  'Open daily from 10 PM to 9 AM.',
  'Open daily from 10 AM to 9 PM except Sundays.',
  "We're open at 10 AM and 9 PM every day.",
])('keeps unsupported or misleading claims HIGH: %s', caption => {
  expect(ruleFindings(draft(caption), facts)).toMatchObject([{ claim: caption, severity: 'HIGH' }]);
});

it('does not strip conditions from the evidence or infer daily hours from unspecified days', () => {
  const restricted = ['Cold coffee costs ₹99 on Mondays.', 'Open from 10 AM to 9 PM.'];
  expect(ruleFindings(draft('Cold coffee is ₹99. Open daily from 10 AM to 9 PM.'), restricted)).toHaveLength(2);
});

it('does not promote a clause in conditional evidence into an unconditional price', () => {
  const conditional = ['When the festival is on, cold coffee costs ₹99.'];
  expect(ruleFindings(draft('Enjoy cold coffee for ₹99.'), conditional)).toHaveLength(1);
});

it('keeps checking hashtags and calls to action independently', () => {
  const content = { caption: 'Cold coffee is ₹99.', hashtags: ['#BestCoffee'], cta: 'Claim a 50% discount.' };
  expect(ruleFindings(content, facts).map(f => f.claim)).toEqual(['#BestCoffee', content.cta]);
});

it('preserves independent semantic findings even when the rule matches', async () => {
  const content = draft('Enjoy our cold coffee for ₹99.');
  content.cta = 'As recommended by your doctor.';
  const finding = { claim: content.cta, severity: 'HIGH', reason: 'Unverified endorsement', suggestedCorrection: 'Remove endorsement.' };
  requestJson.mockResolvedValue({ findings: [finding] });
  const result = await validateClaims({ verifiedFacts: facts }, content);
  expect(result).toEqual({ validationStatus: 'FAILED', validationFindings: [finding] });
});

it.each([['Cold coffee is ₹99.', 'PENDING'], ['Cold coffee is ₹199.', 'FAILED']])(
  'never passes %s when semantic review is unavailable', async (caption, expected) => {
    requestJson.mockRejectedValue(new ApiError(503, 'AI provider unavailable.'));
    const result = await validateClaims({ verifiedFacts: facts }, draft(caption));
    expect(result.validationStatus).toBe(expected);
    expect(result.validationFindings.at(-1).claim).toBe('Semantic review incomplete');
  },
);
