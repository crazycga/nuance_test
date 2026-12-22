// @ts-check
// scrubPhoneNumbers.mjs: Nuance ends the conversation (policy violation) if a
// tool result holds a phone number, even one the persona never says. Support
// docs nearly always have one, so every tool result goes through this.

const PATTERNS = [
  /tel:\S+/gi,
  // International: +44 20 7946 0958, +1 (555) 234-5678
  /\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}/g,
  // North American: (555) 234-5678, 555.234.5678, 1-555-234-5678, 5552345678
  /(?:\b1[\s.-]?)?(?:\(\d{3}\)|\b[2-9]\d{2})[\s.-]?[2-9]\d{2}[\s.-]?\d{4}\b/g,
  // Toll-free words: 1-800-FLOWERS, 888-GET-HELP
  /(?:\b1[\s.-]?)?\b8(?:00|33|44|55|66|77|88)[\s.-][A-Z0-9]{2,4}[\s.-]?[A-Z0-9]{3,4}\b/g,
];

/** @param {string} text */
export function scrubPhoneNumbers(text) {
  let result = text;
  for (const pattern of PATTERNS) {
    result = result.replace(pattern, "[phone number removed]");
  }
  return result;
}
