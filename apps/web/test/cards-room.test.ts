import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { roomFor } from "@/components/screener/MarketsScreener";

it("the room of the cards not drawn yet: cards by the phone's width, headings, more buttons and the gaps between", () => {
  expect(roomFor([{ kind: "row" }])).toBe("calc(1 * var(--card-room) + 0px)");
  expect(roomFor([{ kind: "group" }, { kind: "row" }, { kind: "row" }, { kind: "more" }])).toBe("calc(2 * var(--card-room) + 106px)");
  expect(readFileSync("app/globals.css", "utf8").match(/--card-room: \d+px/g)).toHaveLength(3);
});
