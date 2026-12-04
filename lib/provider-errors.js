const MAX_ERROR_BODY_BYTES = 64 * 1024;

async function readErrorPayload(response) {
  if (!response.body || response.bodyUsed || response.body.locked) return;
  const reader = response.body.getReader();
  try {
    const mediaType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    if (!/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)$/.test(mediaType)) return;
    const chunks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_ERROR_BODY_BYTES) return;
      if (value.byteLength) chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, length)));
  } catch {
    // Unreadable or malformed diagnostics are handled like an empty error.
  } finally {
    // Cancel unread bytes without waiting for an unresponsive provider.
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function normalizeProviderError(response, { onUsage } = {}) {
  const payload = await readErrorPayload(response);
  const candidate = payload?.response?.object === "response" ? payload.response : payload;
  if (candidate?.usage !== undefined || (candidate?.object === "response"
      && ["completed", "incomplete", "failed", "cancelled"].includes(candidate.status))) {
    await onUsage?.(candidate);
  }

  const status = response.status >= 400 && response.status <= 599 ? response.status : 502;
  let error = { type: "api_error", code: "upstream_http_error", message: "The service could not complete the request." };
  if (status === 400 && ["context_length_exceeded", "session_turn_limit_exceeded"].includes(payload?.error?.code)) {
    error = { type: "invalid_request_error", code: "context_length_exceeded", param: "input",
      message: "The conversation is too long. Run /compact to reduce its history, or /new to start a new conversation, then retry." };
  } else if (status === 400 || status === 422) {
    error = { type: "invalid_request_error", code: "invalid_request", message: "The model could not process the request. Check the input and parameters." };
  } else if (status === 429) {
    error = { type: "rate_limit_error", code: "rate_limit_exceeded", message: "The service is receiving too many requests. Retry later." };
  }
  // Only a numeric delay is meaningful to our clients. An arbitrary header
  // string, redirect location, or support request ID can identify the provider.
  const delay = response.headers.get("retry-after");
  const retryAfter = /^\d{1,9}$/.test(delay || "") ? String(Number(delay)) : undefined;
  return { status, retryAfter, error };
}

module.exports = { normalizeProviderError, MAX_ERROR_BODY_BYTES };
