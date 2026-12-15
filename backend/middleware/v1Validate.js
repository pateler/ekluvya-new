// new file. Zod validation for /api/v1 routes, same failure body as /server
// (docs/api-contract.md §0): 400 { error: 'Validation failed', code: 'VALIDATION_FAILED',
// details: { formErrors, fieldErrors, target } }. Parsed values replace the request part, so unknown
// keys are stripped and defaults/transforms apply.

import { sendRsp } from "../lib/response.js";

const respondV1 = (res, error, target) =>
  res.status(400).json({
    error: "Validation failed",
    code: "VALIDATION_FAILED",
    details: { ...error.flatten(), target },
  });

// Old-style routes (/api/*, incl. the Phase 6 feature routes) answer like middleware/validation.js:
// 422 in the sendRsp envelope with the first problem as the message.
const respondLegacy = (res, error) => {
  const issue = error.issues[0];
  const field = issue?.path?.join(".");
  const message = issue ? (field ? `${field}: ${issue.message}` : issue.message) : "Validation failed";
  return sendRsp(res, 422, message);
};

// Express 5 exposes req.query through a getter, so it is replaced as an own property.
const replacePart = (req, target, value) => {
  if (target === "body") {
    req.body = value;
    return;
  }
  Object.defineProperty(req, target, {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  });
};

export const validateBody = (schema) => validate({ body: schema });

// Same as validate(), with the old 422 sendRsp envelope (for /api/* feature routes).
export const validateLegacy = (schemas) => validate(schemas, { legacy: true });

// validate({ params, query, body }): checks in that order and stops at the first invalid part.
export function validate(schemas, { legacy = false } = {}) {
  const targets = ["params", "query", "body"].filter((t) => schemas[t]);
  if (targets.length === 0) throw new Error("validate: at least one schema is required");
  return async (req, res, next) => {
    try {
      const parsed = {};
      for (const target of targets) {
        const result = await schemas[target].safeParseAsync(req[target] ?? {});
        if (!result.success) {
          return legacy ? respondLegacy(res, result.error) : respondV1(res, result.error, target);
        }
        parsed[target] = result.data;
      }
      for (const target of targets) replacePart(req, target, parsed[target]);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
