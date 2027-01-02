// Where a sign-in ends (lib/auth/finish.ts). A new account goes through setup (/onboarding) first, with one exception: someone who tapped
// "Start trial" on /pricing while signed out. They asked for the checkout (/pricing?start=<plan>_<period> opens it by itself, Plans.tsx), and
// three setup steps stood between that tap and Stripe (Dec 23, new-visitor walk at 440 px). Setup is not lost: Today shows "Choose your
// topics" until they do it or dismiss it (OnboardingNudge), and Settings has every answer.
const TRIAL_START = /^\/pricing\?start=(?:pro|premium)_(?:monthly|yearly)$/;

/** `next`: the safe same-origin path sign-in carried. `onboarded`: profile.onboarded_at is set. */
export function afterSignIn(next: string, onboarded: boolean): string {
  if (onboarded || TRIAL_START.test(next)) return next;
  // Setup itself as the place to go back to (a signed-out visit to /onboarding is walled to sign-up with it; Jan 1): setup ended by
  // opening setup, stuck on "Opening your list…" and then at step 1 again. After setup it is the list.
  return `/onboarding?next=${encodeURIComponent(toSetup(next) ? "/" : next)}`;
}

/** `next` is setup itself (with or without a query or step). */
export const toSetup = (next: string) => /^\/onboarding(?:[/?#]|$)/.test(next);
