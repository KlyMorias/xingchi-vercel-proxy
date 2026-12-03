const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const keyHtml = fs.readFileSync(path.join(root, "key.html"), "utf8");
const statusHtml = fs.readFileSync(path.join(root, "status.html"), "utf8");

test("service status page is reachable from the console and shipped at /status", () => {
  assert.match(keyHtml, /<a\b[^>]*id="nav-status"[^>]*href="\/status"/);
  assert.ok(config.rewrites.some(route => route.source === "/status" && route.destination === "/status.html"));
  assert.match(statusHtml, /<html lang="en">/);
  assert.match(statusHtml, /assets\/status-page\.js/);
  assert.match(statusHtml, /assets\/status-page\.css/);
});
