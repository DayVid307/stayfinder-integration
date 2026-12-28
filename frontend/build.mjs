// Bundles each page's TypeScript and CSS into dist/assets and copies the HTML.
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: { main: "src/browser/main.tsx", admin: "src/admin/main.tsx" }, // the names of the built files
  bundle: true,
  minify: true, // also picks React's production build
  format: "esm",
  target: "es2022",
  sourcemap: true,
  outdir: "dist/assets",
});
await cp("public", "dist", { recursive: true });
