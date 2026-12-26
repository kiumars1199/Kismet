import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { qrSvgPath } from "./qr";

// Rebuild the module grid from the path and compare it with the library's own matrix: every dark module drawn,
// nothing else, and a 4-module white border.
function grid(d: string, size: number): boolean[][] {
  const g = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
    const [x, y, w, back] = [1, 2, 3, 4].map((i) => Number(m[i]));
    expect(back).toBe(w);
    for (let c = x; c < x + w; c++) { expect(g[y][c]).toBe(false); g[y][c] = true; }
  }
  return g;
}

describe("qrSvgPath", () => {
  const url = "https://kismetodds.com/j/purdue-dorms";
  it("draws exactly the QR matrix with a 4-module quiet zone", () => {
    const { d, size } = qrSvgPath(url);
    const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
    expect(size).toBe(modules.size + 8);
    expect(d).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
    const g = grid(d, size);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const inside = r >= 4 && c >= 4 && r < size - 4 && c < size - 4;
      expect(g[r][c]).toBe(inside ? !!modules.get(r - 4, c - 4) : false);
    }
  });
  it("is deterministic and changes with the link", () => {
    expect(qrSvgPath(url).d).toBe(qrSvgPath(url).d);
    expect(qrSvgPath("https://kismetodds.com/j/marc").d).not.toBe(qrSvgPath(url).d);
  });
});
