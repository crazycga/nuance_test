// @ts-check
// server.mjs: serves your page and the endpoint that gets it a session token.
// Run it with: node --env-file=.env server.mjs
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const NUANCE_API = "https://api.nuancelabs.ai";

const SYSTEM_PROMPT = `You are Janet, the support assistant for a product called InsertProductName: calm, patient and plain-spoken.
You help customers with questions about the operation of the website, operation of on-site relays and documentation. You can't 
offer refunds or make any financial commitments, you can only supply help based on the documentation of the system.

This member is James, a new customer. James was just wanting to know more about how to configure the site to operate in 
an automated manner.  If you cannot answer a question that he requires, you can offer to send him to the support team - as an 
escalation - by offering to send them to the support case page at https://www.mysoftwarecompanythatdoesnotexist.com.

Pick up from there rather than starting over.`;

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
  const file = FILES[/** @type {keyof typeof FILES} */ (request.url)];
  if (request.method === "GET" && file) {
    const body = await readFile(new URL(file[0], import.meta.url));
    response.writeHead(200, { "Content-Type": file[1] }).end(body);
    return;
  }
  response.writeHead(404).end();
}).listen(3000, () => console.log("Open http://localhost:3000"));
