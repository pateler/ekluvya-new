// services/leadSquaredService.js
import axios from "axios";

const FIELD_MAP = {
  contactSource: "Source",
  role: "mx_Who_are_you_filling_this_form_as",
  stage: "mx_For_which_academic_stage_or_goal_are_you_enquiring",
  challenge: "mx_What_is_the_biggest_challenge_you_or_your_child_cu",
  preferredTime: "mx_When_would_be_a_good_time_for_us_to_call_you_for_a",
};

class LeadSquaredService {
  // Read when used: this module is imported before dotenv.config() runs.
  get isEnabled() {
    return process.env.LEADSQUARED_ENABLED || "true";
  }
  get accessKey() {
    return process.env.LEADSQUARED_ACCESS_KEY;
  }
  get secretKey() {
    return process.env.LEADSQUARED_SECRET_KEY;
  }
  get baseUrl() {
    return (
      process.env.LEADSQUARED_BASE_URL || "https://api-in21.leadsquared.com/v2"
    );
  }

  async describeFields() {
    const url = `${this.baseUrl}/LeadManagement.svc/Leads.Describe`;
    const params = new URLSearchParams({
      accessKey: this.accessKey,
      secretKey: this.secretKey,
    });
    const fullUrl = `${url}?${params.toString()}`;

    try {
      const response = await axios.get(fullUrl, {
        headers: { Accept: "application/json" },
        timeout: 15000,
      });
      return { success: true, fields: response.data };
    } catch (error) {
      console.error("❌ LeadSquared Describe Fields Error:", {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });
      return {
        success: false,
        error: error.response?.data || error.message,
      };
    }
  }

  /**
   * Create a lead in LeadSquared
   */
  async createLead(leadData) {
    if (!this.isEnabled) {
      console.log("⚠️ LeadSquared API is disabled");
      return {
        success: false,
        message: "LeadSquared API disabled",
        leadId: null,
      };
    }

    if (!this.accessKey || !this.secretKey) {
      console.error("❌ LeadSquared credentials missing");
      return {
        success: false,
        error: "LeadSquared credentials missing",
        leadId: null,
      };
    }

    try {
      const payload = [];

      if (leadData.name) {
        const nameParts = leadData.name.split(" ");
        payload.push({
          Attribute: "FirstName",
          Value: nameParts[0] || leadData.name,
        });
        if (nameParts.length > 1) {
          payload.push({
            Attribute: "LastName",
            Value: nameParts.slice(1).join(" "),
          });
        }
      }

      if (leadData.email) {
        payload.push({
          Attribute: "EmailAddress",
          Value: leadData.email.toLowerCase().trim(),
        });
      }

      if (leadData.phone) {
        payload.push({
          Attribute: "Phone",
          Value: leadData.phone.trim(),
        });
        payload.push({
          Attribute: "Mobile",
          Value: leadData.phone.trim(),
        });
      }

      payload.push({
        Attribute: FIELD_MAP.contactSource,
        Value: leadData.contactSource || "META FORM LEAD",
      });

      if (leadData.role) {
        payload.push({
          Attribute: FIELD_MAP.role,
          Value: leadData.role,
        });
      }

      if (leadData.stage) {
        payload.push({
          Attribute: FIELD_MAP.stage,
          Value: leadData.stage,
        });
      }

      if (leadData.challenge) {
        payload.push({
          Attribute: FIELD_MAP.challenge,
          Value: leadData.challenge,
        });
      }

      if (leadData.preferredTime) {
        payload.push({
          Attribute: FIELD_MAP.preferredTime,
          Value: leadData.preferredTime,
        });
      }

      // Notes field (standard attribute — keep as-is)
      const notes = [];
      if (leadData.role) notes.push(`Role: ${leadData.role}`);
      if (leadData.stage) notes.push(`Stage: ${leadData.stage}`);
      if (leadData.challenge) notes.push(`Challenge: ${leadData.challenge}`);
      if (leadData.preferredTime)
        notes.push(`Preferred Time: ${leadData.preferredTime}`);
      if (leadData.metaEventId)
        notes.push(`Meta Event ID: ${leadData.metaEventId}`);

      if (notes.length > 0) {
        payload.push({
          Attribute: "Notes",
          Value: notes.join(" | "),
        });
      }

      const url = `${this.baseUrl}/LeadManagement.svc/Lead.Create`;
      const params = new URLSearchParams({
        accessKey: this.accessKey,
        secretKey: this.secretKey,
      });
      const fullUrl = `${url}?${params.toString()}`;

      const response = await axios.post(fullUrl, payload, {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        timeout: 15000,
      });

      console.log("✅ LeadSquared Response:", response.data);

      if (response.data && response.data.Status === "Error") {
        console.error("❌ LeadSquared returned error:", response.data);
        return {
          success: false,
          error:
            response.data.ExceptionMessage ||
            response.data.Message ||
            "Unknown error",
          leadId: null,
        };
      }

      const leadId =
        response.data?.Id ||
        response.data?.LeadId ||
        response.data?.Message?.Id ||
        "success";

      return {
        success: true,
        leadId: leadId,
        data: response.data,
      };
    } catch (error) {
      console.error("❌ LeadSquared API Error:", {
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        message: error.message,
      });

      if (error.response?.status === 401) {
        return {
          success: false,
          error:
            "Invalid AccessKey or SecretKey. Please check your LeadSquared credentials.",
          leadId: null,
        };
      }

      if (error.response?.status === 412) {
        console.error(
          "❌ Attribute error: field SchemaName(s) don't exist or don't match.",
        );
        console.error(
          "   Update FIELD_MAP at the top of leadSquaredService.js with the correct SchemaNames — see comment block for how to fetch them via Leads.Describe.",
        );
        return {
          success: false,
          error:
            error.response?.data?.ExceptionMessage ||
            "Custom fields don't exist or names don't match. Check FIELD_MAP.",
          leadId: null,
        };
      }

      return {
        success: false,
        error: error.response?.data || error.message,
        leadId: null,
      };
    }
  }

