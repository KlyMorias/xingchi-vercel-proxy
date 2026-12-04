const fs = require("node:fs");
const path = require("node:path");

// Vercel bundles server functions separately. Only copy browser assets into its static root.
function buildPublic(root, output) {
  fs.mkdirSync(output, { recursive: true });
  for (const page of ["key.html", "login.html", "status.html"]) {
    fs.copyFileSync(path.join(root, page), path.join(output, page));
  }
  const folders = { assets: /\.(?:css|js|svg|webp|woff2|txt)$/, generated: /\.(?:webp|png|jpe?g|gif)$/ };
  for (const [folder, allowed] of Object.entries(folders)) {
    fs.mkdirSync(path.join(output, folder), { recursive: true });
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      if (entry.isFile() && allowed.test(entry.name)) {
        fs.copyFileSync(path.join(root, folder, entry.name), path.join(output, folder, entry.name));
      }
    }
  }
}

if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  // Use a fresh static tree on every build, including a rebuild in an existing checkout.
  const output = path.join(root, "dist");
  fs.rmSync(output, { recursive: true, force: true });
  buildPublic(root, output);
}

module.exports = { buildPublic };
