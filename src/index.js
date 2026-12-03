// src/index.js
const urls = require("./urls.js");
const base = require("./base.js");
const gptAgent = require("./openclient.js");
const chatgpt = require("./openclient.js");

module.exports = {
  ...urls,
  ...base,
  ...gptAgent,
  ...chatgpt,
  version: "0.1.0",
};