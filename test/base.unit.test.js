// test/base.unit.test.js
import { test, describe, beforeEach, afterEach, expect } from "vitest";
import {
  BaseEstimator,
  BaseEstimatorAgent,
  getOrgId,
  findMasterKey,
} from "../src/base.js";

const chatUrl = "http://x/v1/openai/chat";
const agentUrl = "http://x/v1/openai/agent";
const mkTool = (name) => ({
  name,
  description: "test tool",
  invoke: async () => "ok",
});

// Save/restore process.env so tests don't leak into each other
const savedEnv = { ...process.env };
function clearEnv() {
  for (const k of Object.keys(process.env)) delete process.env[k];
}
function restoreEnv() {
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, savedEnv);
}

// ---------------------------------------------------------------------------
// env resolution
// ---------------------------------------------------------------------------

describe("getOrgId", () => {
  beforeEach(clearEnv);
  afterEach(restoreEnv);

//   test("prefers lowercase org_id", () => {
//     process.env.org_id = "a";
//     process.env.ORG_ID = "b";
//     expect(getOrgId()).toBe("a");
//   });

test("picks up lowercase org_id", () => {
  process.env.org_id = "a";
  expect(getOrgId()).toBe("a");
});

test("picks up uppercase ORG_ID", () => {
  process.env.ORG_ID = "b";
  expect(getOrgId()).toBe("b");
});

  test("falls back to organization_id", () => {
    process.env.organization_id = "b";
    expect(getOrgId()).toBe("b");
  });

  test("returns null when nothing set", () => {
    expect(getOrgId()).toBeNull();
  });
});

describe("findMasterKey", () => {
  beforeEach(clearEnv);
  afterEach(restoreEnv);

  test("explicit arg wins over env", () => {
    process.env.MASTER_KEY = "from_env";
    expect(findMasterKey("explicit")).toBe("explicit");
  });

  test("rsroute_token beats master_key in env", () => {
    process.env.rsroute_token = "first";
    process.env.MASTER_KEY = "second";
    expect(findMasterKey()).toBe("first");
  });

  test("returns null when nothing set", () => {
    expect(findMasterKey()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// BaseEstimator
// ---------------------------------------------------------------------------

describe("BaseEstimator constructor", () => {
  beforeEach(clearEnv);
  afterEach(restoreEnv);

  const common = { rsrouteUrl: chatUrl, masterKey: "k" };

  test("throws when rsrouteUrl is null", () => {
    expect(() => new BaseEstimator({ masterKey: "k" })).toThrow(/rsroute_url/);
  });

  test("throws when no master key available", () => {
    expect(() => new BaseEstimator({ rsrouteUrl: chatUrl })).toThrow(/master_key/);
  });

  test("systemPrompt=null becomes false", () => {
    const e = new BaseEstimator({ ...common });
    expect(e.systemPrompt).toBe(false);
  });

  test("systemPrompt=string becomes {role:'system',content}", () => {
    const e = new BaseEstimator({ ...common, systemPrompt: "hi" });
    expect(e.systemPrompt).toEqual({ role: "system", content: "hi" });
  });

  test("systemPrompt=SystemMessage-like extracts .content", () => {
    const fake = { constructor: { name: "SystemMessage" }, content: "hi" };
    const e = new BaseEstimator({ ...common, systemPrompt: fake });
    expect(e.systemPrompt).toEqual({ role: "system", content: "hi" });
  });

  test("systemPrompt=object uses Python str() formatting", () => {
    const e = new BaseEstimator({ ...common, systemPrompt: { a: 1 } });
    expect(e.systemPrompt).toEqual({ role: "system", content: "{'a': 1}" });
  });

  test("requestData uses snake_case keys", () => {
    const e = new BaseEstimator({ ...common, model: "gpt-4o", maxTokens: 100 });
    expect(e.requestData).toMatchObject({
      master_key: "k",
      model: "gpt-4o",
      max_tokens: 100,
    });
  });

  test("getParams excludes master_key", () => {
    const e = new BaseEstimator({ ...common, model: "gpt-4o" });
    expect(e.getParams()).toEqual({ model: "gpt-4o" });
  });
});

// ---------------------------------------------------------------------------
// BaseEstimatorAgent
// ---------------------------------------------------------------------------

describe("BaseEstimatorAgent constructor", () => {
  beforeEach(clearEnv);
  afterEach(restoreEnv);

  test("throws on empty tools", () => {
    expect(
      () =>
        new BaseEstimatorAgent({
          rsrouteUrl: agentUrl,
          masterKey: "k",
          tools: [],
        })
    ).toThrow(/Tools can't be Empty/);
  });

  test("throws on malformed tool (no invoke)", () => {
    expect(
      () =>
        new BaseEstimatorAgent({
          rsrouteUrl: agentUrl,
          masterKey: "k",
          tools: [{ name: "x" }],
        })
    ).toThrow(/StructuredTool/);
  });

  test("throws when URL doesn't end in /agent", () => {
    expect(
      () =>
        new BaseEstimatorAgent({
          rsrouteUrl: chatUrl,
          masterKey: "k",
          tools: [mkTool("t")],
        })
    ).toThrow(/\/agent/);
  });

  test("forwards tools_info into requestData", () => {
    const e = new BaseEstimatorAgent({
      rsrouteUrl: agentUrl,
      masterKey: "k",
      tools: [mkTool("calc")],
    });
    expect(e.requestData.tools_info).toEqual([
      { name: "calc", description: "test tool" },
    ]);
  });
});