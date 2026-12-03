// src/base.js
// Port of rsroute/base.py

const fs = require("fs");

// ---------------------------------------------------------------------------
// Env helpers (ports of _load_env_file, get_org_id, find_master_key)
// ---------------------------------------------------------------------------

function _loadEnvFile(dotenvPath = ".env") {
  if (!fs.existsSync(dotenvPath)) return;
  try {
    const content = fs.readFileSync(dotenvPath, "utf-8");
    for (let line of content.split("\n")) {
      line = line.trim();
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      const k = line.slice(0, idx).trim();
      let v = line.slice(idx + 1).trim();
      v = v.replace(/^['"]|['"]$/g, "");
      if (k && !(k in process.env)) process.env[k] = v;
    }
  } catch  {
    // mirrors Python's bare except
  }
}

function get_org_id() {
  const candidates = [
    "org_id", "ORG_ID",
    "organization_id", "ORGANIZATION_ID",
    "openai_org_id", "OPENAI_ORG_ID",
  ];
  for (const c of candidates) {
    const val = process.env[c];
    if (val) return val;
  }
  return null;
}

function find_master_key(masterKey = null) {
  if (masterKey) return masterKey;
  _loadEnvFile();
  const candidates = [
    "rsroute_token", "RSROUTE_TOKEN",
    "master_key", "MASTER_KEY",
    "rsroute_key", "RSROUTE_KEY",
    "rsroute_master_key", "RSROUTE_MASTER_KEY",
  ];
  for (const c of candidates) {
    const val = process.env[c];
    if (val) return val;
  }
  return null;
}

// Python str() parity for f"{x}" / str(x)
function pyStr(v) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (Array.isArray(v)) return `[${v.map(pyStr).join(", ")}]`;
  if (typeof v === "object") {
    return `{${Object.entries(v).map(([k, val]) => `'${k}': ${pyStr(val)}`).join(", ")}}`;
  }
  return String(v);
}

// camelCase -> snake_case for keys that flow into the request payload.
// Needed because the JS callers (chatgpt.js, gptAgent.js) use camelCase,
// but the server (Python) expects snake_case.
const WIRE_KEYS = {
  masterKey: "master_key",
  maxTokens: "max_tokens",
  systemPrompt: "system_prompt",
  maxToolCalls: "max_tool_calls",
  endPoint: "end_point",
  maxRetries: "max_retries",
  useResponseApi: "use_response_api",
  organizationId: "organization_id",
  toolsInfo: "tools_info",
};

// ---------------------------------------------------------------------------
// BaseEstimator
// ---------------------------------------------------------------------------

class BaseEstimator {
  static find_master_key(masterKey = null) {
    return find_master_key(masterKey);
  }

  constructor({
    rsrouteUrl = null,
    model = null,
    timeout = 30,
    masterKey = null,
    maxTokens = null,
    systemPrompt = null,
    ...kwargs
  } = {}) {
    if (rsrouteUrl == null) throw new Error("`rsroute_url` got `None`");

    this.rsrouteUrl = rsrouteUrl;
    this.requestData = {};
    this.timeout = timeout;

    // system_prompt normalization (mirrors Python exactly)
    if (systemPrompt == null) {
      this.systemPrompt = false;
    } else if (typeof systemPrompt === "string") {
      this.systemPrompt = { role: "system", content: systemPrompt };
    } else if (
      typeof systemPrompt === "object" &&
      (systemPrompt._getType?.() === "system" ||
        systemPrompt.constructor?.name === "SystemMessage")
    ) {
      this.systemPrompt = { role: "system", content: systemPrompt.content };
    } else {
      this.systemPrompt = { role: "system", content: pyStr(systemPrompt) };
    }

    const resolvedKey = BaseEstimator.find_master_key(masterKey);
    if (resolvedKey !== null) {
      this.masterKey = resolvedKey;
      this.requestData.master_key = resolvedKey;
    } else {
      throw new Error(
        "`master_key` Can't be None. Please pass master_key or set " +
          "`rsroute_token`, `master_key`, or `rsroute_key` in a .env file or environment variable."
      );
    }

    if (model != null) {
      this.model = model;
      this.requestData.model = model;
    }
    if (maxTokens != null) {
      this.maxTokens = maxTokens;
      this.requestData.max_tokens = maxTokens;
    }

    // Extra kwargs -> requestData (translate camelCase -> snake_case)
    for (const [key, value] of Object.entries(kwargs)) {
      if (value != null) {
        const wireKey = WIRE_KEYS[key] ?? key;
        this.requestData[wireKey] = value;
      }
    }
  }

  get_params() {
    const params = { ...this.requestData };
    // @ts-ignore
    delete params.master_key;
    return params;
  }
  getParams(){
    return this.get_params();
  }

  async generate(query = null) {
    return this.invoke(query);
  }

  async invoke(queryOrOpts = null) {
    // Accept both invoke("hi") and invoke({ query: "hi" }) — the latter
    // is what the existing chatgpt.js uses.
    let query = queryOrOpts;
    if (
      queryOrOpts !== null &&
      typeof queryOrOpts === "object" &&
      !Array.isArray(queryOrOpts) &&
      Object.keys(queryOrOpts).length === 1 &&
      "query" in queryOrOpts
    ) {
      query = queryOrOpts.query;
    }

    const requestData = { ...this.requestData };

    if (query != null) {
      if (Array.isArray(query)) {
        // @ts-ignore
        requestData.query = query;
      } else if (this.systemPrompt === false) {
        // @ts-ignore
        requestData.query = [{ role: "user", content: pyStr(query) }];
      } else {
        // @ts-ignore
        requestData.query = [
          this.systemPrompt,
          { role: "user", content: pyStr(query) },
        ];
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout * 1000);
    let res;
    try {
      res = await fetch(this.rsrouteUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestData),
        signal: controller.signal,
      });
    } catch (exc) {
      throw new Error(
        `RSRoute request failed (${exc?.name ?? "Error"}). ` +
          "Check the server URL, connectivity, and timeout.",
          {cause:exc}
      );
    } finally {
      clearTimeout(timer);
    }
    // Python does not check res.ok — parse body for 4xx/5xx too
    return res.json();
  }
}

