// @ts-check
// escalation.mjs: the whole "hand the user to a human" path lives here.
//
// The persona calls the escalate_to_human tool; this module decides what that
// means. Today it puts a link on the user's screen (ESCALATION_URL in .env).
// To escalate some other way (email, ticket API, callback), change escalate()
// below; nothing else in the project knows how escalation works.
import { scrubPhoneNumbers } from "./scrubPhoneNumbers.mjs";

export const ESCALATION_TOOL_NAME = "escalate_to_human";

// Keeps the prefilled URL a sensible length.
const MAX_SUMMARY_CHARS = 500;

/**
 * @typedef {object} EscalationSettings
 * @property {string} label        Link text shown to the user.
 * @property {string} url          Where the link goes (https:, mailto: or tel:).
 * @property {string} summaryParam Query parameter that gets the summary; "" for none.
 */

/**
 * Reads the escalation settings. No ESCALATION_URL means escalation is off:
 * the persona gets no tool and just says the docs don't cover it.
 * @param {NodeJS.ProcessEnv} env
 * @returns {EscalationSettings | null}
 */
export function readEscalationSettings(env) {
  const url = env.ESCALATION_URL?.trim();
  if (!url) return null;
  return {
    label: env.ESCALATION_LABEL?.trim() || "Contact support",
    url,
    summaryParam: env.ESCALATION_SUMMARY_PARAM?.trim() ?? "",
  };
}

/** The tool definition for the session token. */
export const escalationTool = {
  type: "function",
  name: ESCALATION_TOOL_NAME,
  description:
    "Hands the user off to a person on the support team by putting a link on their screen. " +
    "Use it when the documentation doesn't answer their question, or when they ask for a person.",
  parameters: {
    type: "object",
    properties: {
      reason: { type: "string", description: "Why the user needs a person, in a few words." },
      summary: {
        type: "string",
        description: "The user's problem in one or two sentences, written for the support team.",
      },
    },
    required: ["reason", "summary"],
  },
  // The persona checks with the user before handing them off.
  policy: { confirm: true },
};

/** Added to the persona's tool instructions when escalation is on. */
export const escalationInstructions =
  `If the documentation doesn't cover a question after a second search, or the user asks for a person, ` +
  `offer to hand them to the support team with ${ESCALATION_TOOL_NAME}.`;

/**
 * Runs an escalation.
 * output:  what the persona is told (goes to Nuance, so no addresses or phone numbers).
 * display: what the page shows the user (never goes to Nuance).
 * @param {EscalationSettings} settings
 * @param {{ reason?: unknown, summary?: unknown }} args
 */
export function escalate(settings, args) {
  const summary = String(args.summary ?? "").slice(0, MAX_SUMMARY_CHARS);
  let url = settings.url;
  if (settings.summaryParam && summary && /^https?:/i.test(url)) {
    const target = new URL(url);
    target.searchParams.set(settings.summaryParam, summary);
    url = target.toString();
  }
  return {
    output: scrubPhoneNumbers(
      `A "${settings.label}" link is now on the user's screen. Tell them it's there and what it's for; ` +
        `don't read out the address.`,
    ),
    display: { type: "link", label: settings.label, url },
  };
}