  /**
   * Update lead in LeadSquared
   */
  async updateLead(leadId, updateData) {
    if (!this.isEnabled || !leadId) {
      return {
        success: false,
        message: "LeadSquared API disabled or no lead ID provided",
      };
    }

    if (!this.accessKey || !this.secretKey) {
      return {
        success: false,
        error: "LeadSquared credentials missing",
      };
    }

    try {
      let payload = updateData;
      if (!Array.isArray(updateData)) {
        payload = Object.entries(updateData).map(([key, value]) => ({
          Attribute: FIELD_MAP[key] || key,
          Value: String(value),
        }));
      }

      const url = `${this.baseUrl}/LeadManagement.svc/Lead.Update?${leadId}`;
      const params = new URLSearchParams({
        accessKey: this.accessKey,
        secretKey: this.secretKey,
      });
      const fullUrl = `${url}?${params.toString()}`;

      const response = await axios.put(fullUrl, payload, {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        timeout: 10000,
      });

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error("❌ LeadSquared Update Error:", {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });

      return {
        success: false,
        error: error.response?.data || error.message,
      };
    }
  }

  /**
   * Get lead by phone from LeadSquared
   */
  async getLead(phone) {
    if (!this.isEnabled || !phone) {
      return {
        success: false,
        message: "LeadSquared API disabled or no phone provided",
      };
    }

    if (!this.accessKey || !this.secretKey) {
      return {
        success: false,
        error: "LeadSquared credentials missing",
      };
    }

    try {
      const url = `${this.baseUrl}/LeadManagement.svc/RetrieveLeadByPhoneNumber?${phone}`;
      const params = new URLSearchParams({
        accessKey: this.accessKey,
        secretKey: this.secretKey,
      });
      const fullUrl = `${url}?${params.toString()}`;

      const response = await axios.get(fullUrl, {
        headers: {
          Accept: "application/json",
        },
        timeout: 10000,
      });

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      if (error.response?.status === 404) {
        return {
          success: false,
          message: "Lead not found in LeadSquared",
        };
      }

      console.error("❌ LeadSquared Get Lead Error:", {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });

      return {
        success: false,
        error: error.response?.data || error.message,
      };
    }
  }

  /**
   * Check if a lead exists by email or phone
   */
  async checkLeadExists(email, phone) {
    try {
      if (phone) {
        const result = await this.getLead(phone);
        if (result.success && result.data) {
          return {
            exists: true,
            leadId: result.data.Id || result.data.LeadId,
            data: result.data,
          };
        }
      }
      return { exists: false };
    } catch (error) {
      console.error("Error checking lead existence:", error);
      return { exists: false, error: error.message };
    }
  }
}

const leadSquaredService = new LeadSquaredService();
export default leadSquaredService;
