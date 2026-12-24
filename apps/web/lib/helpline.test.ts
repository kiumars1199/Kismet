import { describe, expect, it } from "vitest";
import { HELPLINE, helplineLinks } from "./helpline";

describe("help line config (F8)", () => {
  it("has a source URL and a checked date", () => {
    expect(HELPLINE.source_url).toMatch(/^https:\/\/www\.ncpgambling\.org\//);
    expect(HELPLINE.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(HELPLINE.checked))).toBe(false);
  });
  it("builds call, text and chat links from the config", () => {
    expect(helplineLinks()).toEqual({ call: "tel:+18004262537", text: "sms:+18004262537", chat: "https://www.ncpgambling.org/chat/" });
    expect(HELPLINE.number_display).toBe("1-800-GAMBLER");   // one helpline everywhere (ui-v2 README)
  });
});

it("its date is shown the way people write one, on every page's footer (Dec 24: \"checked 2026-11-22\")", async () => {
  const { dayText } = await import("@/lib/intl");
  expect(dayText("2026-11-22")).toBe("Nov 22, 2026");
  expect(dayText(HELPLINE.checked)).not.toMatch(/\d{4}-\d{2}|Invalid/);
});
