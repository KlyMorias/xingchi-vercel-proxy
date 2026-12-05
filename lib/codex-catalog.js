// Public Codex metadata only. The caller supplies the same authorized list as GET /models.
const profiles = new Map([
  ["gpt-6.1-sol", { name: "GPT 6.1 Sol", effort: "low", context: 500000, maxContext: 872000, images: true }],
  ["gpt-6-astra", { name: "GPT 6 Astra", effort: "medium", context: 1050000, images: true }],
  ["gpt-6.2-sol", { name: "GPT 6.2 Sol", effort: "ultra", context: 272000 }],
  ["gpt-6.2-astra", { name: "GPT 6.2 Astra", effort: "ultra", context: 272000 }],
]);

const reasoning = {
  none: "No additional reasoning",
  minimal: "Minimal reasoning",
  low: "Fast responses with lighter reasoning",
  medium: "Balanced reasoning for everyday tasks",
  high: "Deeper reasoning for complex tasks",
  xhigh: "Extra-high reasoning depth",
  max: "Maximum reasoning depth",
  ultra: "Maximum reasoning with automatic task delegation",
};

function codexCatalog(catalog) {
  const models = [];
  for (const entry of catalog.data) {
    const { id } = entry;
    const builtin = profiles.get(id);
    const profile = { name: id, effort: "medium", context: 128000, images: false, ...builtin };
    if (typeof entry.name === "string" && entry.name.trim()) profile.name = entry.name.trim();
    if (Number.isSafeInteger(entry.context_window) && entry.context_window > 0) {
      profile.context = entry.context_window;
      profile.maxContext = entry.context_window;
    }
    if (typeof entry.image_input === "boolean") profile.images = entry.image_input;
    const defaults = builtin
      ? Object.keys(reasoning).filter(level => !builtin.images || !["none", "minimal"].includes(level))
      : ["low", "medium", "high"];
    const configured = Array.isArray(entry.reasoning_efforts)
      ? [...new Set(entry.reasoning_efforts.filter(level => Object.hasOwn(reasoning, level)))]
      : [];
    const efforts = configured.length ? configured : defaults;
    const defaultEffort = efforts.includes(profile.effort) ? profile.effort
      : efforts.includes("medium") ? "medium" : efforts[0];
    const delegationEffort = profile.images ? "xhigh" : "max";
    models.push({
      slug: id, display_name: profile.name, description: profile.name + " on KlyAPI",
      visibility: "list", supported_in_api: true, priority: models.length + 1,
      default_reasoning_level: defaultEffort,
      supported_reasoning_levels: efforts.map(effort => ({ effort, description: reasoning[effort] })),
      shell_type: "unified_exec", apply_patch_tool_type: "freeform",
      base_instructions: "You are Codex, a coding assistant. Follow the user's request and the applicable project instructions. Use the available tools to inspect the workspace, make the requested changes, and verify the result.",
      support_verbosity: true, default_verbosity: "low",
      default_reasoning_summary: profile.images ? "none" : "auto",
      truncation_policy: { mode: profile.images ? "tokens" : "bytes", limit: 10000 },
      context_window: profile.context, max_context_window: profile.maxContext || profile.context,
      effective_context_window_percent: 95, input_modalities: profile.images ? ["text", "image"] : ["text"],
      supports_search_tool: Boolean(builtin && profile.images), supports_image_detail_original: id === "gpt-6.1-sol" && profile.images,
      supports_reasoning_effort_updates: id === "gpt-6.1-sol",
      experimental_supported_tools: id === "gpt-6.1-sol" ? ["send_user_message_async", "clock"] : [],
      tool_mode: "code_mode_only", multi_agent_version: "v2",
      multi_agent_reasoning_effort: efforts.includes(delegationEffort) ? delegationEffort : defaultEffort,
      additional_speed_tiers: [], service_tiers: [], upgrade: null,
    });
  }
  return { models };
}

module.exports = { codexCatalog };
