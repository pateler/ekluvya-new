"use strict";

// Environment configuration for the application
const env = process.env.NODE_ENV || "development";

// Common configuration across all environments
const commonConfig = {
  // Server Configuration
  port: process.env.PORT || 3000,
  host: process.env.HOST || "localhost",

  // Database Configuration
  db: {
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 27017,
    name: process.env.DB_NAME || "ekluvya_db",
    username: process.env.DB_USERNAME || "",
    password: process.env.DB_PASSWORD || "",
    options: {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      useCreateIndex: true,
      useFindAndModify: false,
      poolSize: 10,
      keepAlive: true,
      keepAliveInitialDelay: 300000,
    },
  },

  // Redis Configuration (for caching and sessions)
  redis: {
    host: process.env.REDIS_HOST || "localhost",
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD || "",
    db: process.env.REDIS_DB || 0,
    ttl: 3600, // Default TTL in seconds
  },

  jwt: {
    // kept as in the old file. If JWT_SECRET is unset, tokens are signed with
    // this public placeholder, so anyone could forge one. STEP 9.2 lists JWT_SECRET as required.
    secret: process.env.JWT_SECRET || "your-jwt-secret-key",
    expiresIn: "30d",
  },

  // Payment Gateway Configuration
  payment: {
    type: process.env.PAYMENT_TYPE || "razorpay", // razorpay, stripe, paypal
    razorpay: {
      keyId: process.env.RAZORPAY_KEY_ID || "",
      keySecret: process.env.RAZORPAY_KEY_SECRET || "",
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
    },
    stripe: {
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "",
      secretKey: process.env.STRIPE_SECRET_KEY || "",
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
    },
    paypal: {
      clientId: process.env.PAYPAL_CLIENT_ID || "",
      clientSecret: process.env.PAYPAL_CLIENT_SECRET || "",
      mode: process.env.PAYPAL_MODE || "sandbox", // sandbox or live
    },
  },

  // Email Configuration
  email: {
    host: process.env.EMAIL_HOST || "smtp.gmail.com",
    port: process.env.EMAIL_PORT || 587,
    secure: process.env.EMAIL_SECURE === "true",
    auth: {
      user: process.env.EMAIL_USER || "",
      pass: process.env.EMAIL_PASS || "",
    },
    from: process.env.EMAIL_FROM || "noreply@ekluvya.com",
    fromName: process.env.EMAIL_FROM_NAME || "Ekluvya Learning",
  },

  // SMS Configuration
  sms: {
    provider: process.env.SMS_PROVIDER || "twilio", // twilio, msg91
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID || "",
      authToken: process.env.TWILIO_AUTH_TOKEN || "",
      fromNumber: process.env.TWILIO_FROM_NUMBER || "",
    },
    msg91: {
      authKey: process.env.MSG91_AUTH_KEY || "",
      senderId: process.env.MSG91_SENDER_ID || "",
      route: process.env.MSG91_ROUTE || "4",
    },
  },

  // Cloud Storage Configuration
  cloudStorage: {
    provider: process.env.CLOUD_STORAGE_PROVIDER || "aws", // aws, gcp, azure
    aws: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
      region: process.env.AWS_REGION || "ap-south-1",
      bucket: process.env.AWS_S3_BUCKET || "ekluvya-content",
      cloudfrontUrl:
        process.env.CDN_URL,
    },
    gcp: {
      projectId: process.env.GCP_PROJECT_ID || "",
      keyFilename: process.env.GCP_KEY_FILENAME || "",
      bucket: process.env.GCP_BUCKET || "",
    },
    azure: {
      connectionString: process.env.AZURE_CONNECTION_STRING || "",
      container: process.env.AZURE_CONTAINER || "",
    },
  },

  // CDN Configuration
  cdn: {
    url: process.env.CDN_URL,
    enabled: process.env.CDN_ENABLED === "true" || true,
  },

  // API Rate Limiting
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: "Too many requests from this IP, please try again later.",
  },

  // CORS Configuration
  cors: {
    allowedOrigins: (
      process.env.ALLOWED_ORIGINS || "http://localhost:3000,https://stg-ott.ekluvya.guru,https://ekluvya.guru,https://www.ekluvya.guru"
    ).split(","),
    allowedMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "Origin",
      "X-Language-Code",
      "Device-Type",
    ],
    credentials: true,
    maxAge: 86400, // 24 hours
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || "info", // debug, info, warn, error
    format: process.env.LOG_FORMAT || "json", // json, simple
    directory: process.env.LOG_DIRECTORY || "logs",
    maxSize: "20m",
    maxFiles: "14d",
  },

  // Cache Configuration
  cache: {
    ttl: 3600, // Default TTL in seconds
    checkPeriod: 600, // Check for expired keys every 10 minutes
    maxKeys: 1000, // Maximum number of keys in cache
  },

  // File Upload Configuration
  upload: {
    maxSize: 100 * 1024 * 1024, // 100MB
    allowedTypes: [
      "image/jpeg",
      "image/png",
      "image/gif",
      "video/mp4",
      "video/mpeg",
      "application/pdf",
    ],
    uploadDir: process.env.UPLOAD_DIR || "uploads",
    tempDir: process.env.TEMP_DIR || "temp",
  },

  // Video Processing Configuration
  videoProcessing: {
    ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
    resolutions: [
      { width: 426, height: 240, bitrate: "400k" },
      { width: 640, height: 360, bitrate: "800k" },
      { width: 854, height: 480, bitrate: "1200k" },
      { width: 1280, height: 720, bitrate: "2500k" },
      { width: 1920, height: 1080, bitrate: "5000k" },
    ],
    hlsSegmentDuration: 10, // seconds
    hlsPlaylistLength: 6, // number of segments in playlist
  },

  // Search Configuration (Elasticsearch)
  search: {
    enabled: process.env.SEARCH_ENABLED === "true" || false,
    elasticsearch: {
      node: process.env.ELASTICSEARCH_NODE || "http://localhost:9200",
      auth: {
        username: process.env.ELASTICSEARCH_USERNAME || "",
        password: process.env.ELASTICSEARCH_PASSWORD || "",
      },
      indexPrefix: "ekluvya_",
    },
  },

  // Analytics Configuration
  analytics: {
    enabled: process.env.ANALYTICS_ENABLED === "true" || true,
    provider: process.env.ANALYTICS_PROVIDER || "mixpanel", // mixpanel, google, custom
    mixpanel: {
      token: process.env.MIXPANEL_TOKEN || "",
    },
    google: {
      trackingId: process.env.GOOGLE_ANALYTICS_ID || "",
    },
  },

  // Notification Configuration
  notifications: {
    webpush: {
      publicKey: process.env.WEBPUSH_PUBLIC_KEY || "",
      privateKey: process.env.WEBPUSH_PRIVATE_KEY || "",
    },
    firebase: {
      projectId: process.env.FIREBASE_PROJECT_ID || "",
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL || "",
      privateKey: process.env.FIREBASE_PRIVATE_KEY || "",
    },
  },

  // Social Login Configuration
  socialLogin: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      callbackURL: process.env.GOOGLE_CALLBACK_URL || "/auth/google/callback",
    },
    facebook: {
      clientId: process.env.FACEBOOK_APP_ID || "",
      clientSecret: process.env.FACEBOOK_APP_SECRET || "",
      callbackURL:
        process.env.FACEBOOK_CALLBACK_URL || "/auth/facebook/callback",
    },
    apple: {
      clientId: process.env.APPLE_CLIENT_ID || "",
      teamId: process.env.APPLE_TEAM_ID || "",
      keyId: process.env.APPLE_KEY_ID || "",
      privateKey: process.env.APPLE_PRIVATE_KEY || "",
      callbackURL: process.env.APPLE_CALLBACK_URL || "/auth/apple/callback",
    },
  },

  // Feature Flags
  features: {
    enableLiveStreaming: process.env.ENABLE_LIVE_STREAMING === "true" || false,
    enableDownloads: process.env.ENABLE_DOWNLOADS === "true" || true,
    enableComments: process.env.ENABLE_COMMENTS === "true" || true,
    enableRatings: process.env.ENABLE_RATINGS === "true" || true,
    enableCertificates: process.env.ENABLE_CERTIFICATES === "true" || true,
    enableTestSeries: process.env.ENABLE_TEST_SERIES === "true" || true,
    enableFreePreview: process.env.ENABLE_FREE_PREVIEW === "true" || true,
  },

  // GST Configuration
  gst: {
    rate: 18, // 18% GST
    enabled: process.env.GST_ENABLED === "true" || true,
    calculateOn: process.env.GST_CALCULATE_ON || "discounted_price", // original_price, discounted_price
  },

  // Referral Program
  referral: {
    enabled: process.env.REFERRAL_ENABLED === "true" || false,
    discountPercentage:
      parseInt(process.env.REFERRAL_DISCOUNT_PERCENTAGE) || 10,
    maxReferrals: parseInt(process.env.MAX_REFERRALS) || 10,
    referralCodeLength: parseInt(process.env.REFERRAL_CODE_LENGTH) || 8,
  },

  // Default Values
  defaults: {
    language: process.env.DEFAULT_LANGUAGE || "en",
    currency: process.env.DEFAULT_CURRENCY || "INR",
    timezone: process.env.DEFAULT_TIMEZONE || "Asia/Kolkata",
    country: process.env.DEFAULT_COUNTRY || "IN",
  },
};

