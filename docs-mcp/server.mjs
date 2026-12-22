// @ts-check
// docs-mcp/server.mjs: an MCP server (stdio) over the product docs.
// server.mjs starts it for the persona; Claude or any other MCP client can
// use it too, which is handy for testing the search without avatar minutes.
// DOCS_SOURCE: URL or path of the llms-full.txt file.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DocsIndex } from "./DocsIndex.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const source =
  process.env.DOCS_SOURCE || path.join(here, "..", "docs-source", "llms-full.txt");

const index = await DocsIndex.load(source);
// stdout carries the MCP protocol, so anything for a human goes to stderr.
console.error(`docs-mcp: ${index.size} sections from ${source}`);

const server = new McpServer({ name: "product-docs", version: "0.1.0" });

server.registerTool(
  "search_documentation",
  {
    description:
      "Searches the product documentation and returns the best-matching passages, " +
      "each with an id and its section title. Use it for any question about how the product works.",
    inputSchema: {
      query: z.string().min(1).describe("Keywords or a short question."),
      limit: z.number().int().min(1).max(8).optional().describe("Passages to return (default 5)."),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ query, limit }) => {
    const hits = index.find(query, limit ?? 5);
    if (hits.length === 0) {
      return { content: [{ type: "text", text: `No documentation matched "${query}".` }] };
    }
    const text = hits
      .map((s) => `[${s.id}] ${s.title}${s.source ? `\nSource: ${s.source}` : ""}\n\n${s.text}`)
      .join("\n\n---\n\n");
    return { content: [{ type: "text", text }] };
  },
);

server.registerTool(
  "get_document",
  {
    description:
      "Returns one documentation passage in full by the id search_documentation gave it, " +
      "plus the passages either side of it, for when a search hit is cut off.",
    inputSchema: { id: z.string().describe("A passage id such as s12.") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ id }) => {
    const section = index.get(id);
    if (!section) {
      return { isError: true, content: [{ type: "text", text: `No passage with id ${id}.` }] };
    }
    // Neighbours give the persona the rest of a section that was split for size.
    const n = Number(id.slice(1));
    const text = [index.get(`s${n - 1}`), section, index.get(`s${n + 1}`)]
      .filter((s) => s && s.title === section.title)
      .map((s) => /** @type {import("./DocsIndex.mjs").DocsSection} */ (s).text)
      .join("\n\n");
    return { content: [{ type: "text", text: `[${id}] ${section.title}\n\n${text}` }] };
  },
);

await server.connect(new StdioServerTransport());
