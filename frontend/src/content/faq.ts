// GENERATED from the old view file pages/FAQ.tsx (audit phase 5): text is verbatim; only decoration (icons, step
// numbers, the old in-page table of contents) was dropped. Typo fixes are listed in TYPO_FIXES (content/verbatim.ts).
export interface FaqItem { question: string; answer: string }
export interface FaqCategory { category: string; items: FaqItem[] }

export const FAQ_HERO = {
  "titleHtml": "Frequently Asked Questions",
  "intro": "Find answers to common questions about Ekluvya and get the most out of your learning experience"
};
export const FAQ_SEO = {
  "title": "Frequently Asked Questions — Ekluvya Help & Support",
  "description": "Answers on accounts, logging in, course access, video playback, subscriptions, payments and security. 26 common questions, answered directly."
};
export const FAQ_DATA: FaqCategory[] = [
  {
    "category": "Getting Started",
    "items": [
      {
        "question": "What is Ekluvya?",
        "answer": "Ekluvya is an online learning platform offering educational videos, courses, assessments, and learning resources for students and lifelong learners."
      },
      {
        "question": "How do I access Ekluvya?",
        "answer": "You can access Ekluvya on multiple platforms: website (ekluvya.guru), Android app (Google Play), iOS app (App Store), Smart TVs (Android TV, LG TV, Samsung TV, Apple TV, Firestick TV), and more. Download the app from your device's app store or visit the website directly."
      },
      {
        "question": "Do I need an account to access content?",
        "answer": "Yes, you need to create an account or sign in using your mobile number (OTP-based) or Gmail account. No password is required—we use secure OTP verification for mobile logins and Google OAuth for Gmail sign‑in."
      }
    ]
  },
  {
    "category": "Account & Login",
    "items": [
      {
        "question": "How do I log in to Ekluvya?",
        "answer": "You can log in using either your registered mobile number (receive OTP) or your Gmail account (Google Sign‑in). Choose your preferred method on the login screen."
      },
      {
        "question": "I didn't receive the OTP on my mobile number. What should I do?",
        "answer": "Wait for a few minutes and check your network connection. Ensure you've entered the correct mobile number. If you still don't receive it, you can request a new OTP. If the issue persists, contact support@ekluvya.guru."
      },
      {
        "question": "Can I use my account on multiple devices?",
        "answer": "Yes, you can log in to your Ekluvya account on multiple devices (phone, tablet, TV, etc.) simultaneously, subject to your subscription plan limits."
      }
    ]
  },
  {
    "category": "Learning Experience",
    "items": [
      {
        "question": "How do I start learning?",
        "answer": "Browse available courses and click on any lesson to begin learning. Your progress is saved automatically."
      },
      {
        "question": "Can I continue from where I left off?",
        "answer": "Yes, Ekluvya automatically saves your progress across all devices, so you can resume seamlessly."
      },
      {
        "question": "How do I search for a course or topic?",
        "answer": "Use the Search bar available on the top of the platform (website) or in the app's navigation."
      },
      {
        "question": "Can I watch videos multiple times?",
        "answer": "Yes, you can rewatch videos anytime during your active subscription period."
      },
      {
        "question": "Will I receive a course completion certificate?",
        "answer": "Certificates are available for eligible courses after you meet all completion requirements (e.g., watching all videos and passing assessments)."
      }
    ]
  },
  {
    "category": "Video & Technical Issues",
    "items": [
      {
        "question": "Videos are not playing. What should I do?",
        "answer": "Refresh the page (website) or restart the app. Check your internet connection, and clear your browser cache or app cache. Ensure you're using the latest version of the app."
      },
      {
        "question": "Why is my video buffering?",
        "answer": "Buffering is usually caused by slow internet speed or network congestion. Try lowering the video quality in the player settings or connect to a stronger network."
      },
      {
        "question": "I can hear audio but cannot see the video.",
        "answer": "Refresh the page or restart the app. Update your browser or app to the latest version. If using a Smart TV, check the HDMI connection or restart the TV."
      },
      {
        "question": "The app keeps crashing. What should I do?",
        "answer": "Update the app to the latest version, restart your device, or reinstall the application. If the problem continues, contact support with details of your device model and OS version."
      },
      {
        "question": "The website or app is loading slowly.",
        "answer": "Check your internet speed, close background applications, and clear cache. For Smart TVs, ensure your TV's firmware is updated and network connection is stable."
      }
    ]
  },
  {
    "category": "Subscription & Payments",
    "items": [
      {
        "question": "How do I subscribe to Ekluvya?",
        "answer": "Select a subscription plan from the pricing page and complete the payment using available methods."
      },
      {
        "question": "What payment methods are supported?",
        "answer": "We support UPI, Credit Cards, Debit Cards, Net Banking, and Digital Wallets."
      },
      {
        "question": "My payment was successful, but access is not activated.",
        "answer": "Log out and log in again. If access is still unavailable, contact support with your transaction ID and payment screenshot."
      },
      {
        "question": "My payment failed. What should I do?",
        "answer": "Check your payment details, account balance, UPI limits, and internet connection before retrying. If the issue persists, try a different payment method."
      },
      {
        "question": "Was I charged twice?",
        "answer": "Contact support@ekluvya.guru with your transaction ID and payment screenshot. We'll investigate and refund any duplicate charges."
      },
      {
        "question": "What happens when my subscription expires?",
        "answer": "Access to premium content will be restricted until you renew your subscription. Free content may still be available."
      }
    ]
  },
  {
    "category": "Support & Security",
    "items": [
      {
        "question": "How do I contact Ekluvya Support?",
        "answer": "You can email us at support@ekluvya.guru. Please include: your registered mobile number or Gmail, device details, screenshots of the issue, error messages, and a brief description of the problem."
      },
      {
        "question": "Is my personal information secure?",
        "answer": "Yes, Ekluvya follows industry‑standard security practices to protect your personal data and learning activity."
      },
      {
        "question": "Do you store my passwords?",
        "answer": "No, we do not use passwords. Your login is secured via OTP (mobile) and Google OAuth (Gmail) – we never store password credentials."
      }
    ]
  }
];
/** The old page's FAQPage JSON-LD, unchanged. */
export const FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "What is Ekluvya?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Ekluvya is an online learning platform offering educational videos, courses, assessments, and learning resources for students and lifelong learners."
      }
    },
    {
      "@type": "Question",
      "name": "How do I access Ekluvya?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "You can access Ekluvya on multiple platforms: website (ekluvya.guru), Android app (Google Play), iOS app (App Store), Smart TVs (Android TV, LG TV, Samsung TV, Apple TV, Firestick TV), and more. Download the app from your device's app store or visit the website directly."
      }
    },
    {
      "@type": "Question",
      "name": "Do I need an account to access content?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes, you need to create an account or sign in using your mobile number (OTP-based) or Gmail account. No password is required—we use secure OTP verification for mobile logins and Google OAuth for Gmail sign‑in."
      }
    },
    {
      "@type": "Question",
      "name": "How do I log in to Ekluvya?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "You can log in using either your registered mobile number (receive OTP) or your Gmail account (Google Sign‑in). Choose your preferred method on the login screen."
      }
    },
    {
      "@type": "Question",
      "name": "I didn't receive the OTP on my mobile number. What should I do?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Wait for a few minutes and check your network connection. Ensure you've entered the correct mobile number. If you still don't receive it, you can request a new OTP. If the issue persists, contact support@ekluvya.guru."
      }
    },
    {
      "@type": "Question",
      "name": "Can I use my account on multiple devices?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes, you can log in to your Ekluvya account on multiple devices (phone, tablet, TV, etc.) simultaneously, subject to your subscription plan limits."
      }
    },
    {
      "@type": "Question",
      "name": "How do I start learning?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Browse available courses and click on any lesson to begin learning. Your progress is saved automatically."
      }
    },
    {
      "@type": "Question",
      "name": "Can I continue from where I left off?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes, Ekluvya automatically saves your progress across all devices, so you can resume seamlessly."
      }
    },
    {
      "@type": "Question",
      "name": "How do I search for a course or topic?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Use the Search bar available on the top of the platform (website) or in the app's navigation."
      }
    },
    {
      "@type": "Question",
      "name": "Can I watch videos multiple times?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes, you can rewatch videos anytime during your active subscription period."
      }
    },
    {
      "@type": "Question",
      "name": "Will I receive a course completion certificate?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Certificates are available for eligible courses after you meet all completion requirements (e.g., watching all videos and passing assessments)."
      }
    },
    {
      "@type": "Question",
      "name": "Videos are not playing. What should I do?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Refresh the page (website) or restart the app. Check your internet connection, and clear your browser cache or app cache. Ensure you're using the latest version of the app."
      }
    },
    {
      "@type": "Question",
      "name": "Why is my video buffering?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Buffering is usually caused by slow internet speed or network congestion. Try lowering the video quality in the player settings or connect to a stronger network."
      }
    },
    {
      "@type": "Question",
      "name": "I can hear audio but cannot see the video.",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Refresh the page or restart the app. Update your browser or app to the latest version. If using a Smart TV, check the HDMI connection or restart the TV."
      }
    },
    {
      "@type": "Question",
      "name": "The app keeps crashing. What should I do?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Update the app to the latest version, restart your device, or reinstall the application. If the problem continues, contact support with details of your device model and OS version."
      }
    },
    {
      "@type": "Question",
      "name": "The website or app is loading slowly.",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Check your internet speed, close background applications, and clear cache. For Smart TVs, ensure your TV's firmware is updated and network connection is stable."
      }
    },
    {
      "@type": "Question",
      "name": "How do I subscribe to Ekluvya?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Select a subscription plan from the pricing page and complete the payment using available methods."
      }
    },
    {
      "@type": "Question",
      "name": "What payment methods are supported?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "We support UPI, Credit Cards, Debit Cards, Net Banking, and Digital Wallets."
      }
    },
    {
      "@type": "Question",
      "name": "My payment was successful, but access is not activated.",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Log out and log in again. If access is still unavailable, contact support with your transaction ID and payment screenshot."
      }
    },
    {
      "@type": "Question",
      "name": "My payment failed. What should I do?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Check your payment details, account balance, UPI limits, and internet connection before retrying. If the issue persists, try a different payment method."
      }
    },
    {
      "@type": "Question",
      "name": "Was I charged twice?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Contact support@ekluvya.guru with your transaction ID and payment screenshot. We'll investigate and refund any duplicate charges."
      }
    },
    {
      "@type": "Question",
      "name": "What happens when my subscription expires?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Access to premium content will be restricted until you renew your subscription. Free content may still be available."
      }
    },
    {
      "@type": "Question",
      "name": "How do I contact Ekluvya Support?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "You can email us at support@ekluvya.guru. Please include: your registered mobile number or Gmail, device details, screenshots of the issue, error messages, and a brief description of the problem."
      }
    },
    {
      "@type": "Question",
      "name": "Is my personal information secure?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes, Ekluvya follows industry‑standard security practices to protect your personal data and learning activity."
      }
    },
    {
      "@type": "Question",
      "name": "Do you store my passwords?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "No, we do not use passwords. Your login is secured via OTP (mobile) and Google OAuth (Gmail) – we never store password credentials."
      }
    }
  ]
};
