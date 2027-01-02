// @vitest-environment jsdom
// "Continue with Google" is a real form the browser sends, so it works before the page's scripts are ready. The 18+ tick went with it in a
// hidden field the scripts kept up to date: tapped early, the field was still empty, and someone who had ticked the box was told to tick
// it (Dec 25). The box now belongs to that form, so the browser sends the tick itself.
import { renderToString } from "react-dom/server";
import { beforeAll, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));

let LoginForm: ComponentType<{ mode: "signup" | "login"; next: string }>;
beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
  vi.resetModules();
  ({ LoginForm } = await import("@/components/auth/LoginForm") as never);
});

/** The server's HTML only: no scripts have run. */
function serverPage(mode: "signup" | "login") {
  document.body.innerHTML = renderToString(<LoginForm mode={mode} next="/pricing" />);
  const form = document.querySelector<HTMLFormElement>('form[action="/api/auth/google"]')!;
  const box = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  return { form, box };
}

it.each(["signup", "login"] as const)("%s: the tick made before the scripts goes with Google's form", (mode) => {
  const { form, box } = serverPage(mode);
  expect(new FormData(form).get("accept")).toBeNull();          // not ticked: the server answers "tick the box", as before
  box.checked = true;
  const sent = new FormData(form);
  expect(sent.get("accept")).toBe("on");
  expect(sent.getAll("accept")).toHaveLength(1);                 // one answer, never a stale empty one beside it
  expect(sent.get("next")).toBe("/pricing");
});

// Jan 2: until the scripts run, nothing of ours can show a line, and the unticked form was sent: the page came back with "Tick the box…"
// and the email just typed gone. For that time only, the browser does the asking (the box is this form's, and required), so nothing is sent.
it.each(["signup", "login"] as const)("%s, before the scripts: the browser itself stops an unticked Google tap", (mode) => {
  const { form, box } = serverPage(mode);
  expect(form.noValidate).toBe(false);
  expect(box.required).toBe(true);
  expect(form.checkValidity()).toBe(false);
  box.checked = true;
  expect(form.checkValidity()).toBe(true);
});

it.each(["signup", "login"] as const)("%s, with the scripts: the browser's own 'please tick' bubble is off, and the page shows its own line", async (mode) => {
  const { act, cleanup, render } = await import("@testing-library/react");
  document.body.innerHTML = "";
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<LoginForm mode={mode} next="/pricing" />); });
  const form = view.container.querySelector<HTMLFormElement>('form[action="/api/auth/google"]')!;
  expect(form.noValidate).toBe(true);
  // Log in by password never needed the tick: once the page is live its box is not announced as required
  expect(view.container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.required).toBe(mode === "signup");
  cleanup();
});
