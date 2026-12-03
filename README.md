# rsroute (JavaScript)

JavaScript port of the Python `rsroute` SDK for the RSRoute backend. Same public API, wire protocol, and behavior, including one Python quirk kept on purpose (see [`ainvoke`](#ainvoke-quirk)). Everything here is client-side; the Python server is unchanged.

**Requires Node 18+** (native `fetch`). The package is CommonJS: use `require`, not `import`.

## Install

```bash
npm install rsroute
# or, from a local checkout:
npm install /path/to/this/repo
```

## Quick start

**Chat client** (no tools):

```js
const { ChatGPT } = require("rsroute");

const client = new ChatGPT({
  model: "gpt-4o",
  masterKey: process.env.RSROUTE_TOKEN,
  rsrouteUrl: "https://your-rsroute-server.example.com",
});

const result = await client.invoke("What is 2+2?");
console.log(result.content);
```

**Agent client** (with tools):

```js
const { GPTAgent } = require("rsroute");

const calc = {
  name: "calc",
  description: "Adds two numbers a and b.",
  invoke: async ({ a, b }) => a + b,
};

const agent = new GPTAgent({
  model: "gpt-4o",
  masterKey: process.env.RSROUTE_TOKEN,
  rsrouteUrl: "https://your-rsroute-server.example.com",
  tools: [calc],
  maxToolCalls: 5,
});

const result = await agent.invoke("Use the calc tool to compute 123 + 456.");
console.log(result.content);    // "579"
console.log(result.tools_used); // ["calc"]
```

## Configuration

### Options

Both clients take the same options. `tools` and `maxToolCalls` are agent-only.

| Option           | Default                    | Description |
|------------------|----------------------------|-------------|
| `masterKey`      | from env                   | **Required.** Passed directly or read from the environment. |
| `rsrouteUrl`     | none                       | **Required.** Base URL of the server. The SDK appends the endpoint path (`/v1/openai/chat` or `/v1/openai/agent`). |
| `model`          | none                       | Forwarded to the server. |
| `systemPrompt`   | none                       | String, or an object with `.content`. Placed first in the query. |
| `temperature`    | none                       | Forwarded to the server. |
| `maxTokens`      | none                       | Sent as `max_tokens`. |
| `timeout`        | `60` chat / `120` agent    | Seconds. The request is aborted when exceeded. |
| `organizationId` | from env                   | Organization ID. |
| `endPoint`, `maxRetries`, `useResponseApi` | `null`   | Forwarded to the server as-is. |
| `tools`          | none                       | **Agent only, required.** At least one [tool](#tools). |
| `maxToolCalls`   | `10`                       | **Agent only.** Loop limit before an error is thrown. |

Options are camelCase in JavaScript; the request payload is snake_case. The SDK translates between them (see `WIRE_KEYS` in `src/base.js`).

### Environment variables

If `masterKey` or `organizationId` is not passed, the SDK reads it from the environment (or a `.env` file in the working directory). The first match wins.

- **Master key:** `rsroute_token`, `master_key`, `rsroute_key`, `rsroute_master_key` (each also in UPPER CASE)
- **Org ID:** `org_id`, `organization_id`, `openai_org_id` (each also in UPPER CASE)

The `.env` reader is minimal, so use plain `KEY=value` lines. On Windows, variable names are case-insensitive, so set only one casing.

## Usage

### `ChatGPT` (alias `ChatOpenAI`)

`await client.invoke(query)` sends the query and returns the parsed server response. `query` can be:

- a **string**, wrapped as `[{ role: "user", content: query }]` (after the system prompt, if any)
- an **array** of OpenAI-format messages, sent as-is
- **`null` / omitted**, in which case no `query` field is sent (for continuation calls where the server keeps state)

### `GPTAgent` (aliases `OpenAIAgent`, `ChatGPTAgent`)

Adds a client-side tool-calling loop. `await agent.invoke(query)`:

1. sends the query to the server;
2. if the response has `tool_calls`, runs the first one with the matching tool and sends the result back;
3. repeats until there are no more tool calls, or throws if `maxToolCalls` is exceeded.

The result includes `content`, `tools_used` (tool names in call order), and `usage_metadata` (token counts summed across all steps), plus any other fields the server returns.

#### Tools

A tool is an object with a `name`, a `description` (shown to the model), and an `invoke(args)` function that may be sync or async. LangChain.js tools work as-is, but `@langchain/core` is not required.

Tips: name each argument in the `description`, and return strings from tools where possible (non-string results are converted with Python-style formatting, which can look odd for nested objects).

#### `ainvoke` quirk

`agent.ainvoke(query)` does **not** run the tool loop. It calls the base `invoke` directly, exactly like the Python SDK, so `tool_calls` come back unprocessed. This is probably a bug in the Python SDK, kept for parity. **Use `invoke`.** To change it, edit `BaseEstimatorAgent.ainvoke` in `src/base.js` to `return this.invoke(query)` and update `test/agent-loop.test.js`.

### Other exports

`BaseEstimator` and `BaseEstimatorAgent` (parent classes), `URLS`, `END_POINTS`, `getOrgId`, `findMasterKey` (snake_case aliases `get_org_id`, `find_master_key`), and `version`. Subpath imports such as `require("rsroute/gptAgent")` also work.

`client.getParams()` returns the configured parameters **without** `master_key`, so it is safe to log.

> Don't rely on the default `ROOT_URL` (`http://0.0.0.0:8000/`). `0.0.0.0` is a bind address, not a connect address. Always pass `rsrouteUrl`.

## Errors

All errors are plain `Error` instances; check `e.message`.

| When | Message |
|------|---------|
| `rsrouteUrl` missing | `` `rsroute_url` got `None` `` |
| No master key found | `` `master_key` Can't be None. Please pass master_key or set ... `` |
| No tools, or a tool lacks `name`/`invoke` | `Tools can't be Empty` / `Tool must be Langchain StructuredTool` |
| Agent endpoint doesn't end in `/agent` | `` Agent calls can only work with `/agent` end points, ... `` |
| Network error, timeout, abort | `RSRoute request failed (<ErrorName>). Check the server URL, connectivity, and timeout.` |
| Loop limit exceeded | `Agent Called More Tool than max_tool_calls which is set to <N>` |
| Unknown tool requested | `Tool '<name>' not found in mapped tools` |
| Tool call with no arguments | `Model provided no parameters for Tool call.` |

**HTTP 4xx/5xx responses do not throw.** The body is parsed and returned, as in Python. Check it yourself:

```js
const result = await client.invoke("hi");
if (result.error) console.error("Server rejected:", result.error);
```

## Security

- The master key is sent in the JSON **request body**, not an `Authorization` header. Use HTTPS for non-local servers.
- Keep the key in environment variables or an untracked `.env` file.
- `client.requestData` contains the key. Don't log it; use `getParams()`.

## Migrating from Python

- Options are camelCase (`master_key` becomes `masterKey`, `max_tool_calls` becomes `maxToolCalls`, and so on). The wire format is unchanged.
- **Everything is async.** `invoke`, `ainvoke`, `generate`, and custom tool `invoke` methods return Promises, so `await` them.
- **Instances aren't callable.** `client("hi")` becomes `await client.invoke("hi")`.
- Results are plain objects. Use `result.content ?? ""` instead of `result.get("content", "")`.
- Network failures throw as `RSRoute request failed (<ErrorName>)` instead of `requests` exceptions.
- Query wrapping, system prompt handling, the tool loop, and error messages match the Python SDK.

## Development

```bash
npm ci
npm run lint
npm test                              # all tests
npm test -- test/agent-loop.test.js   # one file
```

```text
src/   index.js, urls.js, base.js, gptAgent.js, chatgpt.js
test/  urls, base.unit, contract (exact HTTP body, via nock), agent-loop
```

CI (`.github/workflows/test.yml`) runs lint and tests on every push and PR.

## Known limitations

The tests show the port matches the Python source. They do **not** prove it works against the real server: all network tests use mocks with hand-written responses.

- No real-server integration test yet.
- `ChatGPT` (`src/chatgpt.js`) has no dedicated test.
- The package `exports` map is untested (try `npm pack`, install the tarball, `require("rsroute")`).
- LangChain.js tools are untested; tests use plain `{ name, invoke }` objects.
- The loop assumes `tool_calls[0].name` and `.args`. If the server nests them (for example `tool_calls[0].function.name`), the loop will break.
- Only the first tool call in each response is executed.

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `result.content` is `undefined` | You forgot `await`. |
| `master_key Can't be None` | Pass `masterKey` or set `RSROUTE_TOKEN`. |
| `RSRoute request failed (TypeError)` | Check `rsrouteUrl` and connectivity. |
| `RSRoute request failed (AbortError)` | Timed out. `timeout` is in seconds; raise it. |
| Answer looks like an error but nothing threw | The server returned 4xx/5xx. Inspect `result.error`. |
| `tool_calls` in the result, tools not run | You used `ainvoke`. Use `invoke`. |