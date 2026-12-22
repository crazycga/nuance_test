# Nuance Labs API: working notes

Source: https://docs.nuancelabs.ai (read 2026-12-21: how-a-conversation-works, tools, talk, follow, limits,
configure, js-sdk, create-a-session-token). The API changes; re-check the docs when something stops matching.

## Who talks to whom

| Step | Who | What |
|---|---|---|
| 1 | Browser → our server | User presses Start; page asks `/api/nuance-token`. |
| 2 | Our server → Nuance | `POST https://api.nuancelabs.ai/session-tokens` with `Bearer nk_…` key. Body carries `end_user_id`, `personality.system_prompt`, and tools under `interface_setup.delegation`. Returns `st_…` token and `warnings`. |
| 3 | Browser → Nuance | SDK `connect()` calls `POST /conversation` with the token. Persona takes up to ~30 s to get ready. |
| 4 | Browser ↔ Nuance | Media call (mic/camera out, avatar video/voice back) plus an event stream alongside it. |
| 5 | Browser → our server → browser | When the persona calls a tool, the **page** receives it, calls our server, and hands the result back to Nuance. Nuance never calls our server directly (no webhooks). |
| 6 | Our server → Nuance (optional) | End a conversation; fetch the transcript afterwards. |

## Turn-taking

- User speech: `session.input_transcript.delta` …, then `session.input_transcript.done` (full turn).
- Persona reply: `session.output_transcript.delta` + audio, ended by `session.output_audio.done`
  (`reason`: `completed` | `interrupted` | `revised`). That event is the only reliable "finished talking" signal.
- Persona never speaks first: send `response.create` (optional `instructions`, ≤ 2,000 chars) after `avatar-presented`.
- Events sent before `session.started` can be dropped silently.

## Page → persona events

| Event | Use |
|---|---|
| `response.create` | Make the persona speak now. |
| `session.thinking.append` / `session.instructions.append` / `session.commentary.append` | Inject context mid-call (≤ 2,000 chars): background / act on it / tell the user. `while_speaking`: `finish` (default) or `revise`. |
| `response.item.create` | Typed user message (needs delegation type `responses`). Not echoed in transcript events. |
| `session.output_audio.interrupt` | Stop the current reply. |
| `session.floor.hold` / `.release` | Persona stays quiet (1–3,600 s). |
| `session.input_audio.mute` / `.unmute` | Persona hears silence. |
| `session.update` | Switch tools on/off (only tools already on the token). |
| `session.close` | Hang up (SDK `disconnect()`). |

## Tools (the only route to our own data)

- Declared at token creation; **cannot be added mid-conversation**.
- Delegation types: `responses` (persona calls our tools), `client` (default; page decides), `none`.
- Tool = `name`, `description`, `parameters` (JSON Schema), optional `policy` (`confirm`, `safety_resource`),
  `annotations` (`destructiveHint` → one call per user request). Up to 16 active, 128 listed.
  A tool breaking a limit is dropped and named in the token's `warnings`.
- Tool instructions: `interface_setup.delegation.responses.instructions`, ≤ 65,536 chars.
- Body shape (from /configure; the /tools example omits `model`, so send it anyway):

  ```js
  interface_setup: {
    delegation: {
      type: "responses",
      responses: {
        model: "default", // required: any non-empty name
        instructions: "Use search_documentation for any product question…",
        tools: [{ type: "function", name, description, parameters /* JSON Schema */ }],
      },
    },
    runtime_tools: { end_call: true }, // built-ins: stay_quiet (on), end_call, call_time
  }
  ```

  Tools placed anywhere else are ignored and reported in `warnings`.
- Tool limits: name `[A-Za-z0-9_-]` ≤ 64; description ≤ 2,000; parameters ≤ 16,000 chars compact JSON.
- SDK: `conversation.onToolCall(async (call) => conversation.sendToolResult(call.callId, output))`;
  `call` has `name`, `arguments` (parsed), `callId`. Third argument `{ reply: false }` = silent result.
  `conversation.setTools([...])` switches listed tools on/off. Answer every call.
- Output: text, an object (sent as JSON), or text + up to 4 base64 JPEG/PNG data URLs. Max 24,000 chars.
  Errors: `{"error": {"message": "…"}}` or `{"ok": false, "message": "…"}`.
- No native MCP support: Nuance never connects to an MCP server. It only borrows MCP's tool `annotations`.
  Tool code runs in the page (or native app).
- Up to 8 tool rounds per user request; persona has 60 s of its own time (tool time not counted).
- A result is a success unless it's an error object (`{"status":"failed"}` counts as success).

## Gotchas that matter for this project

- **Phone numbers in a tool result end the conversation** (policy violation), even if never spoken.
  Only emergency / national crisis lines are allowed. Strip them from any document text we return.
- Card numbers, CVVs, one-time codes come through as `[redacted]`; an SSN ends the call (`content`).
- Instructions are refused if they ask for another language, ask the persona to name its model, or claim it's human.
- Removed tools can still be called: answer with an error.
- Check the user's identity on every tool request the page forwards to our server.

## Limits and cost

- Token: start within 60 s; one conversation; valid until 300 s after it ends. Token creation has an hourly cap.
- Conversation: 60 min max (`max_session_seconds` can shorten; more → 400 `session_too_long`). Wrap-up warning ~30 s before end.
- $0.10/min, billed per second from when the persona starts. 429 `credits_spent` if < 1 min of balance.
- Concurrency default 1 (409 `concurrency_limit`); 4/8/12 at $10/$250/$500 spend over 30 days.
- 429 `start_limit`, 429 `capacity_unavailable` (`retry_after_seconds`), 503 busy. Nothing is queued.
- AI watermark on video until $250 spend in 30 days.
- `GET https://api.nuancelabs.ai/usage`: money is in millionths of a dollar.

## Session end reasons (`session.closed.reason`)

`close_requested`, `expired`, `content`, `age_check`, `end_call`, `error`, `connection_lost`.
`content` and `age_check` carry a message to show the user.
