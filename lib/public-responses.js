const { publicTokenUsage } = require("./token-usage");

// A compatible provider can add its own routing and diagnostic objects anywhere
// in a response. Copy protocol fields explicitly before serializing to clients.
function scalars(value, fields) {
  const result = {};
  for (const key of fields) {
    const entry = value?.[key];
    if (entry === null || ["string", "boolean", "number"].includes(typeof entry)) result[key] = entry;
  }
  return result;
}

function list(value, convert) {
  if (Array.isArray(value)) return value.map(convert).filter(item => item !== undefined);
}

function annotation(value) {
  if (!["url_citation", "file_citation", "container_file_citation", "file_path"].includes(value?.type)) return;
  return scalars(value, ["type", "url", "title", "start_index", "end_index", "index", "file_id", "filename", "container_id"]);
}

function logprob(value) {
  const result = scalars(value, ["token", "logprob"]);
  if (Array.isArray(value?.bytes)) result.bytes = value.bytes.filter(Number.isInteger);
  return result;
}

function logprobs(values) {
  return list(values, entry => ({ ...logprob(entry), top_logprobs: list(entry?.top_logprobs, logprob) }));
}

function content(value) {
  if (!["output_text", "summary_text", "reasoning_text", "refusal", "input_text", "input_image", "input_file"].includes(value?.type)) return;
  return { ...scalars(value, ["type", "text", "refusal", "image_url", "detail", "file_id", "file_url", "file_data", "filename"]),
    annotations: list(value.annotations, annotation), logprobs: logprobs(value.logprobs) };
}

// Hosted tools return nested records (for example search sources or computer
// actions). Keep their documented result fields and opaque tool output.
function toolRecord(value) {
  if (Array.isArray(value)) return list(value, toolRecord);
  if (value === null || typeof value !== "object") return value;
  const result = scalars(value, ["type", "id", "url", "title", "query", "pattern", "file_id", "filename", "text", "score",
    "code", "logs", "output", "stdout", "stderr", "exit_code", "name", "description", "path", "diff", "x", "y", "button",
    "scroll_x", "scroll_y", "key", "command", "timeout_ms", "max_output_length", "working_directory", "user"]);
  for (const key of ["queries", "sources", "results", "keys", "path", "commands", "command", "outcome"]) {
    if (Array.isArray(value[key]) || (value[key] && typeof value[key] === "object")) result[key] = toolRecord(value[key]);
  }
  return result;
}

const itemTypes = new Set(["message", "reasoning", "compaction", "function_call", "function_call_output", "custom_tool_call",
  "custom_tool_call_output", "web_search_call", "file_search_call", "computer_call", "computer_call_output", "code_interpreter_call",
  "image_generation_call", "local_shell_call", "shell_call", "shell_call_output", "apply_patch_call", "apply_patch_call_output",
  "mcp_call", "mcp_list_tools", "mcp_approval_request", "tool_search_call", "tool_search_output"]);

function outputItem(value) {
  if (!itemTypes.has(value?.type)) return;
  const result = scalars(value, ["id", "type", "role", "status", "phase", "call_id", "name", "namespace", "arguments", "input",
    "encrypted_content", "result", "revised_prompt", "size", "quality", "output_format", "background", "code", "container_id",
    "server_label", "approval_request_id", "execution", "output"]);
  for (const field of ["content", "summary"]) {
    if (Array.isArray(value[field])) result[field] = list(value[field], content);
  }
  for (const field of ["action", "actions", "operation", "results", "queries", "outputs", "pending_safety_checks", "output"]) {
    if (value[field] && typeof value[field] === "object") result[field] = toolRecord(value[field]);
  }
  if (value.type === "mcp_list_tools" && Array.isArray(value.tools)) {
    result.tools = list(value.tools, tool => ({ ...scalars(tool, ["name", "description"]), input_schema: tool?.input_schema }));
  }
  if (value.type === "tool_search_call" && typeof value.arguments === "object") result.arguments = value.arguments;
  if (value.type === "tool_search_output" && Array.isArray(value.tools)) result.tools = list(value.tools, tool =>
    ({ ...scalars(tool, ["type", "name", "description", "strict"]), parameters: tool?.parameters }));
  if (value.error) result.error = "The tool request failed.";
  return result;
}

const echoedFields = ["instructions", "metadata", "tools", "tool_choice", "text", "reasoning", "previous_response_id",
  "prompt", "prompt_cache_key", "safety_identifier", "user", "service_tier", "truncation", "conversation"];

function publicResponse(response, request) {
  const result = scalars(response, ["id", "object", "status", "created_at", "completed_at"]);
  result.model = request.model;
  result.output = list(response.output, outputItem);
  if (response.usage !== undefined) result.usage = response.usage === null ? null : publicTokenUsage(response.usage);
  if (response.error === null) result.error = null;
  if (response.incomplete_details === null) result.incomplete_details = null;
  else if (["max_output_tokens", "content_filter"].includes(response.incomplete_details?.reason)) {
    result.incomplete_details = { reason: response.incomplete_details.reason };
  }
  for (const field of echoedFields) {
    if (Object.hasOwn(request, field)) result[field] = request[field];
    else if (response[field] === null) result[field] = null;
  }
  for (const field of ["temperature", "top_p", "top_logprobs", "max_output_tokens", "max_tool_calls", "parallel_tool_calls", "store", "background"]) {
    if (response[field] === null || ["boolean", "number"].includes(typeof response[field])) result[field] = response[field];
  }
  return result;
}

const responseEvents = new Set(["response.created", "response.queued", "response.in_progress", "response.completed", "response.incomplete"]);
const itemEvents = new Set(["response.output_item.added", "response.output_item.done"]);
const partEvents = new Set(["response.content_part.added", "response.content_part.done", "response.reasoning_summary_part.added", "response.reasoning_summary_part.done"]);
const contentEvents = /^response\.(output_text|audio|audio_transcript|refusal|function_call_arguments|custom_tool_call_input|reasoning_summary_text|reasoning_text|mcp_call_arguments|code_interpreter_call_code)\.(delta|done)$/;
const toolEvents = /^response\.(web_search_call|file_search_call|mcp_call|mcp_list_tools|code_interpreter_call|image_generation_call)\.(in_progress|searching|interpreting|generating|partial_image|completed|failed)$/;

function createResponsesStream(request) {
  return {
    mapEvent(event) {
      const frame = scalars(event, ["type", "item_id", "output_index", "content_index", "summary_index", "sequence_number"]);
      if (responseEvents.has(event.type)) frame.response = publicResponse(event.response, request);
      else if (itemEvents.has(event.type)) {
        frame.item = outputItem(event.item);
        if (!frame.item) return [];
      } else if (partEvents.has(event.type)) {
        frame.part = content(event.part);
        if (!frame.part) return [];
      } else if (event.type === "response.output_text.annotation.added") {
        frame.annotation = annotation(event.annotation);
        if (!frame.annotation) return [];
        Object.assign(frame, scalars(event, ["annotation_index"]));
      } else if (contentEvents.test(event.type) || toolEvents.test(event.type)) {
        Object.assign(frame, scalars(event, ["delta", "text", "refusal", "name", "arguments", "input", "code", "transcript", "partial_image_b64", "partial_image_index"]));
        if (Array.isArray(event.logprobs)) frame.logprobs = logprobs(event.logprobs);
      } else return [];
      return [frame];
    },
    finish() { return []; },
  };
}

module.exports = { publicResponse, createResponsesStream };
