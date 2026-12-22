# nuance_test

A public GitHub project that anyone can clone and point at their own product: a Nuance Labs avatar persona that
answers from an `llms-full.txt` docs file and can escalate to a human. It runs on localhost only.

## Rules

- **Nothing that shows how the owner uses this goes into a tracked file.** That includes product names, prompts,
  people's names, URLs, support contacts, docs locations and keys. Those belong in `.env`, which is git-ignored.
  Tracked files get generic defaults and placeholders instead (`ExampleProduct`, `example.com`). Before any commit,
  check the diff for owner-specific values.
- **Every new setting** goes in three places: `.env.example` (placeholder plus a comment), the README Configuration
  table, and the code. The code needs a generic default, or it fails at startup with a message naming the setting.
- **Never read `.env`.** To add a setting to it, append without reading (`cat >> .env`) and say so. The owner may
  have it open in the editor.
- **Confirm before building.** When the owner asks "how would we…", answer with a design and wait for a go-ahead.
- **Nuance rules that shape the code** (details in `docs/NuanceApi.md`):
  - A phone number in a tool result ends the conversation. Everything sent to Nuance goes through
    `scrubPhoneNumbers`. Data for the user's screen goes in `display`, which never reaches Nuance.
  - Tools must be on the session token. None can be added after the call starts.
- **Where things live:**
  - Escalation behaviour: `escalation.mjs`, and only there.
  - Docs search: `docs-mcp/`.
  - Nuance-specific mapping: `DocsToolBridge.mjs` and `server.mjs`.

## Commands

- `npm test`: unit tests plus an MCP round trip. Free, with no Nuance calls.
- `npm start`: real conversations, billed at $0.10/min against the owner's key. Don't run it without asking.
