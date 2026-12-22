# nuance_test
Exploratory test of the Nuance Labs avatar API, run locally: a support persona that answers from your product's
documentation and can hand the user off to a person. Everything specific to your product lives in `.env`.

This project was a collaborative effort between a software developer and Anthropic's Claude.  All code has been human-reviewed.

## How it fits together

```
browser (page.js) ──token──▶ server.mjs ──POST /session-tokens──▶ Nuance
       │  ▲                     │  (prompt + tools go on the token)
  tool call│ result             │
       ▼  │                     ├──▶ DocsToolBridge ──MCP (stdio)──▶ docs-mcp/server.mjs ──▶ llms-full.txt
  POST /api/tool-call ──────────┤
                                └──▶ escalation.mjs  (escalate_to_human: link on the user's screen)
```

Nuance can't call your server or an MCP server itself: it hands each tool call to the page, the page forwards
it to `server.mjs`, and the result goes back to Nuance through the page.

## Setup

1. Install Node 22 or later, then run `npm install`.
2. Copy `.env.example` to `.env` and fill it in (see Configuration below).
3. `npm start`, open http://localhost:3000, press Start.

## Configuration

All settings live in `.env` in the project folder. It's git-ignored, so your key, prompt and links never get
committed; `.env.example` is the template to copy. Every setting is read at startup, so **restart after any change**.

| Setting | Required | What it is |
|---|---|---|
| `NUANCE_API_KEY` | Yes | Your Nuance API key from https://platform.nuancelabs.ai (starts with `nk_`). Used only by `server.mjs`; it never reaches the browser or the docs server. The server won't start without it. |
| `SYSTEM_PROMPT` | Yes | The persona's prompt: its name, your product, who it's talking to. Wrap it in double quotes to run it over several lines (no double quotes inside). Leave escalation out of it; that's the `ESCALATION_*` settings. The server won't start without it. |
| `DOCS_SOURCE` | No | Where the documentation comes from: a URL (`https://your-site/llms-full.txt`) or a local path. Defaults to `docs-source/llms-full.txt` (the `docs-source/` folder is git-ignored). |
| `TOOL_INSTRUCTIONS` | No | Replaces the default instructions for using the docs tools (see `server.mjs`), e.g. to name what your product covers. The escalation sentence is added after it automatically. |
| `ESCALATION_URL` | No | Where to send people the persona can't help: `https:`, `mailto:` or `tel:`. Not set means no hand-off: the persona just says the docs don't cover it. |
| `ESCALATION_LABEL` | No | Link text for the hand-off (default "Contact support"). |
| `ESCALATION_SUMMARY_PARAM` | No | A query parameter on `ESCALATION_URL` that receives the persona's one-line summary of the problem, so your support form opens prefilled. Web links only. |

Notes:

- **The docs file** should be markdown in the `llms-full.txt` style: one file with every page, split by `#` headings.
  A `Source: <url>` line under a page's `#` title is picked up and shown with search results.
- **Nuance refuses some prompts:** asking for another language, asking the persona to name its AI model,
  or telling it to claim it's human. Nuance also takes a few seconds longer on the first token after a prompt changes,
  while it reviews the prompt.
- **Phone numbers can't go through Nuance:** it ends the conversation if a tool result contains one. They're
  stripped from everything the docs return. A `tel:` escalation link is fine, because the link goes from
  `server.mjs` to the page and Nuance only hears "the link is on the user's screen".
- **401 from Nuance** in the terminal means the API key is wrong or revoked. `Nuance warnings:` lines mean
  Nuance accepted the token but ignored part of it; read them.

## Escalation to a human

The persona has an `escalate_to_human(reason, summary)` tool when `ESCALATION_URL` is set. It confirms with the
user first, then the page shows the link and the persona tells the user it's there. Every escalation is logged
in the terminal with its reason and summary.

To escalate some other way (send an email, open a ticket through an API, request a callback), change `escalate()`
in `escalation.mjs`. It's the only place that knows what escalation does; the rest of the project just routes the
tool call to it and shows whatever link it returns.

## Testing without the avatar

- `npm test` covers the docs splitter and search, the phone-number scrubber, escalation, and an MCP round trip
  against `test/fixtures/llms-full.txt`.
- `.mcp.json` registers the docs server with Claude Code (`product-docs`), so you can ask Claude questions
  through `search_documentation` and see what the persona would get. Claude Code doesn't read `.env`, so set
  `DOCS_SOURCE` in your shell environment before starting it, or it uses `docs-source/llms-full.txt`.

## Files

| File | What it does |
|---|---|
| `server.mjs` | Serves the page, creates session tokens (prompt + tools), routes tool calls. |
| `page.js` | Browser side: call, transcript, tool-call forwarding, showing links. |
| `escalation.mjs` | The hand-off to a human: tool definition, instructions, what happens when it's called. |
| `DocsToolBridge.mjs` | MCP client: maps MCP tools to Nuance tools, runs calls, scrubs and caps results. |
| `scrubPhoneNumbers.mjs` | Removes phone numbers from tool results. |
| `docs-mcp/server.mjs` | MCP server: `search_documentation`, `get_document`. |
| `docs-mcp/DocsIndex.mjs` | Splits llms-full.txt on headings (H1–H3), BM25 search via MiniSearch. |
| `docs/NuanceApi.md` | Notes on the Nuance API. |
| `.env.example` | Template for `.env`. |
