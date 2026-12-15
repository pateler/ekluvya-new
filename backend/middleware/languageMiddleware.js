// middleware/languageMiddleware.js
export const languageMiddleware = (req, res, next) => {
  const supportedLanguages = ["en", "hi", "te", "ta", "kn", "ml"];
  let lang = req.headers["x-language-code"] || req.query.lang || "en";

  if (!supportedLanguages.includes(lang)) {
    lang = "en";
  }

  req.headers["x-language-code"] = lang;
  req.language = lang;

  // Simple translation function
  req.trans = (key) => {
    const translations = {
      en: {
        data_fetched: "Data fetched successfully",
        something_went_wrong: "Something went wrong",
        stream_id_required: "Stream ID is required",
        stream_not_found: "Stream not found",
        course_id_required: "Course ID is required",
        course_not_found: "Course not found",
        config_saved: "Configuration saved successfully",
        config_fetched: "Configuration fetched successfully",
        config_not_found: "Configuration not found",
        cache_refreshed: "Cache refreshed successfully",
        fetch_failed: "Failed to fetch data",
      },
      hi: {
        data_fetched: "डेटा सफलतापूर्वक प्राप्त किया गया",
        something_went_wrong: "कुछ गलत हो गया",
        stream_id_required: "स्ट्रीम आईडी आवश्यक है",
        stream_not_found: "स्ट्रीम नहीं मिली",
        course_id_required: "कोर्स आईडी आवश्यक है",
        course_not_found: "कोर्स नहीं मिला",
        config_saved: "कॉन्फ़िगरेशन सफलतापूर्वक सहेजा गया",
        config_fetched: "कॉन्फ़िगरेशन सफलतापूर्वक प्राप्त किया गया",
        config_not_found: "कॉन्फ़िगरेशन नहीं मिला",
        cache_refreshed: "कैश सफलतापूर्वक रीफ्रेश किया गया",
        fetch_failed: "डेटा प्राप्त करने में विफल",
      },
    };

    return translations[lang]?.[key] || translations.en[key] || key;
  };

  next();
};