// ---------------------------------------------------------------------------
// BaseEstimatorAgent
// ---------------------------------------------------------------------------

class BaseEstimatorAgent extends BaseEstimator {
  static #convertToolsToDict(tools) {
    return tools.map((t) => ({ name: t.name, description: t.description }));
  }

 static #mapTools(tools) {
    const m = new Map();
    for (const t of tools) m.set(t.name, t);
    return m;
  }

  constructor({
    rsrouteUrl = null,
    model = null,
    maxToolCalls = 10,
    timeout = 120,
    systemPrompt = null,
    masterKey = null,
    maxTokens = null,
    tools = null,
    ...kwargs
  } = {}) {
    if (tools == null || tools.length === 0) {
      throw new Error("Tools can't be Empty");
    }
    for (const tool of tools) {
      const ok =
        tool && typeof tool === "object" &&
        typeof tool.name === "string" &&
        typeof tool.invoke === "function";
      if (!ok) throw new TypeError("Tool must be Langchain StructuredTool");
    }
    if (typeof rsrouteUrl !== "string" || !rsrouteUrl.endsWith("/agent")) {
      throw new Error(
        `Agent calls can only work with \`/agent\` end points, endpoint get = ${rsrouteUrl}`
      );
    }

    // @ts-ignore
    const toolsInfo = BaseEstimatorAgent.#convertToolsToDict(tools);

    super({
      rsrouteUrl,
      model,
      timeout,
      masterKey,
      maxTokens,
      // @ts-ignore
      tools_info: toolsInfo, // flows into requestData
      systemPrompt,
      ...kwargs,
    });

    this.maxToolCalls = maxToolCalls;
    this.tools = tools;
  }

  async ainvoke(query = null) {
    // Python parity: ainvoke calls BaseEstimator.invoke, skipping the
    // tool loop. Preserved on purpose.
    return super.invoke(query);
  }

  async invoke(query = null) {
    let result = await super.invoke(query);
    const toolUsedNames = [];

    if (!result?.tool_calls || result.tool_calls.length === 0) return result;

    const toolsMap = BaseEstimatorAgent.#mapTools(this.tools);
    const messages = [];
    if (this.systemPrompt) messages.push(this.systemPrompt);
    messages.push(
      { role: "user", content: pyStr(query) },
      {
        role: "assistant",
        content: pyStr(result?.content ?? ""),
        tool_calls: result?.tool_calls ?? [],
      }
    );

    let inputTokens, outputTokens, totalTokens;
    const usage = result?.usage_metadata;
    if (usage && typeof usage === "object") {
      try {
        inputTokens = usage.input_tokens ?? 0;
        outputTokens = usage.output_tokens ?? 0;
        totalTokens = inputTokens + outputTokens;
      } catch(e)  {
        console.warn("Error while extracting tokens from usage_metadata.",e);
        inputTokens = outputTokens = totalTokens = null;
      }
    } else {
      inputTokens = outputTokens = totalTokens = null;
    }

    let toolUsed = 0;
    while (result?.tool_calls && result.tool_calls.length > 0) {
      if (toolUsed >= this.maxToolCalls) {
        throw new Error(
          `Agent Called More Tool than max_tool_calls which is set to ${this.maxToolCalls}`
        );
      }

      // Python processes only tool_calls[0] per iteration
      const toolCallInfo = result.tool_calls[0];

      const chosenTool = toolsMap.get(toolCallInfo?.name);
      if (chosenTool === undefined) {
        throw new Error(`Tool '${toolCallInfo?.name}' not found in mapped tools`);
      }
      if (!toolCallInfo.args || Object.keys(toolCallInfo.args).length === 0) {
        throw new Error("Model provided no parameters for Tool call.");
      }

      const toolResult = await chosenTool.invoke(toolCallInfo.args);

      toolUsedNames.push(chosenTool.name);
      messages.push({
        role: "tool",
        content: pyStr(toolResult),
        tool_call_id: toolCallInfo.id,
      });

      result = await super.invoke(messages);
      messages.push({
        role: "assistant",
        content: pyStr(result?.content ?? ""),
        tool_calls: result?.tool_calls ?? [],
      });

      const stepUsage = result?.usage_metadata;
      if (stepUsage && typeof stepUsage === "object") {
        try {
          inputTokens = (inputTokens ?? 0) + (stepUsage.input_tokens ?? 0);
          outputTokens = (outputTokens ?? 0) + (stepUsage.output_tokens ?? 0);
          totalTokens = inputTokens + outputTokens;
        } catch (e) {
          console.warn("Error while updating tokens from usage_metadata.",e);
        }
      }

      toolUsed += 1;
    }

    if (inputTokens != null) {
      if (!result.usage_metadata || typeof result.usage_metadata !== "object") {
        result.usage_metadata = {};
      }
      result.usage_metadata.input_tokens = inputTokens;
      result.usage_metadata.output_tokens = outputTokens;
      result.usage_metadata.total_tokens = totalTokens;
    }

    result.tools_used = toolUsedNames;
    return result;
  }
}

module.exports = {
  BaseEstimator,
  BaseEstimatorAgent,
  getOrgId: get_org_id,
  get_org_id,
  findMasterKey: find_master_key,
  find_master_key,
};