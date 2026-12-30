// Adapted from KISS Translator v2.2.10, Gabe & contributors (GPL-3.0).
// Modified 2026-12-20 for 轻译. See NOTICE.md for upstream paths and changes.
function providerError(code, message) { return Object.assign(new Error(message), { code }); }

function apiError(data) {
  if (data?.error)
    throw providerError(
      "PROVIDER_ERROR",
      data.error.message || "Provider returned an error."
    );
}

/** Pure protocol assembly, also used by trusted native adapters. */
export function buildChatBody({
  model,
  messages,
  stream = false,
  ...parameters
}) {
  return { model, messages, ...parameters, stream };
}

export function buildChatRequest({
  baseUrl,
  model,
  messages,
  stream = false,
  auth,
  ...parameters
}) {
  if (!baseUrl || !model || !Array.isArray(messages))
    throw providerError(
      "INVALID_INPUT",
      "baseUrl, model and messages are required."
    );
  const base = new URL(baseUrl);
  if (
    !["https:", "http:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    throw providerError("INVALID_URL", "Invalid API base URL.");
  }
  return {
    url: `${base.href.replace(/\/+$/, "")}/chat/completions`,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    auth,
    bodyType: "json",
    body: buildChatBody({ model, messages, stream, ...parameters }),
    responseType: "text",
  };
}

function checkFinish(reason) {
  if (
    ["length", "content_filter", "tool_calls", "function_call"].includes(reason)
  ) {
    throw providerError(
      "INCOMPLETE_RESPONSE",
      `Unsupported or incomplete response: ${reason}`
    );
  }
}

export function parseChatResponse(response) {
  if (response.status < 200 || response.status >= 300)
    throw providerError("HTTP_ERROR", `HTTP ${response.status}`);
  const data =
    typeof response.body === "string"
      ? JSON.parse(response.body)
      : response.body;
  apiError(data);
  const choice = data?.choices?.[0];
  if (!choice?.message || choice.message.refusal)
    throw providerError(
      "INVALID_RESPONSE",
      choice?.message?.refusal || "Missing chat completion."
    );
  checkFinish(choice.finish_reason);
  const text = choice.message.content;
  const reasoning = choice.message.reasoning_content || "";
  if (typeof reasoning !== "string")
    throw providerError("INVALID_RESPONSE", "Invalid reasoning response.");
  if (typeof text !== "string" && !reasoning)
    throw providerError("INVALID_RESPONSE", "Missing text response.");
  return {
    text: text || "",
    reasoning,
    ...(data.usage && { usage: data.usage }),
    ...(choice.finish_reason && { finishReason: choice.finish_reason }),
  };
}
