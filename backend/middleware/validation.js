import { sendRsp } from "../lib/response.js";
import { validateRules } from "../lib/ruleValidator.js";
import compose from "composable-middleware";

export const Validation = (validate) => {
  return compose().use(async (req, res, next) => {
    try {
      // Clients already receive only the first field's message (same as node-input-validator).
      const failure = validateRules(req.body, validate);
      if (failure) return sendRsp(res, 422, failure.message);
      next();
    } catch (error) {
      console.log(error);
      return sendRsp(res, 500, "fetch_failed", {}, error);
    }
    return false;
  });
};
// the niv "unique" extension was never referenced by config/validator.js and was dropped with niv.
