import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Readable, pipeline } from "stream";
import { fileURLToPath } from "url";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// key path can come from CLOUDFRONT_PRIVATE_KEY_PATH (keep the key outside the image); default unchanged.
const PRIVATE_KEY_PATH = process.env.CLOUDFRONT_PRIVATE_KEY_PATH || path.join(__dirname, "../lib/private_key.pem");
const KEY_PAIR_ID = process.env.CLOUDFRONT_KEY_PAIR_ID || "K20O6W8XN6QWHN";
const RESOURCE_URL = "https://cdn.ekluvya.guru/tutorix/*";
const COOKIE_EXPIRY_SECONDS = 24 * 60 * 60;
const isProduction = process.env.NODE_ENV === "production";

const OWN_CF_HOST = "cdn.ekluvya.guru";
const S3_HOST = "ekluvyaprod.s3.ap-south-1.amazonaws.com";
const EXTERNAL_PROXY_HOSTS = new Set([
  "d189hloh62edh.cloudfront.net",
  "player.tutoracacademy.com",
  "player.tutorac.org",
  "api.tutorac.org",
  "videos.ratnasagar.com",
  "api.tutoracacademy.com",
]);

// Tutorac's key server and Ahaguru's CloudFront only answer the production site. From a
// local dev origin these hosts are fetched server-side and presented as that site, instead of redirected.
const PARTNER_SITE_ORIGIN = "https://ekluvya.guru";
const PARTNER_ORIGIN_HOSTS = new Set([
  "d189hloh62edh.cloudfront.net",
  "player.tutorac.org",
  "api.tutorac.org",
  "player.tutoracacademy.com",
  "api.tutoracacademy.com",
]);
const needsPartnerOrigin = (req, hostname) => {
  const from = getHostnameFromValue(req.headers.origin || req.headers.referer);
  return (
    PARTNER_ORIGIN_HOSTS.has(hostname) &&
    (from === "localhost" || from === "127.0.0.1")
  );
};

// Domains that can access external CloudFront directly
const DIRECT_ACCESS_DOMAINS = new Set([
  "ott.ekluvya.guru",
  "ekluvya.guru",
  "localhost",
  "127.0.0.1",
]);

const AHAGURU_ALLOWED_ORIGIN =
  process.env.AHAGURU_ALLOWED_ORIGIN || "https://ekluvya.guru";
const EXTERNAL_PROXY_HEADER_OVERRIDES = {
  "d189hloh62edh.cloudfront.net": {
    origin: AHAGURU_ALLOWED_ORIGIN,
    referer: `${AHAGURU_ALLOWED_ORIGIN}/`,
    userAgent: "Mozilla/5.0",
    accept: "*/*",
    acceptEncoding: "gzip, deflate, br",
    cacheControl: "no-cache",
    connection: "keep-alive",
    minimalHeaders: true,
  },
};
const HLS_CONTENT_TYPES = [
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
];

// Proxy targets are checked on the parsed hostname, and again on every redirect
// hop, so neither look-alike hosts nor redirects can reach anything else.
const parseUrl = (value) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};
const isHttpUrl = (url) => url.protocol === "https:" || url.protocol === "http:";
const isOwnCfUrl = (url) => url.protocol === "https:" && url.hostname === OWN_CF_HOST;
const isS3Url = (url) =>
  isHttpUrl(url) && /^[a-z0-9.-]+\.s3\.([a-z0-9-]+\.)?amazonaws\.com$/.test(url.hostname);
const isExternalCdnUrl = (url) =>
  isHttpUrl(url) &&
  (EXTERNAL_PROXY_HOSTS.has(url.hostname) || url.hostname.endsWith(".cloudfront.net"));

const MAX_PROXY_REDIRECTS = 5;
// fetch() that follows redirects itself, refusing any hop the allowlist rejects.
async function fetchAllowed(targetUrl, init, isAllowed) {
  let current = targetUrl;
  for (let hop = 0; hop <= MAX_PROXY_REDIRECTS; hop++) {
    const response = await fetch(current, { ...init, redirect: "manual" });
    const location =
      response.status >= 300 && response.status < 400
        ? response.headers.get("location")
        : null;
    if (!location) return response;
    await response.body?.cancel();
    const next = new URL(location, current);
    if (!isAllowed(next)) throw new Error("Redirect to a disallowed host");
    current = next.toString();
  }
  throw new Error("Too many redirects");
}

