// @ts-check
// DocsToolBridge.mjs: Nuance can't talk to an MCP server, so this does it for
// the persona. It starts docs-mcp, turns its tools into Nuance tool
// definitions for the session token, and runs the calls the page forwards.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { scrubPhoneNumbers } from "./scrubPhoneNumbers.mjs";

// Nuance's cap on one tool result.
const MAX_RESULT_CHARS = 24_000;

const here = path.dirname(fileURLToPath(import.meta.url));

export class DocsToolBridge {
  /** @param {import("@modelcontextprotocol/sdk/client/index.js").Client} client */
  constructor(client) {
    this.client = client;
    /** @type {any[]} */
    this.mcpTools = [];
  }

  /** Starts docs-mcp and reads its tool list (the docs don't change mid-run). */
  static async start() {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(here, "docs-mcp", "server.mjs")],
      // Only what the child needs: the API key stays in this process.
      env: { ...getDefaultEnvironment(), ...(process.env.DOCS_SOURCE ? { DOCS_SOURCE: process.env.DOCS_SOURCE } : {}) },
      stderr: "inherit",
    });
    const client = new Client({ name: "nuance-test-bridge", version: "0.1.0" });
    await client.connect(transport);
    const bridge = new DocsToolBridge(client);
    bridge.mcpTools = (await client.listTools()).tools;
    return bridge;
  }

  /** The tools in the shape Nuance wants under interface_setup.delegation.responses.tools. */
  nuanceTools() {
    return this.mcpTools.map((tool) => {
      // $schema is noise to Nuance and counts against its 16,000-char limit.
      const { $schema, ...parameters } = tool.inputSchema ?? { type: "object" };
      return {
        type: "function",
        name: tool.name,
        description: tool.description ?? "",
        parameters,
        // Nuance uses MCP's annotation hints as-is.
        ...(tool.annotations ? { annotations: tool.annotations } : {}),
      };
    });
  }

  /** @param {string} name */
  has(name) {
    return this.mcpTools.some((t) => t.name === name);
  }

  /**
   * Runs one tool and returns what to pass to sendToolResult.
   * @param {string} name
   * @param {Record<string, unknown>} args
   */
  async call(name, args) {
    const result = await this.client.callTool({ name, arguments: args });
    const content = /** @type {Array<{ type: string, text?: string }>} */ (result.content ?? []);
    let text = content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n\n");
    text = scrubPhoneNumbers(text);
    if (text.length > MAX_RESULT_CHARS) {
      text = text.slice(0, MAX_RESULT_CHARS - 20) + "\n[...cut for length]";
    }
    // Nuance counts anything but an error object as success.
    return result.isError ? { error: { message: text } } : text;
  }

  async close() {
    await this.client.close();
  }
}
