// Where a sign-in ends (lib/auth/finish.ts). A new account goes through setup (/onboarding) first, with one exception: someone who tapped
// "Start trial" on /pricing while signed out. They asked for the checkout (/pricing?start=<plan>_<period> opens it by itself, Plans.tsx), and
// three setup steps stood between that tap and Stripe (Dec 23, new-visitor walk at 440 px). Setup is not lost: Today shows "Choose your
// topics" until they do it or dismiss it (OnboardingNudge), and Settings has every answer.
const TRIAL_START = /^\/pricing\?start=(?:pro|premium)_(?:monthly|yearly)$/;

/** `next`: the safe same-origin path sign-in carried. `onboarded`: profile.onboarded_at is set. */
export function afterSignIn(next: string, onboarded: boolean): string {
  if (onboarded || TRIAL_START.test(next)) return next;
  return `/onboarding?next=${encodeURIComponent(next)}`;
}
