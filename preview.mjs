import fs from "node:fs";
import { build } from "esbuild";
import postcss from "postcss";
import tw from "@tailwindcss/postcss";
const out = process.argv[2] || "demo-dist";
fs.mkdirSync(out, { recursive: true });
fs.cpSync("public", out, { recursive: true });
await build({
  entryPoints: ["preview.tsx"],
  bundle: true,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: out + "/app.js",
});
const css = await postcss([tw()]).process(
  fs.readFileSync("app/globals.css", "utf8"),
  { from: "app/globals.css" },
);
fs.writeFileSync(out + "/style.css", css.css);
fs.writeFileSync(
  out + "/index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>HerCareer AI · Practice workspace</title><link rel="stylesheet" href="./style.css"><body><div id="root"></div><script src="./app.js"></script></body></html>',
);
