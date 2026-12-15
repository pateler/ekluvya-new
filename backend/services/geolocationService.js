"use strict";
import geoip from "geoip-lite";
import axios from "axios";

// Cache for currency data to reduce API calls
const currencyCache = new Map();
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour

// Get client IP address from request
export const getClientIp = (req) => {
  // Check for forwarded IP headers (when behind proxy/load balancer)
  const forwardedFor = req.headers["x-forwarded-for"];
  if (forwardedFor) {
    const ips = forwardedFor.split(",");
    return ips[0].trim();
  }

  const realIp = req.headers["x-real-ip"];
  if (realIp) return realIp;

  const cloudflareIp = req.headers["cf-connecting-ip"];
  if (cloudflareIp) return cloudflareIp;

  return (
    req.ip ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    "127.0.0.1"
  );
};

// Get geo location data from IP
export const getGeoLocation = async (ip) => {
  try {
    // Check if it's localhost or private IP
    if (
      ip === "::1" ||
      ip === "127.0.0.1" ||
      ip === "0:0:0:0:0:0:0:1" ||
      ip.startsWith("192.168.") ||
      ip.startsWith("10.")
    ) {
      return {
        country: "IN",
        region: "MH",
        city: "Mumbai",
        timezone: "Asia/Kolkata",
        ll: [19.076, 72.8777],
        currency: "INR",
        currency_symbol: "₹",
      };
    }

    // Use geoip-lite for IP geolocation
    const geo = geoip.lookup(ip);

    if (geo && geo.country) {
      // Get currency based on country
      const currency = getCurrencyByCountrySync(geo.country);

      return {
        country: geo.country,
        region: geo.region,
        city: geo.city,
        timezone: geo.timezone,
        ll: geo.ll,
        currency: currency.code,
        currency_symbol: currency.symbol,
        currency_rate: currency.rate,
      };
    }

    // Default to India if geo lookup fails
    return getDefaultLocation();
  } catch (error) {
    console.error("Error getting geo location:", error);
    return getDefaultLocation();
  }
};

// Get currency based on country code (synchronous version)
const getCurrencyByCountrySync = (countryCode) => {
  const currencyMap = {
    IN: { code: "INR", symbol: "₹", rate: 1 },
    US: { code: "USD", symbol: "$", rate: 0.012 },
    GB: { code: "GBP", symbol: "£", rate: 0.0095 },
    AE: { code: "AED", symbol: "د.إ", rate: 0.044 },
    SA: { code: "SAR", symbol: "﷼", rate: 0.045 },
    QA: { code: "QAR", symbol: "﷼", rate: 0.044 },
    KW: { code: "KWD", symbol: "د.ك", rate: 0.0037 },
    OM: { code: "OMR", symbol: "﷼", rate: 0.0046 },
    BH: { code: "BHD", symbol: ".د.ب", rate: 0.0045 },
    SG: { code: "SGD", symbol: "S$", rate: 0.016 },
    MY: { code: "MYR", symbol: "RM", rate: 0.053 },
    CA: { code: "CAD", symbol: "C$", rate: 0.016 },
    AU: { code: "AUD", symbol: "A$", rate: 0.018 },
    EU: { code: "EUR", symbol: "€", rate: 0.011 },
    JP: { code: "JPY", symbol: "¥", rate: 1.8 },
    CN: { code: "CNY", symbol: "¥", rate: 0.086 },
    LK: { code: "LKR", symbol: "Rs", rate: 3.6 },
    BD: { code: "BDT", symbol: "৳", rate: 1.32 },
    PK: { code: "PKR", symbol: "Rs", rate: 3.35 },
    NP: { code: "NPR", symbol: "Rs", rate: 1.6 },
    AF: { code: "AFN", symbol: "؋", rate: 0.86 },
  };

  return currencyMap[countryCode] || currencyMap["IN"];
};

// Get currency data (simplified version without database)
export const getCurrencyData = async (ipData) => {
  try {
    const userCurrency = ipData?.currency || "INR";

    return {
      code: userCurrency,
      symbol: userCurrency === "INR" ? "₹" : userCurrency === "USD" ? "$" : "₹",
      rate: 1,
      is_default: userCurrency === "INR",
    };
  } catch (error) {
    console.error("Error getting currency data:", error);
    return {
      code: "INR",
      symbol: "₹",
      rate: 1,
      is_default: true,
    };
  }
};

// Get IP data including geolocation and currency
export const getIpData = async (req) => {
  try {
    const ip = getClientIp(req);
    const geoData = await getGeoLocation(ip);

    // Get currency data
    const currencyData = await getCurrencyData(geoData);

    return {
      ip,
      ...geoData,
      currency: currencyData.code,
      currency_symbol: currencyData.symbol,
      currency_rate: currencyData.rate,
    };
  } catch (error) {
    console.error("Error getting IP data:", error);
    return getDefaultIpData();
  }
};

// Get default location for fallback
const getDefaultLocation = () => {
  return {
    country: "IN",
    region: "MH",
    city: "Mumbai",
    timezone: "Asia/Kolkata",
    ll: [19.076, 72.8777],
    currency: "INR",
    currency_symbol: "₹",
    currency_rate: 1,
  };
};

const getDefaultIpData = () => {
  return {
    ip: "0.0.0.0",
    country: "IN",
    region: "MH",
    city: "Mumbai",
    timezone: "Asia/Kolkata",
    ll: [19.076, 72.8777],
    currency: "INR",
    currency_symbol: "₹",
    currency_rate: 1,
  };
};

// Get country restrictions for content (simplified)
// No country restrictions are configured: every country is allowed.
export const getCountryRestrictions = async (_countryCode) => {
  return null;
};

// Check if IP is allowed to access content
// No IP rules are configured: always allowed.
export const isIpAllowed = async (_req, _contentType = "all") => true;

// Format price based on currency
export const formatPrice = (amount, currencyData) => {
  const { symbol, code } = currencyData;
  const formattedAmount = amount.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

  return `${symbol}${formattedAmount}`;
};

// Convert price between currencies
export const convertPrice = async (amount, fromCurrency, toCurrency) => {
  try {
    if (fromCurrency === toCurrency) return amount;
    return amount;
  } catch (error) {
    console.error("Error converting price:", error);
    return amount;
  }
};

// Get exchange rate for currency conversion (simplified)
export const getExchangeRate = async (fromCurrency, toCurrency) => {
  try {
    if (fromCurrency === toCurrency) return 1;
    return 1;
  } catch (error) {
    console.error("Error fetching exchange rate:", error);
    return 1;
  }
};

// Get currency based on country code (async version for compatibility)
export const getCurrencyByCountry = async (countryCode) => {
  return getCurrencyByCountrySync(countryCode);
};
