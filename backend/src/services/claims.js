import { requestJson } from '../providers/chat.js';
import { reviewSchema } from '../validators/content.js';
import { ApiError } from '../utils/api-error.js';

const risky = /\d|[%$€£₹]|\b(?:first|best|only|top|cheapest|lowest|number one|half.price|free|discount\w*|sale|cashback|award\w*|certif\w*|guarantee\w*|rank\w*|accredit\w*|open daily|open every day|always open|around the clock|one|two|three|hundred|thousand|million)\b/i;
const normalize = value => value.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');

function splitStatements(text) {
  return text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
}

// These patterns consume an entire claim. Never discard an unmatched condition
// (e.g. "from ₹99", "on weekdays", or "per litre") to make the values match.
const price = /^(?:(?:get|enjoy|try|grab|we sell|we offer|you can get) )?(?:(?:our|a|an|the) )?(.+?) (?:costs?|is priced at|is available (?:for|at)|is|for|at) (?:just |only )?(₹|inr|rs|[$€£])\s*(\d+(?:\.\d{1,2})?)$/u;
const clock = '([01]?\\d|2[0-3])(?::([0-5]\\d))?\\s*(am|pm)?';
const hours = new RegExp("^(?:(?:we are|we[’']re) )?open (daily |every day )?(?:(from|between) )?" +
  clock + '\\s*(to|and|[-–—])\\s*' + clock + '( daily| every day)?$');

function clockMinutes(hour, minutes, period) {
  if (!period) return minutes === undefined ? undefined : Number(hour) * 60 + Number(minutes);
  if (Number(hour) < 1 || Number(hour) > 12) return;
  return ((Number(hour) % 12) + (period === 'pm' ? 12 : 0)) * 60 + Number(minutes || 0);
}

function structuredKey(claim) {
  const amount = price.exec(claim);
  if (amount) {
    const [, product, currency, value] = amount;
    const unit = currency === 'inr' ? '₹' : currency;
    return ['price', product, unit, value.replace(/(\.\d)0$/, '$1').replace(/\.0$/, '')].join('|');
  }
  const schedule = hours.exec(claim);
  if (schedule) {
    const [, before, from, start, startMinutes, startPeriod, separator, end, endMinutes, endPeriod, after] = schedule;
    if ((from === 'between') !== (separator === 'and')) return;
    const frequency = before || after ? 'daily' : 'unspecified';
    const opens = clockMinutes(start, startMinutes, startPeriod);
    const closes = clockMinutes(end, endMinutes, endPeriod);
    if (opens !== undefined && closes !== undefined) return ['hours', frequency, opens, closes].join('|');
  }
}

function clauses(claim) {
  // Keep the "and" inside a time range, and commas inside numbers.
  return claim.split(/,\s+(?:and\s+)?|;\s*|\s+and\s+(?!\d{1,2}(?::\d\d|\s*(?:am|pm))\b)/);
}

export function ruleFindings(content, facts) {
  const factEntries = Array.isArray(facts) ? facts.filter(f => typeof f === 'string') : [];
  const exact = new Set(factEntries.flatMap(splitStatements).map(normalize));
  // Only whole stored assertions are evidence. Splitting a conditional fact
  // at "and" or a comma could promote part of it to an unconditional promise.
  const structured = new Set([...exact].map(structuredKey).filter(Boolean));
  // A bare product tag names a model; its digit is not a quantity. Only use
  // affirmative, whole product facts, never a substring of a denial or offer.
  if ([...exact].some(fact => /^(?:playstation 5(?: consoles?)?(?: (?:are |is )?(?:available|in stock))?|we (?:have|offer|stock) playstation 5(?: consoles?)?)$/.test(fact))) {
    exact.add('#ps5');
  }
  const supported = claim => exact.has(claim) || structured.has(structuredKey(claim));
  const statements = [content.caption, ...content.hashtags, content.cta || ''].flatMap(splitStatements);
  return [...new Set(statements)].filter(statement => {
    if (!risky.test(statement.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[#_]/g, ' '))) return false;
    const claim = normalize(statement);
    return !supported(claim) && !clauses(claim).every(supported);
  }).map(claim => ({ claim, reason: 'High-risk claim or qualifier is not supported by the verified facts.',
    severity: 'HIGH', suggestedCorrection: 'Check the subject, value and conditions against the verified facts.' }));
}

export async function validateClaims(business, content) {
  const findings = ruleFindings(content, business.verifiedFacts);
  try {
    const review = await requestJson(
      'Review caption, every hashtag and CTA against the supplied profile. Only verifiedFacts substantiate prices, statistics, discounts, rankings, testimonials, guarantees, awards and certifications. Check meaning, subject, quantity and qualifiers. Flag unsupported factual assertions, not opinions. Return {"findings":[{"claim":"...","reason":"...","severity":"HIGH|MEDIUM|LOW","suggestedCorrection":"..."}]}; return an empty array only after checking every field.',
      { business, content }, reviewSchema);
    findings.push(...review.findings);
    return { validationStatus: findings.length ? 'FAILED' : 'PASSED', validationFindings: findings };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    findings.push({ claim: 'Semantic review incomplete', reason: error.message, severity: 'MEDIUM',
      suggestedCorrection: 'Resolve the provider issue and validate this revision again.' });
    return { validationStatus: findings.length > 1 ? 'FAILED' : 'PENDING', validationFindings: findings };
  }
}
