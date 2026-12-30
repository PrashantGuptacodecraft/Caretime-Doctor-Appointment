const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "public");
fs.mkdirSync(outDir, { recursive: true });

const assets = [
  "booking.js",
  "tests.js",
  "node_modules/react/umd/react.production.min.js",
  "node_modules/react-dom/umd/react-dom.production.min.js",
  "node_modules/htm/dist/htm.umd.js",
  "node_modules/bootstrap/dist/css/bootstrap.min.css",
];

for (const rel of assets) {
  const src = path.join(root, rel);
  const dest = path.join(outDir, path.basename(rel));
  fs.copyFileSync(src, dest);
}

console.log(`Copied ${assets.length} static assets to public/`);
