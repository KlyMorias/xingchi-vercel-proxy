const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPublic } = require("../scripts/build-public.cjs");

test("Vercel publishes the console and browser assets from a dedicated static root", (t) => {
  const root = path.resolve(__dirname, "..");
  const config = require("../vercel.json");
  assert.equal(config.outputDirectory, "dist");
  assert.equal(config.buildCommand, "node scripts/build-public.cjs");
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "klyapi-public-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  buildPublic(root, output);
  assert.deepEqual(fs.readdirSync(output).sort(), ["assets", "generated", "key.html", "login.html", "status.html"]);
  for (const page of ["key.html", "login.html", "status.html"]) {
    const html = fs.readFileSync(path.join(output, page), "utf8");
    for (const [, asset] of html.matchAll(/(?:src|href)=["']\/?(assets\/[^"'?#]+)/g)) {
      assert.ok(fs.existsSync(path.join(output, asset)), asset);
    }
  }
  for (const name of fs.readdirSync(path.join(output, "assets"))) {
    if (/\.(?:js|css|txt|svg)$/.test(name)) {
      assert.doesNotMatch(fs.readFileSync(path.join(output, "assets", name), "utf8"), /xingchi|omniai|kly_[A-Za-z0-9_-]{43}/i, name);
    }
  }
});
