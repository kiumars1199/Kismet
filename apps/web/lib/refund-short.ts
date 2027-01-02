// The refund policy in one or two short sentences, for the Pricing page's questions (Jan 2: Pricing never said a refund exists, though
// the policy grants one; a buyer weighing the first payment had to find /refunds in the footer). The full wording, and the only text
// that counts, is app/refunds/page.tsx; test/pricing-faq-refund.test.ts holds the two together. null: an owner-written policy, which
// only the policy page can state.
const SHORT: Record<string, string> = {
  none: "No. Payments are not refunded. Cancelling stops the next one, and you keep your plan until the period you paid for ends.",
  first_charge_7_days: "Yes, for your first payment: ask within 7 days of it and we refund it in full. Renewals are not refunded.",
  prorated: "Yes. If you cancel mid-period, we refund the unused part of it, worked out by the day.",
};
export const refundShort = (policy: string): string | null => SHORT[policy] ?? null;
