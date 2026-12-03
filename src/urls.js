// src/urls.js
// Port of rsroute/urls.py

const ROOT_URL = "http://0.0.0.0:8000/";
const OPENAI = `${ROOT_URL}v1/openai`;
const OPENAI_URL = `${OPENAI}/chat`;
const OPENAI_AGENT = `${OPENAI}/agent`;

const URLS = {
  openai: OPENAI_URL,
  openai_agent: OPENAI_AGENT,
};

const END_POINTS = {
  root: "/",
  openai: "/v1/openai/chat",
  openai_agent: "/v1/openai/agent",
};

module.exports = { ROOT_URL, OPENAI, OPENAI_URL, OPENAI_AGENT, URLS, END_POINTS };