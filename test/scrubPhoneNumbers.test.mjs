// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { scrubPhoneNumbers } from "../scrubPhoneNumbers.mjs";

test("removes common phone formats", () => {
  for (const phone of [
    "(555) 234-5678", "555-234-5678", "555.234.5678", "1-555-234-5678", "5552345678",
    "+1 555 234 5678", "+44 20 7946 0958", "1-800-FLOWERS", "tel:+15552345678",
  ]) {
    assert.equal(scrubPhoneNumbers(`Call ${phone} now`), "Call [phone number removed] now", phone);
  }
});

test("leaves dates, versions and small numbers alone", () => {
  const text = "Version 2026-12-01 (build 4.2.1) supports 120 devices on port 8080.";
  assert.equal(scrubPhoneNumbers(text), text);
});
