// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Headline, Lines } from "@/components/tools/parts";

afterEach(cleanup);

test("a result's number stays in one piece; a formula and an absurd amount may wrap", () => {
  const long = ["(win chance − price) ÷ (1 − price)", "$1,234,567,890,123.45"];
  const short = ["−213", "69.5%", "$1,438,368.77"];
  render(<Lines rows={[...short, ...long].map((v, i) => [`row ${i}`, v])} />);
  for (const v of short) expect(screen.getByText(v).className).toContain("whitespace-nowrap");
  for (const v of long) expect(screen.getByText(v).className).toContain("wrap-anywhere");
});

test("a long payout is written smaller on the narrowest phones", () => {
  render(<><Headline label="a" value="$14.38" /><Headline label="b" value="$359,592.19" /></>);
  expect(screen.getByText("$14.38").className).not.toContain("max-[359px]");
  expect(screen.getByText("$359,592.19").className).toContain("max-[359px]:text-[30px]");
});
