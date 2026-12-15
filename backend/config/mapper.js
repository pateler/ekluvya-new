export const MONETIZATION = {
  PAY_PER_VIEW: 1,
  ADS: 2,
  PRICE_ADS: 3,
  COMING_SOON: 4,
  FREE: 5,
  NOT_AVAILABLE: 6,
  RELEIVE: 7,
  INVITE: 8,
};

export const GEO_TYPE = {
  ALL: 1,
  ALLOWED_AREAS: 2,
  BLOCKED_AREAS: 3,
};

export const IS_BOOLEAN_NUM = {
  FALSE: 0,
  TRUE: 1,
};

export const IS_BOOLEAN_NUM_BOOL = {
  false: 0,
  true: 1,
};

export const IS_BOOLEAN = {
  FALSE: false,
  TRUE: true,
};

export const MEDIA_STATUS = {
  DRAFT: 1,
  PENDING: 2,
  PUBLISHED: 3,
  PRIVATE: 4,
};

export const SHO_TYPE = {
  SHO: 1,
  SERIES: 2,
};

export const STATUS = {
  PENDING: "pending",
  COMPLETED: "completed",
};

export const S3_JOB_STATUS = {
  PENDING: 0,
  TRANSCODING: 1,
  COMPLETED: 2,
};

export const SORT = {
  ASC: 1,
  DESC: -1,
};

export const FEELER_TYPE = {
  COMEDY: 1,
  ROMANCE: 2,
  SUPER: 3,
  NOT_BAD: 4,
};

export const shocialMenuTypes = {
  following_studios: "following_studios",
  latest_promos: "latest_promos",
  latest_titles: "latest_titles",
};

export const shocialMenusGroup = Object.values(shocialMenuTypes);

export const REDISCACHE = {
  EXPIRY: 216000, // ^6 hours
};

export const CURRENCY_TYPE = {
  INR: 1,
  USD: 2,
};

export const CURRENCY_SIGN = {
  INR: "Rs",
  USD: "Dollar",
};

export const FEELERS_STATUS = {
  active: "1",
  block: "0",
};

export const NOTIFICATION_ACTION = {
  SHOSERIES: 1,
  PROMO: 2,
  STUDIO: 3,
  SEASON: 4,
  EPISODE: 5,
  FRIENDS: 6,
  FEELERS: 7,
  AUDIO: 8,
  PURCHASE: 9,
  BURN: 10,
  USER: 11,
  VALIDITY: 12,
};

export const NOTIFICATION_TYPE = {
  SOCKET: "web_socket",
  PUSH: "push_notification",
  CREATE: "create_notification",
};

export const NOTIFICATION_CONVENTION = {
  SHOSERIES: "SHOSERIES",
  PROMO: "PROMO",
  STUDIO: "STUDIO",
  SEASON: "SEASON",
  EPISODE: "EPISODE",
  FRIENDS: "FRIENDS",
  PURCHASE: "COIN PURCHASE",
  BURN: "COINS BURNED",
  USER: "USER",
  VALIDITY: "VALIDITY",
  INVITE: "INVITE",
};

export const LIMIT_MISC_DATA = 100;

export const THIRD_PARTY_OTT = {
  1: "ott_play",
  2: "idgit",
};

export const CAST_ROLES = {
  directed_by: "Director",
  produced_by: "Producer",
  writing_credits: "Writing Credits",
  music_by: "Music By",
  cinematography_by: "Cinematography",
};

export const IMAGES_KEYS = {
  poster_image: "Poster",
  home_banner_image: "Backdrop",
  poster_image_share: "Poster",
  title_image: "Title",
};

export const AGE_LIMIT = {
  1: "13+",
  2: "18+",
  3: "7+",
  4: "ALL",
};

export const MONETIZATION_TYPES = {
  1: "Released",
  2: "Released",
  3: "Released",
  4: "Coming Soon",
  5: "Released watch free",
  6: "Content Not Available",
  7: "Content Removed",
};

export const VIDEO_TYPE = {
  PAID: 1,
  FREE: 2,
};

export const RATING_MSG = {
  CREATED: "ratings_created",
  UPDATED: "ratings_updated",
};

export const FRIENDS_LENGTH = 2;

export const REPORT_STUDIO_LIST = [
  {
    id: 1,
    slug: "offensive",
    name: "I find it offensive",
  },
  {
    id: 2,
    slug: "spam-misleading",
    name: "It's spam or its misleading",
  },
  {
    id: 3,
    slug: "violent-prohibited-content",
    name: "It's violent or prohibited content",
  },
  {
    id: 4,
    slug: "sexual-contents",
    name: "It promotes sexual contents",
  },
  {
    id: 5,
    slug: "child-abuse",
    name: "It promotes child abuse",
  },
  {
    id: 6,
    slug: "terrorism",
    name: "It promotes terrorism",
  },
  {
    id: 7,
    slug: "harmful-dangerous-acts",
    name: "It promotes harmful or dangerous acts",
  },
];

export const SHO_TYPES = {
  1: "sho",
  2: "series",
};
export const DOMAIN_TYPE = {
  web: 1,
  android: 2,
  ios: 3,
};
export const APP_VERSION = {
  android: "1.1.1",
  ios: "1.0.1",
  androidtv: "1.0.0",
};

export const SUBSCRIPTION_TYPE = {
  SUBSCRIBE: 1,
  RENEW_NOW: 2,
  UPGRADE: 3,
};
export const PAYMENT_STATUS = {
  ATTEMPTED: 1,
  SUCCESS: 2,
  FAILED: 3,
  ON_HOLD: 4,
  PAID: 2,
};

export const UPLOAD_STATUS = {
  PENDING: 1,
  INPROGRESS: 2,
  COMPLETED: 3,
  PAUSE: 4,
};

export const SUBSCRIPTION_PURCHASE_TYPE = {
  SUBSCRIPTION: 1,
  BULK: 2,
};

export const STREAMING_STATUS = {
  DRAFT: 0,
  PUBLISHED: 1,
  SCHEDULED: 2,
};

export const STREAMING_PUBLISHED_STATUS = {
  PUBLISHED: 0,
  SCHEDULED: 1,
  WILLBESOON: 2,
  LIVEINPROGRESS: 3,
  COMPLETED: 4,
};

// Profile Maturity  : [title age limit]

export const AGE_RESTICTION = {
  1: [4],
  2: [3, 4],
  3: [1, 3, 4],
  4: [1, 2, 3, 4],
};

export const BUNDLE_FEATURES = {
  rtl: true,
  casting: true,
  pic_in_pic: true,
  screen_rec: true,
};

export const USER_STATUS = {
  ACTIVE: 1,
  INACTIVE: 0,
  BLOCKED: 2,
};

export const USER_TYPE = {
  USER: 1,
  ADMIN: 2,
  STUDIO: 3,
};

export const CLASSIFICATION_TYPES = {
  SUBSCRIPTION: 2,
  BULK: 3,
};

export const otpMaxLimit = 5;

export const profileMaxLimit = 2;