const ALLOWED_ORIGINS = [process.env.FRONTEND_URL, process.env.PRODUCTION_URL];
const PRODUCTION_COOKIE_DOMAIN = "ekluvya.guru";

const encode = (value) =>
  value.replace(/\+/g, "-").replace(/=/g, "_").replace(/\//g, "~");

const isAllowedOrigin = (origin) => {
  if (!origin) {
    return true;
  }
  return ALLOWED_ORIGINS.includes(origin);
};

function getHostnameFromValue(value) {
  if (!value) {
    return null;
  }

  try {
    return new URL(value).hostname;
  } catch {
    return value.split(",")[0].trim().split(":")[0];
  }
}

function isProductionHostname(hostname) {
  return (
    !!hostname &&
    (hostname === PRODUCTION_COOKIE_DOMAIN ||
      hostname.endsWith(`.${PRODUCTION_COOKIE_DOMAIN}`))
  );
}

function shouldUseProductionCookies(req) {
  if (isProduction) {
    return true;
  }

  const originHost = getHostnameFromValue(req.headers.origin);
  const forwardedHost = getHostnameFromValue(req.headers["x-forwarded-host"]);
  const hostHeader = getHostnameFromValue(req.headers.host);

  return [originHost, forwardedHost, hostHeader].some(isProductionHostname);
}

function buildPolicy(expiresEpoch) {
  const policy = {
    Statement: [
      {
        Resource: RESOURCE_URL,
        Condition: {
          DateLessThan: { "AWS:EpochTime": expiresEpoch },
        },
      },
    ],
  };

  return JSON.stringify(policy).replace(/\//g, "\\/");
}

function signPolicy(policyStr) {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) {
    throw new Error(`Private key not found at: ${PRIVATE_KEY_PATH}`);
  }

  const privateKey = fs.readFileSync(PRIVATE_KEY_PATH, "utf8");
  const sign = crypto.createSign("RSA-SHA1");
  sign.update(policyStr);
  return sign.sign(privateKey, "base64");
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;

  if (origin && (isAllowedOrigin(origin) || !isProduction)) {
    res.header("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.header("Access-Control-Allow-Origin", "*");
  }

  res.header("Access-Control-Allow-Credentials", "true");
}

function isHlsManifest(targetUrl, contentType = "") {
  const normalizedType = contentType.toLowerCase();
  return (
    targetUrl.toLowerCase().includes(".m3u8") ||
    HLS_CONTENT_TYPES.some((type) => normalizedType.includes(type))
  );
}

function toOwnProxyPath(url) {
  const parsed = new URL(url);
  return `${parsed.pathname.replace(/^\/+/, "")}${parsed.search}`;
}

function toS3ProxyPath(url) {
  const parsed = new URL(url);
  return `${parsed.pathname.replace(/^\/+/, "")}${parsed.search}`;
}

function normalizeOwnProxyPath(rawPath) {
  let normalized = String(rawPath || "").trim();

  if (!normalized) {
    return "";
  }

  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // Keep the original value if decoding fails.
  }

  normalized = normalized.replace(/^"+|"+$/g, "");

  const proxyMarkers = [
    "/api/proxy-cf/",
    "/api/proxy-s3/",
    "/api/proxy-ext-cf/",
  ];

  let lastMarkerIndex = -1;
  let lastMarker = "";
  for (const marker of proxyMarkers) {
    const index = normalized.lastIndexOf(marker);
    if (index > lastMarkerIndex) {
      lastMarkerIndex = index;
      lastMarker = marker;
    }
  }

  if (lastMarkerIndex !== -1) {
    normalized = normalized.slice(lastMarkerIndex + lastMarker.length);
  }

  normalized = normalized
    .replace(/%22/g, "")
    .replace(/"/g, "")
    .replace(/^\/+/, "");

  return normalized;
}

function buildProxyUrlForRequest(req, absoluteUrl) {
  const parsed = new URL(absoluteUrl);

  if (parsed.hostname === OWN_CF_HOST) {
    return `/api/proxy-cf/${toOwnProxyPath(absoluteUrl)}`;
  }

  // ✅ Detect any S3 bucket (not just the default one)
  if (
    parsed.hostname.includes(".s3.") &&
    parsed.hostname.includes("amazonaws.com")
  ) {
    return `/api/proxy-s3/${encodeURIComponent(absoluteUrl)}`;
  }

  if (EXTERNAL_PROXY_HOSTS.has(parsed.hostname)) {
    return `/api/proxy-ext-cf/${encodeURIComponent(absoluteUrl)}`;
  }

  return absoluteUrl;
}

function rewriteManifestBody(manifestText, baseUrl, req) {
  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();

      if (!trimmed) {
        return line;
      }

      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/g, (_, uri) => {
          try {
            const absoluteUrl = new URL(uri, baseUrl).toString();
            return `URI="${buildProxyUrlForRequest(req, absoluteUrl)}"`;
          } catch {
            return `URI="${uri}"`;
          }
        });
      }

      try {
        const absoluteUrl = new URL(trimmed, baseUrl).toString();
        return buildProxyUrlForRequest(req, absoluteUrl);
      } catch {
        return line;
      }
    })
    .join("\n");
}

