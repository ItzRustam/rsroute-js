// test/urls.test.js
import { test, expect } from "vitest";
import {
  URLS,
  END_POINTS,
  ROOT_URL,
  OPENAI,
  OPENAI_URL,
  OPENAI_AGENT,
} from "../src/urls.js";

test("URLS matches the Python dict", () => {
  expect(URLS).toEqual({
    openai: "http://0.0.0.0:8000/v1/openai/chat",
    openai_agent: "http://0.0.0.0:8000/v1/openai/agent",
  });
});

test("END_POINTS matches the Python dict", () => {
  expect(END_POINTS).toEqual({
    root: "/",
    openai: "/v1/openai/chat",
    openai_agent: "/v1/openai/agent",
  });
});

test("derived URL constants", () => {
  expect(ROOT_URL).toBe("http://0.0.0.0:8000/");
  expect(OPENAI).toBe("http://0.0.0.0:8000/v1/openai");
  expect(OPENAI_URL).toBe("http://0.0.0.0:8000/v1/openai/chat");
  expect(OPENAI_AGENT).toBe("http://0.0.0.0:8000/v1/openai/agent");
});