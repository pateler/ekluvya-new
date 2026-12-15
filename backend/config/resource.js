"use strict";

import masterDetailModel from "../models/MasterDetail.js";
import shoSeriesEpisodesModel from "../models/ShoSeriesEpisode.js";
import shoMoviesModel from "../models/ShoMovies.js";
import userPlanPaymentsModel from "../models/UserPlanPayments.js";
import userPaymentTransactionsModel from "../models/UserPaymentTransaction.js";
import userSubscriptionTransactionModel from "../models/UserSubscriptionTransaction.js";
import subscriptionModel from "../models/Subscription.js";
import couponsModel from "../models/Coupons.js";
import couponUsage from "../models/CouponUsage.js";
import userCoupon from "../models/UserCoupon.js";
import Users from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import Studios from "../models/Subject.js";
import profileModel from "../models/Profile.js";
import subjectModel from "../models/Subject.js";
import streamCollections from "../models/StreamCollection.js";
import coursesModel from "../models/Course.js";
import classModel from "../models/Class.js";
import chapterModel from "../models/Chapter.js";
import bookMarkModel from "../models/Bookmark.js";
import homepageConfigurations from "../models/HomepageConfig.js";
import watch_duration_history_studio from '../models/WatchDurationHistoryStudio.js';
import watch_history_studio from '../models/WatchHistoryStudio.js';
// added. multiProfileController.listDefaultAvatarImages reads resourceModel.defaultAvatar,
// which the old map never defined, so GET /api/multi-profile/default-avatar/images always answered 500.
import defaultAvatarModel from "../models/DefaultAvatar.js";
// added. commonService reads resourceModel["seasons"] and authClientUserService reads
// resourceModel["sho_series_seasons"]; neither was defined, so both calls threw. Both are the seasons model.
import shoSeriesSeasonsModel from "../models/ShoSeriesSeasons.js";

//MODELS CONFIGURATION
export const resourceModel = {
  master_detail: masterDetailModel,
  bookmark: bookMarkModel,
  sho_series_episodes: shoSeriesEpisodesModel,
  sho_movies: shoMoviesModel,
  userPaymentTransactions: userPaymentTransactionsModel,
  userPlanPayments: userPlanPaymentsModel,
  userSubscriptionTransaction: userSubscriptionTransactionModel,
  subscription: subscriptionModel,
  coupons: couponsModel,
  coupon_usage: couponUsage,
  user_coupon: userCoupon,
  users: Users,
  user_device: UserDevice,
  studio: Studios,
  profiles: profileModel,
  subjects: subjectModel,
  stream_collection: streamCollections,
  courses: coursesModel,
  classes: classModel,
  chapters: chapterModel,
  homepage_config: homepageConfigurations,
  watch_duration_history_studio,
	watch_history_studio,
  defaultAvatar: defaultAvatarModel, // added (see the import above).
  seasons: shoSeriesSeasonsModel, // added (see the import above).
  sho_series_seasons: shoSeriesSeasonsModel, // added (see the import above).
};

//NAMING CONVENTIONS
export const resources = {
  users: "users",
  misc_sho_details: "misc_sho_details",
  misc_series_details: "misc_series_details",
  sho_series_episodes: "sho_series_episodes",
};

//CONFIGURATION ALL POPULATE COLLECTIONS
export const references = {
  season_select_fields:
    "directed_by produced_by writing_credits title music_by editing_by cinematography_by title updated_at created_at season",
  sho_movies: [
    {
      path: "master_details_id",
      match: {
        is_archived: 0,
      },
      select: [
        "title",
        "slug",
        "status",
        "studio_id",
        "description",
        "sho_type",
        "poster_image",
        "thumbnail_image",
        "age_limit",
        "gudsho_release_date",
        "music_by",
        "meta_types",
        "title_image",
        "facebook_shares",
        "twitter_shares",
        "whatsapp_shares",
        "new_thumbnail_images",
      ],
    },
  ],
  season: [
    {
      path: "season_id",
      match: {
        is_archived: false,
      },
      select: ["title"],
    },
  ],
  default_genre: [
    {
      path: "default_genre",
      select: ["title", "slug"],
      match: {
        is_active: 1,
      },
    },
  ],
  genres: [
    {
      path: "genre",
      select: ["title", "slug"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "default_genre",
      match: {
        is_active: 1,
      },
      select: ["title", "slug"],
    },
    {
      path: "access_period",
      match: {
        is_active: true,
      },
      select: ["days", "hrs", "mins", "value"],
    },
  ],
  shoSeriesEpisodes: [
    {
      path: "master_details_id",
    },
  ],

  master_details: [
    {
      path: "master_details_id",
      match: {
        is_archived: 0,
      },
    },
  ],
  master_populate_fields: [
    {
      path: "provider",
      select: ["name"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "stream_collection",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "courses",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "classes",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "subject",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "chapter",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "subjectid",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
  ],
  master_populate_provider_fields: [
    {
      path: "provider",
      select: ["name"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "stream_collection",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "courses",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "classes",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "subject",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
    {
      path: "chapter",
      select: ["title"],
      match: {
        is_active: 1,
      },
    },
  ],
  banner_master_details: [
    {
      path: "master_details_id",
      match: {
        is_archived: false,
        is_active: true,
        status: 3,
      },
    },
  ],
  management_details: [
    {
      path: "provider",
      select: ["name"],
      match: {
        is_active: true,
        is_archived: false,
      },
    },
  ],
  access_period: [
    {
      path: "access_period",
      match: {
        is_active: true,
      },
      select: ["days", "hrs", "mins", "value"],
    },
  ],
  studio_user: [
    {
      path: "studio_user.studio_id",
      select: ["name", "slug"],
      match: {
        is_archived: false,
        is_active: true,
      },
    },
  ],
  roles_user: [
    {
      path: "roles_user.role_id",
      select: ["role_name", "slug"],
      match: {
        is_active: true,
      },
    },
  ],
};