function copyProxyHeaders(
  req,
  res,
  response,
  { skipContentLength = false } = {},
) {
  applyCorsHeaders(req, res);

  const contentType = response.headers.get("content-type");
  if (contentType) {
    res.setHeader("Content-Type", contentType);
  }

  const cacheControl = response.headers.get("cache-control");
  res.setHeader(
    "Cache-Control",
    isProduction
      ? cacheControl || "public, max-age=600"
      : "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  if (!isProduction) {
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }

  const acceptRanges = response.headers.get("accept-ranges");
  if (acceptRanges) {
    res.setHeader("Accept-Ranges", acceptRanges);
  }

  const contentRange = response.headers.get("content-range");
  if (contentRange) {
    res.setHeader("Content-Range", contentRange);
  }

  if (!skipContentLength) {
    const contentLength = response.headers.get("content-length");
    if (contentLength) {
      res.setHeader("Content-Length", contentLength);
    }
  }
}

async function sendProxyResponse(req, res, response, targetUrl) {
  const contentType = response.headers.get("content-type") || "";
  const shouldRewriteManifest = isHlsManifest(targetUrl, contentType);

  copyProxyHeaders(req, res, response, {
    skipContentLength: shouldRewriteManifest,
  });

  if (shouldRewriteManifest) {
    const manifestText = await response.text();
    const rewrittenManifest = rewriteManifestBody(manifestText, targetUrl, req);
    return res.status(response.status).send(rewrittenManifest);
  }

  res.status(response.status);
  if (!response.body) return res.end();
  // fetch has already decompressed any compressed body, so the upstream length no longer applies.
  if (response.headers.has("content-encoding")) res.removeHeader("Content-Length");
  // Pass segments through as they arrive: buffering held the first byte past the
  // player's 10 s limit. pipeline also stops the S3 download if the player aborts.
  pipeline(Readable.fromWeb(response.body), res, (err) => {
    if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE")
      console.error("[Proxy] Stream error:", err.message);
  });
}

function getSignedCookieHeaderFromRequest(req) {
  const keyPairId = req.cookies["CloudFront-Key-Pair-Id"];
  const policy = req.cookies["CloudFront-Policy"];
  const signature = req.cookies["CloudFront-Signature"];

  if (!keyPairId || !policy || !signature) {
    return null;
  }

  return [
    `CloudFront-Key-Pair-Id=${keyPairId}`,
    `CloudFront-Policy=${policy}`,
    `CloudFront-Signature=${signature}`,
  ].join("; ");
}

