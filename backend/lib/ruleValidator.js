// new file. Replaces node-input-validator (its file-type/image-size deps carry DoS advisories).
// Supports exactly the rules config/validator.js uses, with niv's semantics and default messages:
// required, sometimes (skip all rules when the field is absent), string, numeric, boolean, email, mongoId, in:a,b.
import mongoose from "mongoose";

const label = (field) => field.replace(/[_.]+/g, " ");
const isAbsent = (v) => v === undefined;
const isEmpty = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RULES = {
  required: (v) => !isEmpty(v) || "The :attribute field is mandatory.",
  string: (v) => typeof v === "string" || "The :attribute must be a string.",
  numeric: (v) => (v !== "" && v !== null && typeof v !== "boolean" && Number.isFinite(Number(v))) || "The :attribute must be a number.",
  boolean: (v) => [true, false, "true", "false", 0, 1, "0", "1"].includes(v) || "The :attribute must be a boolean.",
  email: (v) => (typeof v === "string" && EMAIL.test(v)) || "The :attribute must be a valid email address.",
  mongoId: (v) => (typeof v === "string" && mongoose.Types.ObjectId.isValid(v) && /^[a-f0-9]{24}$/i.test(v)) || "The :attribute is not a valid mongo id.",
  in: (v, args) => args.includes(String(v)) || "The selected :attribute is invalid.",
};

/** Returns null when valid, else { field, message } for the first failing field (niv order = declaration order). */
export function validateRules(body, schema) {
  const data = body && typeof body === "object" ? body : {};
  for (const [field, spec] of Object.entries(schema)) {
    const rules = String(spec).split("|").filter(Boolean);
    const value = data[field];
    if (rules.includes("sometimes") && isAbsent(value)) continue;
    const isRequired = rules.includes("required");
    if (!isRequired && isEmpty(value)) continue;
    for (const rule of rules) {
      if (rule === "sometimes") continue;
      const [name, argStr = ""] = rule.split(":");
      const fn = RULES[name];
      if (!fn) throw new Error(`Unknown validation rule "${name}"`);
      const ok = fn(value, argStr.split(","));
      if (ok !== true) return { field, message: ok.replace(":attribute", label(field)) };
      if (name === "required" && isEmpty(value)) break;
    }
  }
  return null;
}
