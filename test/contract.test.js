// test/contract.test.js
import { test, afterEach, expect } from "vitest";
import nock from "nock";
import { createServer } from "node:http";
import { BaseEstimator, BaseEstimatorAgent } from "../src/base.js";

// Don't let nock make real network calls — fail loudly if a mock is missing
nock.disableNetConnect();

afterEach(() => nock.cleanAll());

const chatUrl = "http://x/v1/openai/chat";
const agentUrl = "http://x/v1/openai/agent";
const mkTool = (name) => ({
  name,
  description: "test tool",
  invoke: async () => "ok",
});

// ---------------------------------------------------------------------------
// Chat endpoint — exact request body
// ---------------------------------------------------------------------------

test("chat: exact body for simple query", async () => {
  const scope = nock("http://x")
    .post("/v1/openai/chat", (body) => {
      expect(body).toEqual({
        master_key: "k",
        model: "gpt-4o",
        max_tokens: 100,
        query: [{ role: "user", content: "hi" }],
      });
      return true;
    })
    .reply(200, { content: "hello" });

  const e = new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
    model: "gpt-4o",
    maxTokens: 100,
  });
  const out = await e.invoke("hi");

  expect(out).toEqual({ content: "hello" });
  scope.done(); // ensures the mock was actually consumed
});

test("chat: system prompt placed first in query array", async () => {
  let body;
  nock("http://x")
    .post("/v1/openai/chat", (b) => {
      body = b;
      return true;
    })
    .reply(200, { content: "ok" });

  const e = new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
    systemPrompt: "be terse",
  });
  await e.invoke("hello");

  expect(body.query).toEqual([
    { role: "system", content: "be terse" },
    { role: "user", content: "hello" },
  ]);
});

test("chat: master_key is in BODY, not Authorization header", async () => {
  nock("http://x")
    .matchHeader("authorization", (h) => h === undefined)
    .post("/v1/openai/chat", (b) => {
      expect(b.master_key).toBe("SECRET");
      return true;
    })
    .reply(200, {});

  await new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "SECRET",
  }).invoke("x");
});

test("chat: array query passed through untouched", async () => {
  let body;
  nock("http://x")
    .post("/v1/openai/chat", (b) => {
      body = b;
      return true;
    })
    .reply(200, {});

  const e = new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
    systemPrompt: "s",
  });
  const arr = [{ role: "user", content: "x" }];
  await e.invoke(arr);

  expect(body.query).toEqual(arr); // same reference
});

test("chat: null query omits `query` key", async () => {
  let body;
  nock("http://x")
    .post("/v1/openai/chat", (b) => {
      body = b;
      return true;
    })
    .reply(200, {});

  await new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
  }).invoke(null);

  expect("query" in body).toBe(false);
});

test("chat: invoke({ query }) form also works (ChatGPT client compat)", async () => {
  let body;
  nock("http://x")
    .post("/v1/openai/chat", (b) => {
      body = b;
      return true;
    })
    .reply(200, {});

  await new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
  }).invoke({ query: "hi" }); // wrapper form used by chatgpt.js

  expect(body.query).toEqual([{ role: "user", content: "hi" }]);
});

// ---------------------------------------------------------------------------
// Agent endpoint
// ---------------------------------------------------------------------------

test("agent: first request carries tools_info", async () => {
  let body;
  nock("http://x")
    .post("/v1/openai/agent", (b) => {
      body = b;
      return true;
    })
    .reply(200, { content: "done", tool_calls: [] });

  const e = new BaseEstimatorAgent({
    rsrouteUrl: agentUrl,
    masterKey: "k",
    tools: [mkTool("calc")],
  });
  await e.invoke("2+2");

  expect(body.tools_info).toEqual([{ name: "calc", description: "test tool" }]);
  expect(body.query).toEqual([{ role: "user", content: "2+2" }]);
});

// ---------------------------------------------------------------------------
// Error/edge-case body parsing
// ---------------------------------------------------------------------------

test("chat: 4xx body is parsed, not thrown (Python parity)", async () => {
  nock("http://x").post("/v1/openai/chat").reply(400, { error: "bad" });

  const out = await new BaseEstimator({
    rsrouteUrl: chatUrl,
    masterKey: "k",
  }).invoke("x");

  expect(out).toEqual({ error: "bad" });
});

test("chat: network error throws RSRoute-style message", async () => {
  nock("http://x").post("/v1/openai/chat").replyWithError("ECONNREFUSED");

  await expect(
    new BaseEstimator({ rsrouteUrl: chatUrl, masterKey: "k" }).invoke("x")
  ).rejects.toThrow(/RSRoute request failed/);
});

test("chat: timeout aborts fetch and throws", async () => {
  nock.enableNetConnect("127.0.0.1");
  const server = createServer(() => { /* never respond */ });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  try {
    const e = new BaseEstimator({
      rsrouteUrl: `http://127.0.0.1:${port}/v1/openai/chat`,
      masterKey: "k",
      timeout: 1,
    });
    await expect(e.invoke("x")).rejects.toThrow(/RSRoute request failed/);
  } finally {
    nock.disableNetConnect();
    server.close();
  }
}, 10000);