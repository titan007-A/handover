const HIDDEN = "[hidden until the deal is paid]";

const PATTERNS = [
  // emails, then the spelled-out kind: "name [at] gmail.com", "name at gmail dot com"
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /[\w.+-]+\s*(?:\(at\)|\[at\])\s*[\w-]+(?:\.[\w-]+)+/gi,
  /[\w.+-]+\s*(?:\(at\)|\[at\]|\sat\s)\s*[\w-]+\s*(?:\(dot\)|\[dot\]|\sdot\s)\s*[a-z]{2,}/gi,
  // links
  /\b(?:https?:\/\/|www\.)\S+/gi,
  /\b[\w-]+\.(?:com|net|org|io|me|gg|co|in|ly|link)\b(?:\/\S*)?/gi,
  // phone numbers: 8+ digits with optional separators
  /(?:\+?\d[\s().-]*){8,}\d/g,
  // messenger names followed by an id
  /\b(?:telegram|tg|whats\s?app|wa|signal|discord|skype|snap(?:chat)?|wechat|line)\b\s*[:\-–]?\s*@?[\w.#-]{3,}/gi,
  // @handles
  /(?<=^|\s)@[\w.]{3,}/g,
];

// Before an order is paid, contact details in chat are masked so the deal stays inside escrow.
export function maskContacts(text: string) {
  let out = text;
  for (const re of PATTERNS) {
    out = out.replace(re, HIDDEN);
  }
  return { text: out, masked: out !== text };
}
