// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { escalate, escalationTool, readEscalationSettings } from "../escalation.mjs";

test("escalation is off without ESCALATION_URL", () => {
  assert.equal(readEscalationSettings({}), null);
  assert.equal(readEscalationSettings({ ESCALATION_URL: "  " }), null);
});

test("label defaults when not set", () => {
  assert.equal(readEscalationSettings({ ESCALATION_URL: "https://example.test/help" })?.label, "Contact support");
});

test("shows the link on the page and keeps the address away from Nuance", () => {
  const settings = { label: "Open a support case", url: "https://example.test/help?src=avatar", summaryParam: "description" };
  const result = escalate(settings, { reason: "not in docs", summary: "Device won't pair" });
  assert.deepEqual(result.display, {
    type: "link",
    label: "Open a support case",
    url: "https://example.test/help?src=avatar&description=Device+won%27t+pair",
  });
  assert.doesNotMatch(result.output, /example\.test/);
});

test("no summary parameter, or a non-web link, leaves the URL alone", () => {
  const plain = escalate({ label: "Help", url: "https://example.test/help", summaryParam: "" }, { summary: "x" });
  assert.equal(plain.display.url, "https://example.test/help");
  const mail = escalate({ label: "Email us", url: "mailto:help@example.test", summaryParam: "body" }, { summary: "x" });
  assert.equal(mail.display.url, "mailto:help@example.test");
});

test("a phone number in the label never reaches Nuance, but still shows on the page", () => {
  const result = escalate({ label: "Call 555-234-5678", url: "tel:5552345678", summaryParam: "" }, { summary: "x" });
  assert.doesNotMatch(result.output, /234-5678/);
  assert.equal(result.display.label, "Call 555-234-5678");
});

test("the persona confirms before escalating", () => {
  assert.deepEqual(escalationTool.policy, { confirm: true });
});
