const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createHandler } = require("../api/proxy");

async function requestAfterHeartbeat(t, path, upstream) {
  const previousKey = process.env.XINGCHI_SOL_API_KEY;
  process.env.XINGCHI_SOL_API_KEY = "test-provider-secret";
  t.after(() => {
    if (previousKey === undefined) delete process.env.XINGCHI_SOL_API_KEY;
    else process.env.XINGCHI_SOL_API_KEY = previousKey;
  });
  let finishFetch;
  t.mock.method(globalThis, "fetch", () => new Promise(resolve => { finishFetch = resolve; }));
  const accounting = [];
  const handler = createHandler({
    isConfigured: () => true,
    reserve: async () => ({ ok: true, reservation: { id: "stream-error-ticket" } }),
    release: async () => accounting.push("release"),
    markUnknown: async () => accounting.push("unknown"),
    settle: async () => accounting.push("settle"),
  }, { keepaliveIntervalMs: 1 });
  let heartbeat;
  const firstWrite = new Promise(resolve => { heartbeat = resolve; });
  const res = Object.assign(new EventEmitter(), {
    headers: {}, body: "",
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    getHeader(key) { return this.headers[key.toLowerCase()]; },
    write(chunk) { this.headersSent = true; this.body += String(chunk); heartbeat(); return true; },
    end(chunk) { if (chunk) this.body += String(chunk); this.writableEnded = true; },
  });
  const payload = { model: "gpt-6.1-sol", stream: true,
    ...(path === "v1/responses" ? { input: "test" } : { messages: [{ role: "user", content: "test" }], max_tokens: 64 }) };
  const req = { method: "POST", query: { path }, headers: {
    authorization: `Bearer kly_${"T".repeat(43)}`, "content-type": "application/json",
  }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(payload)); } };
  // Keep Node alive while the unref'ed production keepalive timer is pending.
  const guard = setTimeout(() => heartbeat(), 2000);
  const running = handler(req, res);
  try {
    await firstWrite;
    assert.match(res.body, /: keep-alive/);
    finishFetch(upstream);
    await running;
  } finally { clearTimeout(guard); }
  assert.equal(res.statusCode, 200);
  assert.equal(res.writableEnded, true);
  assert.doesNotMatch(res.body, /response\.completed/);
  const frames = res.body.split(/\r?\n\r?\n/).flatMap(block => {
    const data = block.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
    return data ? [{ event: block.match(/^event: (.+)$/m)?.[1], data: JSON.parse(data) }] : [];
  });
  return { frames, accounting };
}

test("delayed provider 429 becomes a typed Responses failure after HTTP 200 keepalive", async t => {
  const { frames, accounting } = await requestAfterHeartbeat(t, "v1/responses", new Response(
    JSON.stringify({ error: { message: "private provider detail" } }), { status: 429 }
  ));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].event, "response.failed");
  assert.equal(frames[0].data.type, "response.failed");
  assert.equal(frames[0].data.response.status, "failed");
  assert.equal(frames[0].data.response.error.code, "rate_limit_exceeded");
  assert.doesNotMatch(JSON.stringify(frames), /private provider detail/);
  assert.deepEqual(accounting, ["release"]);
});

test("a truncated Responses stream ends with a typed failure instead of a silent close", async t => {
  const { frames, accounting } = await requestAfterHeartbeat(t, "v1/responses", new Response(
    'data: {"type":"response.created","response":{"id":"resp_partial"}}\n\n',
    { headers: { "content-type": "text/event-stream" } }
  ));
  assert.equal(frames.at(-1).event, "response.failed");
  assert.equal(frames.at(-1).data.response.error.code, "upstream_generation_failed");
  assert.deepEqual(accounting, ["unknown"]);
});

test("late HTTP errors preserve Chat Completions and Messages stream error formats", async t => {
  for (const path of ["v1/chat/completions", "v1/messages"]) {
    await t.test(path, async sub => {
      const { frames, accounting } = await requestAfterHeartbeat(sub, path, new Response("denied", { status: 429 }));
      assert.equal(frames.length, 1);
      assert.equal(frames[0].event, path === "v1/messages" ? "error" : undefined);
      assert.equal(frames[0].data.error.code, "upstream_http_error");
      assert.equal(frames[0].data.error.upstream_status, 429);
      if (path === "v1/messages") assert.equal(frames[0].data.type, "error");
      assert.deepEqual(accounting, ["release"]);
    });
  }
});