function getExternalProxyHeaders(req, targetUrl) {
  const parsed = new URL(targetUrl);
  const headerOverride = EXTERNAL_PROXY_HEADER_OVERRIDES[parsed.hostname];

  // For d189hloh62edh.cloudfront.net - use the actual referer from browser
  if (parsed.hostname === "d189hloh62edh.cloudfront.net") {
    // Get the actual origin/referer from the request
    const requestOrigin = req.headers.origin || req.headers.referer;
    let referer = "https://ekluvya.guru"; // default

    // Use the actual origin from the request if available
    if (requestOrigin) {
      try {
        const originUrl = new URL(requestOrigin);
        referer = `${originUrl.origin}/`;
      } catch (e) {
        // fallback to default
      }
    }

    const headers = {
      Accept: "*/*",
      "Accept-Encoding": "gzip, deflate, br",
      "Accept-Language": "en-US,en;q=0.9",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      Pragma: "no-cache",
      Referer: referer,
      Origin: referer.replace(/\/$/, ""), // Add Origin header as well
      "User-Agent":
        req.headers["user-agent"] ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    };

    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    return headers;
  }

  const defaultUserAgent =
    req.headers["user-agent"] ||
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  const headers = headerOverride?.minimalHeaders
    ? {
        Accept: headerOverride.accept || req.headers.accept || "*/*",
        "Accept-Encoding": headerOverride.acceptEncoding || "gzip, deflate, br",
        "Cache-Control": headerOverride.cacheControl || "no-cache",
        Connection: headerOverride.connection || "keep-alive",
        Referer: headerOverride.referer,
        Origin: headerOverride.origin,
        "User-Agent": headerOverride.userAgent || defaultUserAgent,
      }
    : {
        "User-Agent": defaultUserAgent,
        Accept: req.headers.accept || "*/*",
        "Accept-Language": req.headers["accept-language"] || "en-US,en;q=0.9",
        "Accept-Encoding": "gzip, deflate, br",
        Referer: headerOverride?.referer || `${parsed.origin}/`,
        Connection: "keep-alive",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "cross-site",
      };

  if (req.headers.range) {
    headers.Range = req.headers.range;
  }

  if (headerOverride?.origin && !headerOverride?.minimalHeaders) {
    headers.Origin = headerOverride.origin;
  }

  return headers;
}

function canAccessDirectly(req) {
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = req.headers.host;

  let domain = null;
  if (origin) {
    try {
      domain = new URL(origin).hostname;
    } catch {
      // not a URL: try the next header
    }
  }
  if (!domain && referer) {
    try {
      domain = new URL(referer).hostname;
    } catch {
      // not a URL: try the next header
    }
  }
  if (!domain && host) {
    domain = host.split(":")[0];
  }

  if (!isProduction && (domain === "localhost" || domain === "127.0.0.1")) {
    return true;
  }

  return domain && DIRECT_ACCESS_DOMAINS.has(domain);
}

