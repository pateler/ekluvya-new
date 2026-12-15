// new file. The old code logs e-mails, phone numbers, tokens and request payloads in
// many places (36k lines). Instead of editing every call, server.js installs this once at startup:
// every console.log/info/warn/error/debug argument is redacted before it is written.
//   e-mail       -> a***@example.com
//   phone (IN)   -> ******1234
//   JWT          -> [jwt]
//   key=value secrets (otp, password, token, authorization, PIN, secret) -> [redacted]
// LOG_REDACTION=false switches it off (local debugging only).
import util from "util";

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
// +91 / 91 / 0 prefixed or bare 10-digit Indian mobile numbers.
const PHONE = /(?<![\d])(?:\+?91[-\s]?|0)?([6-9]\d{5})(\d{4})(?![\d])/g;
const SECRET_PAIR =
  /(["']?(?:otp|password|passwd|pin|token|access_token|refresh_token|authorization|secret|api_key|apikey)["']?\s*[:=]\s*)(["']?)[^"',\s}&]+\2/gi;

export const redact = (text) =>
  String(text)
    .replace(JWT, "[jwt]")
    .replace(SECRET_PAIR, "$1$2[redacted]$2")
    .replace(EMAIL, "$1***@$2")
    .replace(PHONE, "******$2");

const format = (arg) => {
  if (typeof arg === "string") return redact(arg);
  if (arg instanceof Error) {
    const copy = new Error(redact(arg.message));
    copy.name = arg.name;
    copy.stack = arg.stack ? redact(arg.stack) : undefined;
    return copy;
  }
  if (arg === null || typeof arg !== "object") return arg;
  return redact(util.inspect(arg, { depth: 4, breakLength: Infinity }));
};

let installed = false;

export const installLogRedaction = () => {
  if (installed) return;
  if (String(process.env.LOG_REDACTION || "true").toLowerCase() === "false") return;
  installed = true;
  for (const method of ["log", "info", "warn", "error", "debug"]) {
    const original = console[method].bind(console);
    console[method] = (...args) => original(...args.map(format));
  }
};