// Development specific configuration
const developmentConfig = {
  ...commonConfig,
  env: "development",
  debug: true,
  logging: {
    ...commonConfig.logging,
    level: "debug",
  },
  rateLimit: {
    ...commonConfig.rateLimit,
    max: 1000, // Higher limit for development
  },
  db: {
    ...commonConfig.db,
    host: process.env.DB_HOST || "localhost",
    options: {
      ...commonConfig.db.options,
      debug: true,
    },
  },
};

// Production specific configuration
const productionConfig = {
  ...commonConfig,
  env: "production",
  debug: false,
  logging: {
    ...commonConfig.logging,
    level: "info",
  },
  rateLimit: {
    ...commonConfig.rateLimit,
    max: 100, // Stricter limit for production
  },
  cdn: {
    ...commonConfig.cdn,
    enabled: true,
  },
};

// Staging specific configuration
const stagingConfig = {
  ...commonConfig,
  env: "staging",
  debug: true,
  logging: {
    ...commonConfig.logging,
    level: "debug",
  },
  rateLimit: {
    ...commonConfig.rateLimit,
    max: 500,
  },
  cdn: {
    ...commonConfig.cdn,
    enabled: true,
  },
};

// Test specific configuration
const testConfig = {
  ...commonConfig,
  env: "test",
  debug: false,
  logging: {
    ...commonConfig.logging,
    level: "error",
  },
  db: {
    ...commonConfig.db,
    name: process.env.DB_NAME || "ekluvya_test_db",
  },
  rateLimit: {
    ...commonConfig.rateLimit,
    max: 10000, // No rate limiting in tests
  },
};

// Export configuration based on environment
const configs = {
  development: developmentConfig,
  production: productionConfig,
  staging: stagingConfig,
  test: testConfig,
};

export default configs[env] || developmentConfig;
