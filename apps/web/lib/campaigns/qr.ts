import "server-only";
// T-adm1: the QR code for a campaign link, drawn on the server as one SVG path (no third-party QR service, no client
// JS, no flash of an empty box). `qrcode` is pinned in package.json (1.5.4); the same library draws the invite QR.
// 4-module quiet zone; error correction "M" (a phone camera reads it off a screen or a printed flyer).
import QRCode from "qrcode";

export function qrSvgPath(text: string): { d: string; size: number } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {   // one rectangle per horizontal run of dark modules: a much shorter path than one square each
      if (!modules.get(r, c)) { c++; continue; }
      const start = c;
      while (c < n && modules.get(r, c)) c++;
      d += `M${start + 4} ${r + 4}h${c - start}v1h-${c - start}z`;
    }
  }
  return { d, size: n + 8 };
}
