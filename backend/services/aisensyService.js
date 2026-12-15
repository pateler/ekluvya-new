import axios from "axios";

export const sendWhatsAppMessage = async ({ phone, userName, source }) => {
  try {
    const payload = {
      apiKey: process.env.AISENSY_API_KEY,
      campaignName: process.env.AISENSY_CAMPAIGN_NAME,
      destination: phone,
      userName: userName,
      
      templateParams: [userName, "Ekluvya", "Ekluvya"],
      source: "new-landing-page form",
      location: {},
    };

    const response = await axios.post(process.env.AISENSY_API_URL, payload, {
      headers: {
        "Content-Type": "application/json",
      },
    });

    return response.data;
  } catch (error) {
    console.error("AiSensy Error:", error.response?.data || error.message);
    throw error;
  }
};
