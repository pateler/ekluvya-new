export default {
  user: {
    login: {
      email: "required|email",
      password: "required|string", //NOSONAR not used in secure contexts
    },
    create: {
      first_name: "required|string",
      phone: "required|string",
      country_code: "required|sometimes",
      email: "required|email",
    },
    resetPassword: {
      password: "required|string", //NOSONAR not used in secure contexts
      password_confirmation: "required|string", //NOSONAR not used in secure contexts
      id: "required|string",
    },
    forgotPassword: {
      email: "required|email",
      studio_id: "required|sometimes|mongoId",
      is_mobile: "required|sometimes",
    },
    phoneLogin: {
      data: "required|string",
    },
    forgotPasswordOtpVerify: {
      email: "required|email",
      otp: "required|numeric",
    },
    updateProfile: {
      name: "required|sometimes|string",
      dob: "required|sometimes",
      gender: "required|sometimes|string",
      push_notification_status: "required|sometimes|boolean",
    },
    change_password: {
      old_password: "required|string", //NOSONAR not used in secure contexts
      password: "required|string", //NOSONAR not used in secure contexts
      password_confirmation: "required|string", //NOSONAR not used in secure contexts
    },
    otpLogin: {
      country_code: "required|numeric",
      phone: "required|string",
      otp: "required|numeric",
      accept_terms_policy: "required|sometimes|boolean",
    },
    verfiedLogin: {
      country_code: "required|numeric",
      phone: "required|string",
      is_phone_verified: "required|boolean",
      accept_terms_policy: "required|sometimes|boolean",
    },
    generateOtp: {
      phone: "required|string",
    },
    verifyEmail: {
      phone: "required|string",
    },
    socialLogin: {
      email: "required|sometimes|string",
      name: "required|string",
      login_type: "required|string",
      dob: "required|sometimes|string",
      phone: "required|sometimes|string",
      social_user_id: "required|string",
      token: "required|string",
    },
    sendmail: {
      email: "required|email",
      channel_id: "required|mongoId",
      slug: "required|string",
    },
    activate: {
      id: "required|string",
    },
    refreshToken: {
      refresh_token: "required|string",
    },
    acceptCookies: {
      accept_cookies: "required|boolean",
    },
    previewChannel: {
      name: "required|string",
    },
    userMerge: {
      data: "required|string",
      gift_id: "required|sometimes|mongoId",
    },
    verfiyExistingUser: {
      phone: "required|string",
      country_code: "required",
    },
    userData: {
      email: "required|string",
      phone: "required|string",
      country_code: "required|numeric",
    },
    userDataToMerge: {
      email: "required|string",
      phone: "required|string",
      country_code: "required|numeric",
      merge_type: "required|numeric",
    },
    mergeOTP: {
      id: "required|sometimes|mongoId",
      data: "required|sometimes|string",
    },
    mergeOTPVerify: {
      id: "required|sometimes|mongoId",
      data: "required|sometimes|string",
      otp: "required|numeric",
    },
    requestChannelCreate: {
      channel_name: "required|string",
      purpose_of_video: "required|numeric",
      content_category: "required|mongoId",
      content_volume: "required|numeric",
      message: "required|string",
      is_agree: "required|boolean",
      lead_type: "required|numeric",
      name: "required|sometimes|string",
      email: "required|sometimes|email",
      phone: "required|sometimes|string",
      country_code: "required|sometimes|numeric",
    },
    tvlogin: {
      device_id: "required|string",
    },
    tvloginStatus: {
      device_id: "required|string",
      access_code: "required|string",
    },
    checkTvAccess: {
      access_code: "required|string",
    },
  },
  device_token: {
    create: {
      device_id: "required",
      device_type: "required|in:Web,Android,iOS,Tv,Others",
    },
  },
  adminuser: {
    login: {
      phoneEmail: "required|email",
    },
    verifyOtp: {
      email: "required|string", //NOSONAR not used in secure contexts
      otp: "required|string", //NOSONAR not used in secure context
    },
    change_password: {
      email: "required|string", //NOSONAR not used in secure contexts
      password: "required|string", //NOSONAR not used in secure contexts
      password_confirmation: "required|string", //NOSONAR not used in secure contexts
    },
  },
  multiProfile: {
    create: {
      first_name: "required|sometimes|string",
      is_pin_lock_enable: "required|sometimes|boolean",
      PIN: "required|sometimes|numeric",
      is_pin_verified: "required|sometimes|boolean",
      profile_picture_path: "required|sometimes|string",
    },
    update: {
      PIN: "required|numeric",
    },
    verify_otp: {
      otp: "required|numeric",
    },
  },
};
