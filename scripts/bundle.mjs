#!/usr/bin/env node
/**
 * Bundles a publishable package (run from its directory, e.g. `npm run bundle -w parspack-cli`):
 * src/index.ts + the private @parspack/core (and its generated operation
 * catalog) -> dist/index.js. Only the package's own `dependencies` stay
 * external, so the published tarball never needs @parspack/core.
 */
import { chmodSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";

const cwd = process.cwd();
const pkg = JSON.parse(readFileSync(resolve(cwd, "package.json"), "utf8"));
const deps = Object.keys(pkg.dependencies ?? {});
const outfile = resolve(cwd, "dist/index.js");

rmSync(resolve(cwd, "dist"), { recursive: true, force: true });
const result = await build({
  entryPoints: [resolve(cwd, "src/index.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  // Dependencies are installed by npm next to the package; everything else (core) is inlined.
  external: deps.flatMap((d) => [d, `${d}/*`]),
  legalComments: "none",
  metafile: true,
  logLevel: "warning",
  banner: {
    // Some bundled CommonJS helpers expect `require`; ESM output has none.
    js: "import { createRequire as __parspackCreateRequire } from 'node:module'; const require = __parspackCreateRequire(import.meta.url);",
  },
});
chmodSync(outfile, 0o755);

const inputs = Object.keys(result.metafile.inputs);
if (inputs.some((i) => i.includes("node_modules/@parspack/") || i.includes("node_modules\\@parspack\\"))) {
  // Workspace symlinks resolve to packages/core; a path through node_modules would mean core was treated as installed.
  console.warn("warning: @parspack/core was resolved through node_modules");
}
const bytes = result.metafile.outputs[Object.keys(result.metafile.outputs)[0]].bytes;
console.log(`${pkg.name}: bundled ${inputs.length} modules -> dist/index.js (${Math.round(bytes / 1024)} kB); external: ${deps.join(", ") || "none"}`);