// CDN cookies only for signed-in users (subscribed or not: free previews need them).
router.get("/get-signed-cookies", protect, async (req, res) => {
  const origin = req.headers.origin;
  const useProductionCookies = shouldUseProductionCookies(req);

  try {
    if (!fs.existsSync(PRIVATE_KEY_PATH)) {
      console.error(`[CF] Private key missing at: ${PRIVATE_KEY_PATH}`);
      return res.status(500).json({
        success: false,
        error: "Private key configuration error",
      });
    }

    const expiresEpoch = Math.floor(Date.now() / 1000) + COOKIE_EXPIRY_SECONDS;
    const policyStr = buildPolicy(expiresEpoch);
    const rawSignature = signPolicy(policyStr);
    const policyBase64 = Buffer.from(policyStr).toString("base64");
    const encodedPolicy = encode(policyBase64);
    const encodedSignature = encode(rawSignature);

    const cookieOptions = {
      path: "/",
      httpOnly: true,
      // SameSite=None cookies must be Secure or browsers drop them; every *.ekluvya.guru site is HTTPS.
      secure: useProductionCookies,
      sameSite: useProductionCookies ? "None" : "Lax",
      maxAge: COOKIE_EXPIRY_SECONDS * 1000,
    };

    if (useProductionCookies) {
      cookieOptions.domain = PRODUCTION_COOKIE_DOMAIN;
    }

    res.cookie("CloudFront-Key-Pair-Id", KEY_PAIR_ID, cookieOptions);
    res.cookie("CloudFront-Policy", encodedPolicy, cookieOptions);
    res.cookie("CloudFront-Signature", encodedSignature, cookieOptions);

    if (origin && isAllowedOrigin(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
    } else if (!origin) {
      res.header("Access-Control-Allow-Origin", "*");
    } else {
      const message = `CORS policy: Origin ${origin} not allowed. Allowed: ${ALLOWED_ORIGINS.join(", ")}`;
      return res.status(403).json({ success: false, error: message });
    }

    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Expose-Headers", "Set-Cookie");

    return res.json({
      success: true,
      message: "Signed cookies generated successfully",
      expires: new Date(expiresEpoch * 1000),
      isProduction: useProductionCookies,
      cookieOptions: {
        domain: cookieOptions.domain || "not set",
        secure: cookieOptions.secure,
        sameSite: cookieOptions.sameSite,
      },
      // Only for the localhost dev fallback; in production the cookies are httpOnly.
      ...(isProduction
        ? {}
        : {
            cookies: {
              "CloudFront-Key-Pair-Id": KEY_PAIR_ID,
              "CloudFront-Policy": encodedPolicy,
              "CloudFront-Signature": encodedSignature,
            },
          }),
    });
  } catch (error) {
    console.error("[CF] Error generating signed cookies:", error.message);
    return res.status(500).json({
      success: false,
      error: "Failed to generate signed cookies",
    });
  }
});

router.use(/\/proxy-cf\/(.*)/, async (req, res) => {
  const cfPath = normalizeOwnProxyPath(req.params[0]);
  const targetUrl = /^https?:\/\//i.test(cfPath)
    ? cfPath
    : `https://${OWN_CF_HOST}/${cfPath}`;
  const parsedTarget = parseUrl(targetUrl);
  if (!parsedTarget || !isOwnCfUrl(parsedTarget)) {
    return res.status(403).end();
  }

  try {
    const requestCookieHeader = getSignedCookieHeaderFromRequest(req);
    // Forward only the caller's own cookies (from get-signed-cookies); the server
    // never signs on a caller's behalf.
    if (!requestCookieHeader) {
      return res.status(401).end();
    }
    const headers = {
      Cookie: requestCookieHeader,
    };

    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    const response = await fetchAllowed(targetUrl, { headers }, isOwnCfUrl);

    if (!response.ok) {
      console.error(`[CF Proxy] ${response.status} for ${targetUrl}`);
      return res.status(response.status).end();
    }

    return await sendProxyResponse(req, res, response, targetUrl);
  } catch (error) {
    console.error("[CF Proxy] Error:", error.message);
    return res.status(502).end();
  }
});

router.use(/\/proxy-ext-cf\/(.*)/, async (req, res) => {
  // Check if this request is from a direct-access domain
  if (canAccessDirectly(req)) {
    let targetUrl;
    try {
      targetUrl = decodeURIComponent(req.params[0]);
      const parsedDirect = parseUrl(targetUrl);
      if (!parsedDirect || !isExternalCdnUrl(parsedDirect)) {
        return res.status(403).json({ error: "Domain not allowed" });
      }
      if (!needsPartnerOrigin(req, parsedDirect.hostname)) {
        const requestOrigin = req.headers.origin;
        if (
          requestOrigin &&
          DIRECT_ACCESS_DOMAINS.has(new URL(requestOrigin).hostname)
        ) {
          res.header("Access-Control-Allow-Origin", requestOrigin);
          res.header("Access-Control-Allow-Credentials", "true");
          res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
          res.header(
            "Access-Control-Expose-Headers",
            "Content-Length, Content-Range",
          );
        }

        // Use 302 redirect - HLS.js will follow this
        return res.redirect(302, targetUrl);
      }
      // Tutorac from local dev: fall through to the server-side proxy below.
    } catch (error) {
      console.error("[Ext-CF Proxy] Error decoding URL:", error.message);
      // Fall through to normal proxy handling
    }
  }

  let encodedUrl = req.params[0];
  let targetUrl;
  try {
    let decoded = decodeURIComponent(encodedUrl);

    if (decoded.match(/^https?:\/\//i)) {
      targetUrl = decoded;
    } else {
      targetUrl = encodedUrl
        .replace(/^https%3A%2F%2F/i, "https://")
        .replace(/^http%3A%2F%2F/i, "http://")
        .replace(/%2F/g, "/")
        .replace(/%3A/g, ":")
        .replace(/%3F/g, "?")
        .replace(/%3D/g, "=")
        .replace(/%26/g, "&")
        .replace(/\+/g, "%2B");
    }

    const parsedTarget = parseUrl(targetUrl);
    if (!parsedTarget) {
      throw new Error("Invalid URL format");
    }

    const hostname = parsedTarget.hostname;
    if (!isExternalCdnUrl(parsedTarget)) {
      return res.status(403).json({
        error: "Domain not allowed",
        domain: hostname,
        allowedDomains: [...EXTERNAL_PROXY_HOSTS],
      });
    }
  } catch (error) {
    console.error(`[Ext-CF Proxy] URL parsing error:`, error.message);
    return res.status(400).json({
      error: "Invalid target URL",
      originalUrl: encodedUrl.substring(0, 200),
    });
  }

  if (!targetUrl || !targetUrl.startsWith("http")) {
    console.error(`[Ext-CF Proxy] Invalid target URL: ${targetUrl}`);
    return res.status(400).json({
      error: "Invalid target URL",
      details: "URL must start with http:// or https://",
    });
  }

  try {
    const proxyHeaders = {
      Accept: req.headers.accept || "*/*",
      "Accept-Encoding": req.headers["accept-encoding"] || "gzip, deflate, br",
      "Accept-Language": req.headers["accept-language"] || "en-US,en;q=0.9",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      Pragma: "no-cache",
      Referer: "https://ekluvya.guru",
      "User-Agent":
        req.headers["user-agent"] ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    };

    if (needsPartnerOrigin(req, new URL(targetUrl).hostname)) {
      proxyHeaders["Origin"] = PARTNER_SITE_ORIGIN;
    } else if (req.headers.origin) {
      proxyHeaders["Origin"] = req.headers.origin;
    }

    if (req.headers.range) {
      proxyHeaders["Range"] = req.headers.range;
    }

    const response = await fetchAllowed(
      targetUrl,
      { headers: proxyHeaders },
      isExternalCdnUrl,
    );

    if (!response.ok) {
      console.error(`[Ext-CF Proxy] ${response.status} for ${targetUrl}`);

      const errorText = await response.text();
      console.error(
        `[Ext-CF Proxy] Error response: ${errorText.slice(0, 300)}`,
      );

      return res.status(response.status).json({
        error: "Upstream rejected request",
        status: response.status,
        statusText: response.statusText,
        targetUrl: targetUrl,
        responsePreview: errorText.slice(0, 300),
      });
    }

    const contentType = response.headers.get("content-type") || "";
    const isManifest =
      targetUrl.toLowerCase().includes(".m3u8") ||
      contentType.includes("application/vnd.apple.mpegurl") ||
      contentType.includes("audio/mpegurl");

    if (isManifest) {
      const manifestText = await response.text();
      const baseUrl = targetUrl.substring(0, targetUrl.lastIndexOf("/") + 1);
      const rewrittenManifest = manifestText
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();

          if (!trimmed) return line;

          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (_, uri) => {
              try {
                let absoluteUrl;
                if (uri.match(/^https?:\/\//i)) {
                  absoluteUrl = uri;
                } else {
                  absoluteUrl = new URL(uri, baseUrl).toString();
                }
                const encodedUrl = encodeURIComponent(absoluteUrl);
                return `URI="/api/proxy-ext-cf/${encodedUrl}"`;
              } catch {
                return `URI="${uri}"`;
              }
            });
          }

          if (
            !trimmed.startsWith("#") &&
            trimmed.length > 0 &&
            !trimmed.match(/^https?:\/\//i)
          ) {
            try {
              const absoluteUrl = new URL(trimmed, baseUrl).toString();
              const encodedUrl = encodeURIComponent(absoluteUrl);
              return `/api/proxy-ext-cf/${encodedUrl}`;
            } catch (error) {
              return line;
            }
          }

          return line;
        })
        .join("\n");

      const requestOrigin = req.headers.origin;
      if (requestOrigin) {
        res.header("Access-Control-Allow-Origin", requestOrigin);
      } else {
        res.header("Access-Control-Allow-Origin", "*");
      }
      res.header("Access-Control-Allow-Credentials", "true");
      res.header(
        "Content-Type",
        contentType || "application/vnd.apple.mpegurl",
      );
      res.header("Cache-Control", "public, max-age=60");

      return res.status(response.status).send(rewrittenManifest);
    }

    const requestOrigin = req.headers.origin;
    if (requestOrigin) {
      res.header("Access-Control-Allow-Origin", requestOrigin);
    } else {
      res.header("Access-Control-Allow-Origin", "*");
    }
    res.header("Access-Control-Allow-Credentials", "true");

    res.status(response.status);
    if (!response.body) return res.end();
    // Stream like the other proxies: buffering held the first byte back until the whole segment arrived.
    pipeline(Readable.fromWeb(response.body), res, (err) => {
      if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE")
        console.error("[Ext-CF Proxy] Stream error:", err.message);
    });
  } catch (error) {
    console.error("[Ext-CF Proxy] Fetch error:", error.message);
    return res.status(502).json({
      error: "Proxy error",
    });
  }
});

