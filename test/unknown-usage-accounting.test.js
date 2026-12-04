const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createHandler } = require("../api/proxy");

const model = "gpt-6.1-sol";
const responseId = "resp_unknown";

async function run(t, persist, { disconnect = false } = {}) {
  const previousKey = process.env.XINGCHI_SOL_API_KEY;
  process.env.XINGCHI_SOL_API_KEY = "test-provider-secret";
  t.after(() => {
    if (previousKey === undefined) delete process.env.XINGCHI_SOL_API_KEY;
    else process.env.XINGCHI_SOL_API_KEY = previousKey;
  });

  const response = { object: "response", id: responseId, model, status: "completed",
    output: [{ id: "msg_unknown", type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: "OK", annotations: [] }] }] };
  t.mock.method(globalThis, "fetch", async () => new Response(
    `data: ${JSON.stringify({ type: "response.completed", response })}\n\n`,
    { headers: { "content-type": "text/event-stream" } }
  ));

  const reservation = { id: "unknown-ticket" };
  const events = [];
  const attempts = [];
  const dispatch = createHandler({
    isConfigured: () => true,
    reserve: async () => ({ ok: true, reservation }),
    async markUnknown(ticket, details) {
      attempts.push({ ticket, details: structuredClone(details) });
      events.push("unknown");
      await persist(ticket, details);
      events.push("ack");
    },
    async release() { events.push("release"); },
    async settle() { events.push("settle"); },
  });
  const req = { method: "POST", query: { path: "v1/responses" },
    headers: { authorization: `Bearer kly_${"T".repeat(43)}`, "content-type": "application/json" },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ model, input: "test", stream: true }));
    } };
  const res = Object.assign(new EventEmitter(), {
    headers: {}, body: "",
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    write(chunk) {
      const frame = Buffer.from(chunk).toString();
      if (frame.includes("response.completed")) {
        events.push("terminal");
        if (disconnect) {
          this.destroyed = true;
          this.emit("close");
          throw new Error("Client disconnected during terminal delivery");
        }
      }
      this.headersSent = true;
      this.body += frame;
      return true;
    },
    end(chunk) {
      if (chunk) this.body += Buffer.from(chunk).toString();
      this.writableEnded = true;
    },
  });
  await dispatch(req, res);
  return { attempts, events, res, reservation };
}

test("lost unknown-usage acknowledgement retries the same record before SSE completion", async t => {
  const records = new Map();
  const { attempts, events, res, reservation } = await run(t, (ticket, details) => {
    if (records.has(ticket.id)) return;
    records.set(ticket.id, structuredClone(details));
    throw new Error("Write committed but acknowledgement was lost");
  });
  assert.deepEqual(events, ["unknown", "unknown", "ack", "terminal"]);
  assert.equal(attempts[0].ticket, reservation);
  assert.equal(attempts[1].ticket, reservation);
  assert.deepEqual(attempts[1].details, attempts[0].details);
  assert.equal(records.size, 1);
  const { activity } = records.get(reservation.id);
  assert.equal(activity.status, "success");
  assert.equal(activity.usage_status, "unavailable");
  assert.equal(activity.response_id, responseId);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /response\.completed/);
  assert.equal(res.writableEnded, true);
});

test("unavailable storage suppresses SSE completion and reports an accounting failure", async t => {
  const { attempts, events, res } = await run(t, () => { throw new Error("Store unavailable"); });
  const terminalAttempts = attempts.filter(({ details }) => details.activity.status === "success");
  assert.equal(terminalAttempts.length, 2);
  assert.deepEqual(terminalAttempts[0], terminalAttempts[1]);
  assert.ok(events.every(event => event === "unknown"));
  assert.equal(res.statusCode, 503);
  assert.equal(res.headers["x-klyapi-error-source"], "quota_storage");
  assert.match(res.body, /Token accounting is temporarily unavailable/);
  assert.doesNotMatch(res.body, /response\.completed/);
});

test("disconnect during terminal delivery preserves the persisted unknown-usage outcome", async t => {
  const { attempts, events, res } = await run(t, () => {}, { disconnect: true });
  assert.deepEqual(events, ["unknown", "ack", "terminal"]);
  assert.equal(attempts[0].details.activity.status, "success");
  assert.equal(attempts[0].details.activity.usage_status, "unavailable");
  assert.equal(attempts[0].details.activity.response_id, responseId);
  assert.equal(res.destroyed, true);
  assert.ok(!res.writableEnded);
  assert.doesNotMatch(res.body, /response\.completed/);
});
