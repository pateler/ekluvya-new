// services/metaConversionAPI.js
import crypto from "crypto";
import axios from "axios";

class MetaConversionService {
  constructor() {
    this.isEnabled = process.env.META_API_ENABLED || "true";
    this.pixelId = process.env.META_PIXEL_ID || "2916917595329212";
    this.apiVersion = process.env.META_API_VERSION || "v19.0";
    this.baseUrl = `https://graph.facebook.com/${this.apiVersion}/${this.pixelId}/events`;
    this.testEventCode = process.env.META_TEST_EVENT_CODE || "TEST54263";
  }

  // Read at use time: this singleton is built on import, before server.js runs dotenv.config().
  get accessToken() {
    return process.env.META_ACCESS_TOKEN;
  }

  /**
   * Hash data with SHA-256
   */
  hashData(data) {
    if (!data) return null;
    return crypto
      .createHash("sha256")
      .update(data.toString().toLowerCase().trim())
      .digest("hex");
  }

  /**
   * Normalize phone to E.164 format
   */
  normalizePhone(phone) {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, "");
    if (digits.length === 10) {
      return `91${digits}`;
    }
    return digits;
  }

  /**
   * Get or create FBC (Facebook Click ID)
   */
  getFbc(req) {
    try {
      const fbcCookie = req.cookies?._fbc;
      if (fbcCookie) return fbcCookie;

      const fbclid = req.query?.fbclid;
      if (fbclid) {
        const timestamp = Math.floor(Date.now() / 1000);
        const fbc = `fb.1.${timestamp}.${fbclid}`;
        if (req.res) {
          req.res.cookie("_fbc", fbc, {
            domain: process.env.COOKIE_DOMAIN || ".localhost",
            maxAge: 90 * 24 * 60 * 60 * 1000,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
          });
        }
        return fbc;
      }
    } catch (error) {
      console.error("Error getting FBC:", error);
    }
    return null;
  }

  /**
   * Get FBP (Facebook Browser ID)
   */
  getFbp(req) {
    try {
      return req.cookies?._fbp || null;
    } catch (error) {
      console.error("Error getting FBP:", error);
      return null;
    }
  }

  /**
   * Prepare user data with hashing
   */
  prepareUserData(userData, req) {
    console.log("📝 Preparing user data for hashing:", {
      name: userData.name,
      email: userData.email ? "✅" : "❌",
      phone: userData.phone ? "✅" : "❌",
    });

    const hashedUserData = {
      email: this.hashData(userData.email),
      phone: this.hashData(this.normalizePhone(userData.phone)),
      first_name: this.hashData(userData.name?.split(" ")[0]),
      last_name: this.hashData(userData.name?.split(" ").slice(1).join(" ")),
      city: this.hashData(userData.city),
      state: this.hashData(userData.state),
      zip: this.hashData(userData.zip),
      country: this.hashData(userData.country || "IN"),
    };

    Object.keys(hashedUserData).forEach((key) => {
      if (hashedUserData[key] === null || hashedUserData[key] === undefined) {
        delete hashedUserData[key];
      }
    });

    const browserData = {
      client_ip_address:
        req.ip ||
        req.connection?.remoteAddress ||
        req.socket?.remoteAddress ||
        "127.0.0.1",
      client_user_agent: req.headers["user-agent"] || "Mozilla/5.0",
      fbc: this.getFbc(req),
      fbp: this.getFbp(req),
    };

    Object.keys(browserData).forEach((key) => {
      if (browserData[key] === null || browserData[key] === undefined) {
        delete browserData[key];
      }
    });

    const result = { ...hashedUserData, ...browserData };
    console.log("✅ Prepared user data keys:", Object.keys(result));
    return result;
  }

  /**
   * Map form data to Meta event parameters
   */
  mapFormToEvent(formData, req) {
    console.log("📋 Mapping form data to Meta event:", formData);

    const customData = {
      role: formData.role || "Not specified",
      stage: formData.stage || "Not specified",
      challenge: formData.challenge || "Not specified",
      preferred_time: formData.preferredTime || "Not specified",
      value: 0,
      currency: "INR",
      content_name: "Educational Demo Request",
      content_category: "Lead Generation",
      contactSource: "META FORM LEAD",
    };

    const eventData = {
      eventName: "Lead",
      eventTime: Math.floor(Date.now() / 1000),
      eventId: `lead_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      userData: {
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        whatsapp: formData.whatsapp,
      },
      customData,
      eventSourceUrl:
        req.headers.referer || req.originalUrl || "https://ekluvya.guru",
    };

    console.log("✅ Event data prepared:", {
      eventName: eventData.eventName,
      eventId: eventData.eventId,
      userDataKeys: Object.keys(eventData.userData),
    });

    return eventData;
  }

  /**
   * Send event to Meta Conversions API
   */
  async sendEvent(eventData, req) {
    console.log("🚀 Sending event to Meta API...");

    if (!this.isEnabled) {
      console.log(
        "⚠️ Meta Conversions API is disabled (META_API_ENABLED=false)",
      );
      return {
        success: false,
        message: "Meta API disabled",
        eventId: eventData.eventId,
      };
    }

    if (!this.pixelId || !this.accessToken) {
      console.error("❌ Meta API credentials missing:", {
        pixelId: this.pixelId ? "✅" : "❌",
        accessToken: this.accessToken ? "✅" : "❌",
      });
      return {
        success: false,
        error: "Meta API credentials missing",
        eventId: eventData.eventId,
      };
    }

    try {
      const userDataPayload = this.prepareUserData(eventData.userData, req);
      const payload = {
        data: [
          {
            event_name: eventData.eventName,
            event_time: eventData.eventTime,
            event_id: eventData.eventId,
            action_source: "website",
            event_source_url: eventData.eventSourceUrl,
            user_data: userDataPayload,
            custom_data: eventData.customData,
          },
        ],
      };

      if (this.testEventCode && process.env.NODE_ENV !== "production") {
        payload.test_event_code = this.testEventCode;
        console.log("🧪 Test event code added:", this.testEventCode);
      }

      console.log(
        "📤 Sending payload to Meta:",
        JSON.stringify(payload, null, 2),
      );

      const response = await axios.post(this.baseUrl, payload, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      console.log("✅ Meta API Response:", response.data);
      return {
        success: true,
        data: response.data,
        eventId: eventData.eventId,
      };
    } catch (error) {
      console.error("❌ Meta Conversions API Error:", {
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        message: error.message,
      });

      if (error.response?.status === 401) {
        console.error(
          "🔑 Access token is invalid or expired. Please regenerate it in Events Manager.",
        );
      } else if (error.response?.status === 400) {
        console.error(
          "📋 Payload validation error. Check the event structure.",
        );
        console.error("Error details:", error.response?.data);
      }

      return {
        success: false,
        error: error.response?.data || error.message,
        eventId: eventData.eventId,
      };
    }
  }

  /**
   * Main method to process form submission and send to Meta
   */
  async processFormSubmission(formData, req) {
    console.log("🔄 Processing form submission for Meta API...");
    console.log("Form data received:", {
      name: formData.name,
      email: formData.email,
      phone: formData.phone,
      role: formData.role,
      contactSource: formData.contactSource,
    });

    try {
      const eventData = this.mapFormToEvent(formData, req);
      console.log("✅ Event data mapped successfully");

      const result = await this.sendEvent(eventData, req);
      console.log("📊 Meta API result:", result);

      return {
        success: result.success,
        eventId: eventData.eventId,
        metaResponse: result.data,
        error: result.error,
      };
    } catch (error) {
      console.error("❌ Error processing form submission:", error);
      return {
        success: false,
        error: error.message,
      };
    }
  }
}

const metaService = new MetaConversionService();
export default metaService;
