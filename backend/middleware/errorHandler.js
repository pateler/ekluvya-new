// new file. Central error handling for server.js.
//   notFound      - same 404 body as the old inline handler ({ success:false, message }).
//   errorHandler  - same 500 body as before for unexpected errors; known client errors keep their
//                   status: invalid JSON (400), body too large (413), CORS refusal (403),
//                   errors that carry a 4xx statusCode / status. Stack traces are never sent.
//                   /api/v1 requests get the /server contract body { error }.
export const notFound = (req, res) => {
  console.log(`404 - Route not found: ${req.method} ${req.path}`);
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.path}` });
};

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  let status = Number(err?.statusCode || err?.status) || 500;
  let message = "Internal server error";
  if (err?.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON body";
  } else if (err?.type === "entity.too.large") {
    status = 413;
    message = "Request body too large";
  } else if (/not allowed by CORS/.test(String(err?.message))) {
    status = 403;
    message = "Origin not allowed";
  } else if (status >= 400 && status < 500) {
    message = err.message || "Bad request";
  } else {
    status = 500;
    console.error("Global error handler:", err);
  }
  if (req.originalUrl.startsWith("/api/v1/") && !req.originalUrl.startsWith("/api/v1/reports")) {
    return res.status(status).json({ error: status === 500 ? "Internal server error" : message });
  }
  return res.status(status).json({
    success: false,
    message,
    error: process.env.NODE_ENV === "development" && status === 500 ? err?.message : undefined,
  });
};
