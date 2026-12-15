// new file. Wraps the new feature controllers (F1–F17) so they answer in the old
// sendRsp envelope { statusCode, message, status, response, error } like their neighbours.
// A thrown error with a 4xx `statusCode` is shown to the client; anything else is logged and
// answered as a generic 500 (no internals leak).
import { sendRsp } from "./response.js";

export const handle = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (res.headersSent) return undefined;
    return sendRsp(res, 200, out?.message || "success", out?.data ?? {});
  } catch (error) {
    const status = Number(error?.statusCode);
    if (status >= 400 && status < 500) return sendRsp(res, status, error.message, {}, error);
    console.error(`[feature] ${req.method} ${req.baseUrl}${req.route?.path || ""}:`, error);
    return sendRsp(res, 500, "Something went wrong", {}, error);
  }
};

export const httpError = (message, statusCode = 422) => Object.assign(new Error(message), { statusCode });
