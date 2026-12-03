// src/gptAgent.js
// Port of rsroute/gptAgent.py

const { BaseEstimatorAgent, get_org_id } = require("./base.js");
const { URLS, END_POINTS } = require("./urls.js");

class GPTAgent extends BaseEstimatorAgent {
  constructor({
    model = null,
    tools = null,
    masterKey = null,
    rsrouteUrl = null,
    temperature = null,
    maxTokens = null,
    systemPrompt = null,
    maxToolCalls = 10,
    timeout = 120,
    endPoint = null,
    maxRetries = null,
    useResponseApi = null,
    organizationId = null,
    ...kwargs
  } = {}) {
    // Determine the target endpoint URL
    let openaiUrl;
    if (rsrouteUrl === null || rsrouteUrl === undefined) {
      openaiUrl = URLS["openai_agent"];
    } else {
      openaiUrl = `${rsrouteUrl.replace(/\/+$/, "")}/${END_POINTS["openai_agent"].replace(/^\/+/, "")}`;
    }

    // Resolve organization_id: explicit arg > org_id alias > .env lookup
    const resolvedOrgId = organizationId || get_org_id();

    super({
      rsrouteUrl: openaiUrl,
      model,
      maxToolCalls,
      tools,
      masterKey,
      // @ts-ignore
      temperature,
      maxTokens,
      systemPrompt,
      timeout,
      endPoint,
      maxRetries,
      useResponseApi,
      organizationId: resolvedOrgId,
      ...kwargs,
    });
  }

  async ainvoke(query = null) {
    return super.ainvoke(query);
  }

  async invoke(query = null) {
    const results = await super.invoke(query);

    if (!Array.isArray(results?.content)) return results;
    if (results.content.length !== 1) return results;

    try {
      const result = { ...results };
      const content = result.content[0];
      if (content && typeof content === "object" && "text" in content) {
        result.content = content.text;
        result.extras = content.extras;
        return result;
      }
    } catch (E) {
      console.warn(`Got Error while extracting the information, ${E.message}`);
    }

    return results;
  }
}

// Aliases
const OpenAIAgent = GPTAgent;
const ChatGPTAgent = GPTAgent;

module.exports = { GPTAgent, OpenAIAgent, ChatGPTAgent };