router.options(/\/proxy-ext-cf\/(.*)/, (req, res) => {
  const origin = req.headers.origin;

  // Allow both domains
  if (
    origin &&
    (origin.includes("ekluvya.guru") || origin.includes("localhost"))
  ) {
    res.header("Access-Control-Allow-Origin", origin);
  } else {
    res.header("Access-Control-Allow-Origin", "*");
  }

  res.header("Access-Control-Allow-Credentials", "true");
  res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, Authorization, Range, Origin, Referer",
  );
  res.header("Access-Control-Max-Age", "86400");
  res.status(200).end();
});

router.use(/\/proxy-s3\/(.*)/, async (req, res) => {
  const param = req.params[0];
  let targetUrl;

  try {
    const decoded = decodeURIComponent(param);
    // If it's a full URL, use it; otherwise treat as path under default bucket
    if (decoded.match(/^https?:\/\//i)) {
      targetUrl = decoded;
    } else {
      targetUrl = `https://${S3_HOST}/${decoded}`;
    }
  } catch {
    targetUrl = `https://${S3_HOST}/${param}`;
  }

  // Security: ensure it's an S3 URL
  const urlObj = parseUrl(targetUrl);
  if (!urlObj || !isS3Url(urlObj)) {
    return res.status(403).json({ error: "Only S3 URLs are allowed" });
  }

  try {
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;

    const response = await fetchAllowed(targetUrl, { headers }, isS3Url);

    if (!response.ok) {
      console.error(`[S3 Proxy] ${response.status} for ${targetUrl}`);
      return res.status(response.status).end();
    }

    // This function rewrites manifests (if applicable) and applies CORS
    return await sendProxyResponse(req, res, response, targetUrl);
  } catch (error) {
    console.error("[S3 Proxy] Error:", error.message);
    return res.status(502).end();
  }
});

router.options(/\/proxy-cf\/(.*)/, (req, res) => {
  applyCorsHeaders(req, res);
  res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, Authorization, Range",
  );
  res.status(200).end();
});

router.options(/\/proxy-s3\/(.*)/, (req, res) => {
  applyCorsHeaders(req, res);
  res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, Authorization, Range",
  );
  res.status(200).end();
});

router.options("/get-signed-cookies", (req, res) => {
  const origin = req.headers.origin;

  if (origin && isAllowedOrigin(origin)) {
    res.header("Access-Control-Allow-Origin", origin);
  } else if (!origin) {
    res.header("Access-Control-Allow-Origin", "*");
  }

  res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, Authorization, X-Requested-With",
  );
  res.header("Access-Control-Allow-Credentials", "true");
  res.header("Access-Control-Max-Age", "86400");
  res.status(200).end();
});

export default router;
