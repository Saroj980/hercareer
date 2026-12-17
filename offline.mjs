import fs from "node:fs";
import { build } from "esbuild";
import postcss from "postcss";
import tw from "@tailwindcss/postcss";
const result = await build({
  entryPoints: ["offline.tsx"],
  bundle: true,
  minify: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const css = await postcss([tw()]).process(
  fs.readFileSync("app/globals.css", "utf8"),
  { from: "app/globals.css" },
);
const style = css.css
  .replaceAll(
    "/valley.svg",
    "data:image/svg+xml;base64," +
      fs.readFileSync("public/valley.svg", "base64"),
  )
  .replaceAll(
    "/dmsans.woff2",
    "data:font/woff2;base64," +
      fs.readFileSync("public/dmsans.woff2", "base64"),
  );
const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const head =
  "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'\"><title>HerCareer AI · Local workspace</title>";
fs.writeFileSync(
  process.argv[2] || "HerCareer_Local.html",
  '<!doctype html><html lang="en"><head>' +
    head +
    "<style>" +
    style +
    '</style></head><body><div id="root"></div><script>' +
    script +
    "</script><!--" +
    fs.readFileSync("public/OFL.txt", "utf8").replaceAll("--", "—") +
    "--></body></html>",
);
