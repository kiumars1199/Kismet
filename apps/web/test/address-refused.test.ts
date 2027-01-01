// Which refusals from the account service mean "this address can't get mail" (Jan 1).
import { expect, it } from "vitest";
import { addressRefused } from "@/lib/auth/refused";

it("the service's own code, or its words for it", () => {
  expect(addressRefused({ code: "email_address_invalid", message: "x" })).toBe(true);
  expect(addressRefused({ message: 'Email address "a@b.c" is invalid' })).toBe(true);
});
it("nothing else: no error, a rate limit, a weak password, an outage, an account that exists", () => {
  for (const e of [null, undefined, { code: "over_email_send_rate_limit", message: "email rate limit exceeded" }, { code: "weak_password", message: "Password should be at least 8 characters" },
    { message: "fetch failed" }, { code: "user_already_exists", message: "User already registered" }, { code: "validation_failed", message: "Unable to validate email address: invalid format" }])
    expect(addressRefused(e), JSON.stringify(e)).toBe(false);
});
