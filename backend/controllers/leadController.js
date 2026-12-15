// controllers/leadController.js
import Lead from "../models/Lead.js";
import { sendWhatsAppMessage } from "../services/aisensyService.js";
import metaService from "../services/metaConversionService.js";
import leadSquaredService from "../services/leadSquaredService.js";

/**
 * Create a new lead from the Meta Form
 */
export const createLead = async (req, res) => {
  try {
    console.log("📥 Received lead creation request");

    const {
      name,
      phone,
      email,
      role,
      stage,
      challenge,
      preferredTime,
      whatsapp,
      contactSource = "META FORM LEAD",
    } = req.body;

    if (!name || !phone) {
      return res.status(400).json({
        success: false,
        message: "Name and phone are required fields",
      });
    }

    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number. Must be 10 digits starting with 6-9",
      });
    }

    if (
      email &&
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email format",
      });
    }

    console.log("📝 Creating lead in MongoDB...");
    const newLead = await Lead.create({
      name,
      phone,
      email,
      role,
      stage,
      challenge,
      preferredTime,
      whatsapp,
      contactSource: contactSource || "META FORM LEAD",
    });
    console.log("✅ Lead created in MongoDB:", newLead._id);

    console.log("🔄 Calling Meta Conversions API...");
    let metaResult = { success: false, error: "Not called" };
    try {
      metaResult = await metaService.processFormSubmission(
        {
          name,
          phone,
          email,
          role,
          stage,
          challenge,
          preferredTime,
          whatsapp,
          contactSource: contactSource || "META FORM LEAD",
        },
        req,
      );

      if (metaResult.success) {
        newLead.metaEventId = metaResult.eventId;
        newLead.metaResponse = metaResult.metaResponse;
        await newLead.save();
        console.log("✅ Meta tracking successful:", metaResult.eventId);
      } else {
        console.error("❌ Meta tracking failed:", metaResult.error);
        newLead.metaResponse = { error: metaResult.error };
        await newLead.save();
      }
    } catch (metaError) {
      console.error("❌ Meta tracking exception:", metaError);
      newLead.metaResponse = { error: metaError.message };
      await newLead.save();
    }

    console.log("🔄 Sending to LeadSquared...");
    let leadSquaredResult = { success: false, error: "Not called" };
    try {
      leadSquaredResult = await leadSquaredService.createLead({
        name,
        phone,
        email,
        role,
        stage,
        challenge,
        preferredTime,
        whatsapp,
        contactSource: contactSource || "META FORM LEAD",
        metaEventId: metaResult.success ? metaResult.eventId : null,
      });

      if (leadSquaredResult.success) {
        newLead.leadSquaredId = leadSquaredResult.leadId;
        newLead.leadSquaredResponse = leadSquaredResult.data;
        await newLead.save();
        console.log("✅ LeadSquared successful:", leadSquaredResult.leadId);
      } else {
        console.error("❌ LeadSquared failed:", leadSquaredResult.error);
        newLead.leadSquaredResponse = { error: leadSquaredResult.error };
        await newLead.save();
      }
    } catch (leadError) {
      console.error("❌ LeadSquared exception:", leadError);
      newLead.leadSquaredResponse = { error: leadError.message };
      await newLead.save();
    }

    console.log("🔄 Sending WhatsApp...");
    let whatsappResult = null;
    try {
      whatsappResult = await sendWhatsAppMessage({
        phone,
        userName: name,
        templateParams: [name, name, name],
        contactSource: contactSource || "META FORM LEAD",
      });

      newLead.whatsappSent = true;
      newLead.whatsappResponse = whatsappResult;
      await newLead.save();
      console.log("✅ WhatsApp sent successfully");
    } catch (whatsappError) {
      console.error("❌ WhatsApp sending failed:", whatsappError.message);
      newLead.whatsappResponse = { error: whatsappError.message };
      await newLead.save();
    }

    const responseData = {
      success: true,
      message: "Lead created successfully",
      data: {
        leadId: newLead._id,
        metaEventId: metaResult.success ? metaResult.eventId : null,
        leadSquaredId: leadSquaredResult.success
          ? leadSquaredResult.leadId
          : null,
        whatsappSent: newLead.whatsappSent,
      },
    };

    res.status(201).json(responseData);
  } catch (error) {
    console.error("❌ Create Lead Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create lead",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

/**
 * Get all leads (Admin only)
 */
export const getAllLeads = async (req, res) => {
  try {
    const leads = await Lead.find().sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: leads.length,
      data: leads,
    });
  } catch (error) {
    console.error("Get All Leads Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch leads",
    });
  }
};

/**
 * Get lead by ID
 */
export const getLeadById = async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found",
      });
    }

    res.status(200).json({
      success: true,
      data: lead,
    });
  } catch (error) {
    console.error("Get Lead By ID Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch lead",
    });
  }
};

/**
 * Get leads by phone number
 */
export const getLeadByPhone = async (req, res) => {
  try {
    const { phone } = req.params;

    const leads = await Lead.find({ phone }).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: leads.length,
      data: leads,
    });
  } catch (error) {
    console.error("Get Lead By Phone Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch leads",
    });
  }
};

/**
 * Update lead
 */
export const updateLead = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const lead = await Lead.findByIdAndUpdate(
      id,
      { ...updateData, updatedAt: new Date() },
      { new: true, runValidators: true },
    );

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found",
      });
    }

    res.status(200).json({
      success: true,
      data: lead,
    });
  } catch (error) {
    console.error("Update Lead Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update lead",
    });
  }
};

/**
 * Delete lead
 */
export const deleteLead = async (req, res) => {
  try {
    const { id } = req.params;

    const lead = await Lead.findByIdAndDelete(id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Lead deleted successfully",
    });
  } catch (error) {
    console.error("Delete Lead Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete lead",
    });
  }
};
