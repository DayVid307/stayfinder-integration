// Bundles each page's TypeScript into dist/assets and copies the HTML and CSS.
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/chat.ts", "src/vendor.ts", "src/admin.ts"],
  bundle: true,
  format: "esm",
  target: "es2022",
  sourcemap: true,
  outdir: "dist/assets",
});
await cp("public", "dist", { recursive: true });
