// @ts-check
// Starts the real docs MCP server against the fixture, through the bridge.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DocsToolBridge } from "../DocsToolBridge.mjs";

/** @type {DocsToolBridge} */
let bridge;
before(async () => {
  process.env.DOCS_SOURCE = fileURLToPath(new URL("fixtures/llms-full.txt", import.meta.url));
  bridge = await DocsToolBridge.start();
});
after(() => bridge.close());

test("offers the docs tools in Nuance's shape", () => {
  const tools = bridge.nuanceTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["get_document", "search_documentation"]);
  const search = tools.find((t) => t.name === "search_documentation");
  assert.equal(search?.type, "function");
  assert.equal(search?.parameters.type, "object");
  assert.ok(!("$schema" in (search?.parameters ?? {})));
  assert.deepEqual(search?.annotations, { readOnlyHint: true, openWorldHint: false });
});

test("search results come back with phone numbers removed", async () => {
  const output = await bridge.call("search_documentation", { query: "wiring device" });
  assert.equal(typeof output, "string");
  assert.match(String(output), /terminal block A/);
  assert.doesNotMatch(String(output), /234-5678/);
});

test("an unknown passage id comes back as a Nuance error object", async () => {
  const output = await bridge.call("get_document", { id: "s999" });
  assert.deepEqual(output, { error: { message: "No passage with id s999." } });
});
