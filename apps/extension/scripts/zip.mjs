// pnpm ext:zip → builds a store copy (no dev `key`) into dist-store/ and zips it to kismet-extension-<version>.zip.
// Set KISMET_ORIGIN to the production web origin first, e.g. KISMET_ORIGIN=https://kismetodds.example pnpm ext:zip
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const env = { ...process.env, STORE: "1", OUT_DIR: "dist-store" };
const origin = env.KISMET_ORIGIN || "http://localhost:3000";
// audit, Dec 12: a store zip pointed at localhost would let whatever runs on that port message the extension (and send orders)
if (!/^https:\/\/[^/]+$/.test(origin) || /localhost|127\.0\.0\.1/.test(origin)) {
  console.error(`[ext:zip] KISMET_ORIGIN is ${origin}: a store build needs the https production origin. Load dist/ unpacked for local testing.`);
  process.exit(1);
}
const run = (args) => execFileSync("pnpm", args, { stdio: "inherit", env });
run(["exec", "vite", "build"]);
run(["exec", "vite", "build", "-c", "vite.content.config.ts"]);
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const out = `kismet-extension-${version}.zip`;
rmSync(out, { force: true });
execFileSync("zip", ["-qr", `../${out}`, "."], { cwd: "dist-store", stdio: "inherit" });
console.log(`[ext:zip] wrote apps/extension/${out}`);
