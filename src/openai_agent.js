// client/src/rsroute/openaiAgent.js
// @ts-ignore
const BASE = import.meta.env.VITE_RSROUTE_URL;      // e.g. https://api.rsroute.example.com
const PATH = "/openai-agent";                        // = END_POINTS["openai_agent"]

export async function gptAgentInvoke({ query, masterKey, organizationId, model,
                                        tools, temperature, maxTokens, systemPrompt,
                                        maxToolCalls = 10, timeout = 120 }) {
  const res = await fetch(`${BASE}${PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${masterKey}`,
    },
    body: JSON.stringify({
      query,
      model,
      tools,
      temperature,
      max_tokens: maxTokens,
      system_prompt: systemPrompt,
      max_tool_calls: maxToolCalls,
      timeout,
      organization_id: organizationId,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();

  // Mirror the unwrap logic from the Python invoke()
  if (Array.isArray(data.content) && data.content.length === 1) {
    const c = data.content[0];
    if (c && typeof c === "object" && "text" in c) {
      return { ...data, content: c.text, extras: c.extras };
    }
  }
  return data;
}