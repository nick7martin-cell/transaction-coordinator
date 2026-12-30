import type { OpeningEmailDraft } from "@/lib/gmail/draft-email";

/**
 * Zoho uses the same endpoint to save drafts and to send email. A request
 * without mode "draft" is sent immediately, so this is the only place that
 * builds a message request and the mode is fixed.
 */
export type ZohoDraftPayload = {
  readonly mode: "draft";
  fromAddress: string;
  toAddress: string;
  ccAddress?: string;
  subject: string;
  content: string;
  mailFormat: "html";
  encoding: "UTF-8";
};

const ALLOWED_KEYS = new Set([
  "mode",
  "fromAddress",
  "toAddress",
  "ccAddress",
  "subject",
  "content",
  "mailFormat",
  "encoding",
]);

const EMAIL_RE = /[^\s<>,;:"'()[\]]+@[^\s<>,;:"'()[\]]+\.[^\s<>,;:"'()[\].]+/g;

/** Pulls clean addresses out of free-text contact fields such as "Pat <pat@x.com>; sam@x.com". */
function addresses(values: string[], seen: Set<string>): string[] {
  const out: string[] = [];
  for (const value of values) {
    for (const email of value.match(EMAIL_RE) ?? []) {
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(email);
    }
  }
  return out;
}

export function buildZohoDraftPayload(
  fromAddress: string,
  draft: OpeningEmailDraft,
  signatureHtml?: string | null
): ZohoDraftPayload {
  const seen = new Set<string>();
  let to = addresses(draft.to, seen);
  let cc = addresses(draft.cc, seen);

  // Zoho requires a To address even for drafts.
  if (to.length === 0 && cc.length > 0) {
    to = [cc[0]];
    cc = cc.slice(1);
  }
  if (to.length === 0) {
    throw new Error("Add an email address for at least one contact on this deal first.");
  }

  const signature = signatureHtml?.trim();
  return Object.freeze({
    mode: "draft" as const,
    fromAddress,
    toAddress: to.join(","),
    ...(cc.length > 0 ? { ccAddress: cc.join(",") } : {}),
    subject: draft.subject,
    content: signature ? `${draft.htmlBody}<br>${signature}` : draft.htmlBody,
    mailFormat: "html" as const,
    encoding: "UTF-8" as const,
  });
}

/** Serializes a draft and re-checks the exact bytes that will reach Zoho. */
export function serializeZohoDraft(payload: ZohoDraftPayload): string {
  const body = JSON.stringify(payload);
  const parsed = JSON.parse(body) as Record<string, unknown>;
  if (parsed.mode !== "draft" || Object.keys(parsed).some((k) => !ALLOWED_KEYS.has(k))) {
    throw new Error("Blocked a Zoho request that was not a draft.");
  }
  return body;
}
