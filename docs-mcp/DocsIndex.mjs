// @ts-check
// DocsIndex.mjs: splits an llms-full.txt style markdown file into sections
// and searches them with BM25 (MiniSearch).
import { readFile } from "node:fs/promises";
import MiniSearch from "minisearch";

// Big sections get split so one search hit doesn't flood the persona's context.
const MAX_SECTION_CHARS = 3000;

/**
 * @typedef {object} DocsSection
 * @property {string} id
 * @property {string} title  Heading path, e.g. "Devices > Wiring".
 * @property {string} source URL from a "Source:" line under the page title, if any.
 * @property {string} text
 */

/**
 * Reads the docs from a URL or a local path.
 * @param {string} source
 */
export async function loadDocsText(source) {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Couldn't fetch ${source}: ${response.status}`);
    }
    return await response.text();
  }
  return await readFile(source, "utf8");
}

/**
 * Splits markdown on headings (levels 1–3), ignoring '#' lines inside code
 * fences, which are usually shell comments rather than headings.
 * @param {string} markdown
 * @returns {DocsSection[]}
 */
export function splitIntoSections(markdown) {
  /** @type {DocsSection[]} */
  const sections = [];
  /** @type {string[]} */
  const headingPath = [];
  let source = "";
  /** @type {string[]} */
  let lines = [];
  let inFence = false;

  const flush = () => {
    const text = lines.join("\n").trim();
    lines = [];
    if (!text) return;
    const title = headingPath.filter(Boolean).join(" > ") || "(untitled)";
    for (const part of splitLong(text)) {
      sections.push({ id: `s${sections.length + 1}`, title, source, text: part });
    }
  };

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const heading = inFence ? null : /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      headingPath.length = level - 1;
      headingPath[level - 1] = heading[2];
      // A new page starts at level 1, so its source link starts fresh too.
      if (level === 1) source = "";
      continue;
    }
    const sourceLine = /^Source:\s*(\S+)/i.exec(line);
    if (sourceLine && !inFence) {
      source = sourceLine[1];
      continue;
    }
    lines.push(line);
  }
  flush();
  return sections;
}

/**
 * Breaks text over the limit at paragraph boundaries.
 * @param {string} text
 */
function splitLong(text) {
  if (text.length <= MAX_SECTION_CHARS) return [text];
  /** @type {string[]} */
  const parts = [];
  let current = "";
  for (const paragraph of text.split(/\n\s*\n/)) {
    if (current && current.length + paragraph.length > MAX_SECTION_CHARS) {
      parts.push(current.trim());
      current = "";
    }
    current += paragraph + "\n\n";
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export class DocsIndex {
  /** @param {DocsSection[]} sections */
  constructor(sections) {
    /** @type {Map<string, DocsSection>} */
    this.byId = new Map(sections.map((s) => [s.id, s]));
    this.search = new MiniSearch({
      fields: ["title", "text"],
      storeFields: ["id"],
      // Spoken questions are loose, so allow prefixes and small typos.
      searchOptions: { boost: { title: 2 }, prefix: true, fuzzy: 0.2 },
    });
    this.search.addAll(sections);
  }

  /** @param {string} source URL or path of the llms-full.txt file. */
  static async load(source) {
    return new DocsIndex(splitIntoSections(await loadDocsText(source)));
  }

  get size() {
    return this.byId.size;
  }

  /**
   * @param {string} query
   * @param {number} limit
   * @returns {DocsSection[]}
   */
  find(query, limit) {
    return this.search
      .search(query)
      .slice(0, limit)
      .map((hit) => /** @type {DocsSection} */ (this.byId.get(hit.id)));
  }

  /** @param {string} id */
  get(id) {
    return this.byId.get(id);
  }
}
