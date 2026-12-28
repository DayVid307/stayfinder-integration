// Bundles each page's TypeScript into dist/assets and copies the HTML and CSS.
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/chat/chat.ts", "src/sites/vendor.ts", "src/admin/admin.ts"],
  bundle: true,
  format: "esm",
  target: "es2022",
  sourcemap: true,
  outdir: "dist/assets",
  entryNames: "[name]", // the pages load /assets/chat.js, not /assets/chat/chat.js
});
await cp("public", "dist", { recursive: true });
