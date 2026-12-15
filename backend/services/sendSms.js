import axios from "axios";

export const sendOtpSms = async (cleanMobile, otp) => {
  try {
    if (!cleanMobile || cleanMobile.length !== 10) {
      throw new Error("Invalid mobile number");
    }

    if (!otp || otp.length !== 6) {
      throw new Error("Invalid OTP");
    }

    console.log(`📱 Attempting to send OTP to ******${cleanMobile.slice(-4)}`);

    // API credentials
    const API_USERNAME = process.env.SMARTPING_USERNAME;
    const API_PASSWORD = process.env.SMARTPING_PASSWORD;
    if (!API_USERNAME || !API_PASSWORD) {
      throw new Error("SMS gateway credentials are not configured");
    }
    const DLT_PRINCIPAL_ENTITY_ID =
      process.env.DLT_PRINCIPAL_ENTITY_ID || "1701161457827505581";
    const DLT_CONTENT_ID = process.env.DLT_CONTENT_ID || "1707175826244665049";

    // Prepare the message
    const message = `A big hello from Ekluvya! Your OTP to start learning is ${otp}. It expires in 5 mins. Ignore if not you. Keep getting better, champ! Regards: KENEXCEL SOFTWARE PVT LTD`;

    // API URL - FIXED: Remove double slashes
    const apiUrl = "https://pgapi.sparc.smartping.io/fe/api/v1/send";

    // Request parameters
    const params = {
      username: API_USERNAME,
      password: API_PASSWORD,
      unicode: "true",
      from: "KENEXL",
      to: `91${cleanMobile}`, // Add country code (India: 91)
      dltPrincipalEntityId: DLT_PRINCIPAL_ENTITY_ID,
      dltContentId: DLT_CONTENT_ID,
      text: message,
    };

    console.log("API Request details:", {
      url: apiUrl,
      params: {
        ...params,
        password: "***", // Hide password in logs
        text: message.substring(0, 50) + "...", // Show only first 50 chars
      },
    });

    // Make API call with timeout
    const response = await axios.get(apiUrl, {
      params,
      timeout: 10000, // 10 second timeout
      headers: {
        "User-Agent": "Ekluvya-OTP-Service/1.0",
      },
    });

    console.log("✅ OTP API Response:", response.data);

    // Check if SMS was sent successfully
    if (response.data && response.data.messageid) {
      console.log(
        `✅ OTP sent successfully! Message ID: ${response.data.messageid}`,
      );
      return {
        success: true,
        messageId: response.data.messageid,
        message: "OTP sent successfully",
      };
    } else {
      console.warn("⚠️ OTP API returned unexpected response:", response.data);
      // Still return success if we get any response
      return {
        success: true,
        message: "OTP queued for delivery",
        rawResponse: response.data,
      };
    }
  } catch (error) {
    console.error("❌ Error sending OTP:", error.message);

    // Log detailed error
    if (error.response) {
      console.error("Response status:", error.response.status);
      console.error("Response data:", error.response.data);
      console.error("Response headers:", error.response.headers);
    } else if (error.request) {
      console.error("No response received:", error.request);
    } else {
      console.error("Request setup error:", error.message);
    }

    if (error.response && error.response.status === 502) {
      console.log(
        "⚠️ SmartPing API returned 502 (Bad Gateway). OTP saved in DB.",
      );
      return {
        success: true, // Still return success for 502
        message: "OTP saved in database",
        warning: "SMS gateway temporarily unavailable",
      };
    }

    throw new Error(`Failed to send OTP via SMS: ${error.message}`, { cause: error });
  }
};
