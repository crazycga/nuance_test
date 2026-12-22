// @ts-check
// server.mjs: serves your page and the endpoint that gets it a session token.
// Run it with: node --env-file=.env server.mjs
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { DocsToolBridge } from "./DocsToolBridge.mjs";
import {
  ESCALATION_TOOL_NAME,
  escalate,
  escalationInstructions,
  escalationTool,
  readEscalationSettings,
} from "./escalation.mjs";

const NUANCE_API = "https://api.nuancelabs.ai";

// Without a key every conversation fails with a 401, so say so up front.
if (!process.env.NUANCE_API_KEY?.trim()) {
  console.error("NUANCE_API_KEY is missing from .env; see .env.example.");
  process.exit(1);
}

// The persona's prompt comes from .env so each person can set up their own
// product and persona without touching the code (or committing it).
const SYSTEM_PROMPT = process.env.SYSTEM_PROMPT?.trim();
if (!SYSTEM_PROMPT) {
  // Without one Nuance falls back to its default persona, which isn't what
  // anyone running this wants, so stop here with a clear message.
  console.error("SYSTEM_PROMPT is missing from .env; see .env.example.");
  process.exit(1);
}

// How the persona should use the docs tools. Nuance takes this under the
// delegation settings, separate from the prompt. .env can replace it with
// wording for a particular product.
const DOCS_INSTRUCTIONS =
  process.env.TOOL_INSTRUCTIONS?.trim() ||
  `Use search_documentation for every question about the product, then answer only from the passages it returns,
in a sentence or two of plain speech. If a passage looks cut off, use get_document with its id. If nothing relevant
comes back, try once more with different keywords; if that fails too, say the documentation doesn't cover it.`;

// Null when ESCALATION_URL isn't set: the persona then has no way to hand off.
const escalation = readEscalationSettings(process.env);
const TOOL_INSTRUCTIONS = escalation
  ? `${DOCS_INSTRUCTIONS}\n${escalationInstructions}`
  : DOCS_INSTRUCTIONS;
console.log(escalation ? `Escalation: ${escalation.label}` : "Escalation: off (no ESCALATION_URL)");

const docsTools = await DocsToolBridge.start();
const TOOLS = [...docsTools.nuanceTools(), ...(escalation ? [escalationTool] : [])];

/**
 * Who is asking. Every visitor counts as the same person here, so anyone who
 * can open this page can start conversations on your account. Before you put
 * this anywhere public, return the id of the user your own sign-in found, and
 * null when nobody is signed in.
 * @param {import("node:http").IncomingMessage} _request
 * @returns {string | null}
 */
function currentUserId(_request) {
  return "github-test-user";
}

/**
 * Asks Nuance for a session token with your API key.
 * @param {string} userId
 */
async function sessionToken(userId) {
  const response = await fetch(`${NUANCE_API}/session-tokens`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.NUANCE_API_KEY}`,
      "Content-Type": "application/json",
    },
    // Your id for the person, so a policy pause stops them, not your account.
    // The prompt goes inside personality; a top-level system_prompt is ignored
    // and the session quietly falls back to the default persona.
    body: JSON.stringify({
      end_user_id: userId,
      personality: { system_prompt: SYSTEM_PROMPT },
      // Tools must be here: Nuance can't add any once the call starts.
      interface_setup: {
        delegation: {
          type: "responses",
          responses: {
            // Required by Nuance: any non-empty name.
            model: "default",
            instructions: TOOL_INSTRUCTIONS,
            tools: TOOLS,
          },
        },
        runtime_tools: { end_call: true },
      },
    }),
  });
  if (!response.ok) {
    // Shown in your terminal: 401 means the API key is wrong or revoked.
    throw new Error(
      `Nuance answered ${response.status}: ${await response.text()}`,
    );
  }
  const result = await response.json();
  // Nuance accepts some mistakes with a 201 and only says so here, so print
  // anything it flags.
  if (Array.isArray(result.warnings) && result.warnings.length > 0) {
    console.warn("Nuance warnings:", JSON.stringify(result.warnings, null, 2));
  }
  return result.token;
}

/**
 * Reads a small JSON request body.
 * @param {import("node:http").IncomingMessage} request
 */
async function readJson(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return JSON.parse(body || "{}");
}

const FILES = {
  "/": ["index.html", "text/html"],
  "/page.js": ["page.js", "text/javascript"],
};

createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/api/nuance-token") {
    const userId = currentUserId(request);
    if (!userId) {
      response.writeHead(401).end("Sign in to start a conversation");
      return;
    }
    try {
      const token = await sessionToken(userId);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ token }));
    } catch (error) {
      console.error(error);
      response.writeHead(502).end("Couldn't start a conversation");
    }
    return;
  }
  // The page forwards each tool call the persona makes; the result goes back
  // to Nuance through the page's sendToolResult.
  if (request.method === "POST" && request.url === "/api/tool-call") {
    if (!currentUserId(request)) {
      response.writeHead(401).end("Sign in first");
      return;
    }
    // output goes back to Nuance; display (optional) is shown on the page only.
    /** @type {{ output: unknown, display?: unknown }} */
    let result;
    try {
      const { name, arguments: args } = await readJson(request);
      console.log(`tool ${name}`, JSON.stringify(args));
      if (name === ESCALATION_TOOL_NAME && escalation) {
        result = escalate(escalation, args ?? {});
      } else if (docsTools.has(name)) {
        result = { output: await docsTools.call(name, args ?? {}) };
      } else {
        result = { output: { error: { message: `No tool called ${name}` } } };
      }
    } catch (error) {
      console.error(error);
      result = { output: { error: { message: "The tool failed." } } };
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(result));
    return;
  }
  const file = FILES[/** @type {keyof typeof FILES} */ (request.url)];
  if (request.method === "GET" && file) {
    const body = await readFile(new URL(file[0], import.meta.url));
    response.writeHead(200, { "Content-Type": file[1] }).end(body);
    return;
  }
  response.writeHead(404).end();
}).listen(3000, () => console.log("Open http://localhost:3000"));
