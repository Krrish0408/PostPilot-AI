// This simulated effect is a receipt on the uniquely keyed PostgreSQL job,
// not an HTTP request. The caller commits it together with the successful attempt.
function mockReceipt(platform, { approvedSnapshot, idempotencyKey }) {
  if (!approvedSnapshot || !idempotencyKey) throw new Error('Incomplete delivery');
  return { providerReference: 'MOCK-' + platform + '-' + idempotencyKey, publishedAt: new Date() };
}

export const mockProviders = {
  FACEBOOK: delivery => mockReceipt('FACEBOOK', delivery),
  INSTAGRAM: delivery => mockReceipt('INSTAGRAM', delivery),
};
