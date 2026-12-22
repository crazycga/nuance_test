// @ts-check
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { DocsIndex, splitIntoSections } from "../docs-mcp/DocsIndex.mjs";

const fixture = await readFile(new URL("fixtures/llms-full.txt", import.meta.url), "utf8");

test("splits on headings and keeps the heading path and source", () => {
  const sections = splitIntoSections(fixture);
  assert.deepEqual(
    sections.map((s) => s.title),
    ["Getting started", "Getting started > Automation schedules", "Devices > Wiring a device", "Devices > Firmware updates"],
  );
  assert.equal(sections[3].source, "https://example.test/docs/devices");
});

test("ignores '#' lines inside code fences", () => {
  const schedules = splitIntoSections(fixture)[1];
  assert.match(schedules.text, /# not a heading/);
});

test("splits long sections at paragraph breaks", () => {
  const long = "# Big\n\n" + Array.from({ length: 20 }, (_, i) => `Paragraph ${i} ${"x".repeat(300)}`).join("\n\n");
  const sections = splitIntoSections(long);
  assert.ok(sections.length > 1);
  assert.ok(sections.every((s) => s.title === "Big" && s.text.length <= 3000));
});

test("finds the right section for a loose question", () => {
  const index = new DocsIndex(splitIntoSections(fixture));
  assert.equal(index.find("how do I automate my devices on a schedule", 3)[0].title, "Getting started > Automation schedules");
  assert.equal(index.find("wiring", 1)[0].title, "Devices > Wiring a device");
});
