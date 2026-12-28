// Bundles each page's TypeScript and CSS into dist/assets and copies the HTML.
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/browser/main.tsx", "src/admin/admin.ts"],
  bundle: true,
  minify: true, // also picks React's production build
  format: "esm",
  target: "es2022",
  sourcemap: true,
  outdir: "dist/assets",
  entryNames: "[name]", // the pages load /assets/main.js, not /assets/browser/main.js
});
await cp("public", "dist", { recursive: true });
