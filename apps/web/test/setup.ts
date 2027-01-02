// Runs before every test file. One job: what a test leaves in the tab's sessionStorage does not reach the next test in the same file.
// (The sign-in form brings "Check your email" back from there when it is opened again without a page load, lib/auth/email-wait.ts; in
// a test file every render is "the same page", so one test's sign-up showed up in the next.)
import { afterEach } from "vitest";

afterEach(() => {
  if (typeof window === "undefined") return;
  try { window.sessionStorage.clear(); } catch { /* no storage in this environment */ }
});
