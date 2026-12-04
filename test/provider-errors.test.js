const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeProviderError, MAX_ERROR_BODY_BYTES } = require("../lib/provider-errors");

function upstream(body, { status = 400, headers = {} } = {}) {
  return new Response(body, { status, statusText: "private-marker", headers: {
    "content-type": "application/json", "x-request-id": "private-marker", ...headers,
  } });
}

function streamed(chunks, failure) {
  let pulls = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      const index = pulls++;
      if (index < chunks.length) controller.enqueue(chunks[index]);
      else if (failure) controller.error(failure);
      else controller.close();
    },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  return { body, get pulls() { return pulls; }, get cancelled() { return cancelled; } };
}

test("exact structured 400 context codes return public guidance", async () => {
  for (const code of ["context_length_exceeded", "session_turn_limit_exceeded"]) {
    const result = await normalizeProviderError(upstream(JSON.stringify({
      error: { code, param: "private-marker", message: "private-marker" },
    }), { headers: { "retry-after": "002" } }));
    assert.equal(result.status, 400);
    assert.equal(result.retryAfter, "2");
    assert.equal(result.error.type, "invalid_request_error");
    assert.equal(result.error.code, "context_length_exceeded");
    assert.equal(result.error.param, "input");
    assert.match(result.error.message, /\/compact/);
    assert.match(result.error.message, /\/new/);
    assert.doesNotMatch(JSON.stringify(result), /private-marker|session_turn_limit_exceeded/);
  }
});

test("vendor JSON is recognized at the inclusive 64 KiB byte boundary", async () => {
  const json = Buffer.from(JSON.stringify({ note: "é", error: { code: "session_turn_limit_exceeded" } }));
  const body = Buffer.concat([json, Buffer.alloc(MAX_ERROR_BODY_BYTES - json.length, 32)]);
  const source = streamed([body.subarray(0, 10), body.subarray(10)]);
  const result = await normalizeProviderError(upstream(source.body, { headers: { "content-type": "Application/Problem+JSON; charset=utf-8" } }));
  assert.equal(result.error.code, "context_length_exceeded");
  assert.equal(source.body.locked, false);
});

test("oversized errors cancel before reading the remainder", async () => {
  const source = streamed([Buffer.alloc(MAX_ERROR_BODY_BYTES), Buffer.from("crossing"), Buffer.from("remainder")]);
  const result = await normalizeProviderError(upstream(source.body));
  assert.equal(result.error.code, "invalid_request");
  assert.equal(source.pulls, 2);
  assert.equal(source.cancelled, true);
  assert.equal(source.body.locked, false);
});

test("unsupported error bodies are discarded without reading", async () => {
  for (const type of ["text/html", "text/event-stream", "application/octet-stream", ""]) {
    const source = streamed([Buffer.from("private-marker")]);
    const result = await normalizeProviderError(upstream(source.body, { status: 503, headers: { "content-type": type } }));
    assert.equal(result.error.code, "upstream_http_error");
    assert.equal(source.pulls, 0);
    assert.equal(source.cancelled, true);
    assert.equal(source.body.locked, false);
    assert.doesNotMatch(JSON.stringify(result), /private-marker/);
  }
});

test("malformed and truncated diagnostic bodies never reach the client", async () => {
  for (const source of [streamed([Buffer.from('{"error":"private-marker"')]), streamed([Buffer.from([0xff, 0x80])]),
    streamed([Buffer.from("private-marker")], Error("private-marker"))]) {
    const result = await normalizeProviderError(upstream(source.body));
    assert.equal(result.error.code, "invalid_request");
    assert.doesNotMatch(JSON.stringify(result), /private-marker/);
    assert.equal(source.body.locked, false);
  }
});

test("only public status, error and a numeric retry delay can cross the provider boundary", async () => {
  for (const [status, publicStatus, code] of [[307, 502, "upstream_http_error"], [401, 401, "upstream_http_error"],
    [429, 429, "rate_limit_exceeded"], [503, 503, "upstream_http_error"], [422, 422, "invalid_request"]]) {
    const result = await normalizeProviderError(upstream('{"error":{"code":"session_turn_limit_exceeded","message":"private-marker"}}',
      { status, headers: { "retry-after": "private-marker", location: "https://private-marker.invalid" } }));
    assert.equal(result.status, publicStatus);
    assert.equal(result.error.code, code);
    assert.equal(result.retryAfter, undefined);
    assert.doesNotMatch(JSON.stringify(result), /private-marker/);
  }
});

test("reported usage on a provider error is available exactly once for reconciliation", async () => {
  const response = { object: "response", status: "failed", model: "private-marker",
    usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 } };
  for (const body of [response, { response }]) {
    const recorded = [];
    const result = await normalizeProviderError(upstream(JSON.stringify(body), { status: 503 }), {
      onUsage: value => recorded.push(value),
    });
    assert.deepEqual(recorded, [response]);
    assert.doesNotMatch(JSON.stringify(result), /private-marker|input_tokens/);
  }
});
