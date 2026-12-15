// models/MasterDetail.js
import mongoose from "mongoose";
import { Schema } from "mongoose";

const masterDetailSchema = new mongoose.Schema(
  {
    studio_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    studio_name: {
      type: String,
    },
    studio_slug: {
      type: String,
    },
    sho_type: {
      type: Number, // 1 - Sho 2 - Sho Series
      index: true,
    },
    title: {
      type: String,
      index: true,
    },
    slug: {
      type: String,
      index: true,
    },
    sho_id: {
      type: String,
    },
    inc_id: {
      type: Number,
      default: 1,
    },
    description: {
      type: String,
    },
    story_plot_summary: {
      type: String,
    },
    thumbnail_image: {
      type: String,
    },
    thumbnail_images: {
      type: Object,
    },
    video_banner_images: {
      type: Object,
    },
    new_thumbnail_images: {
      type: Object,
    },
    thumbnail_list: [
      {
        default: {
          type: Boolean,
          default: false,
        },
        is_auto_gen: {
          type: Boolean,
          default: false,
        },
        images: {
          type: Object,
        },
      },
    ],
    thumbnail_image_share: {
      type: String,
    },
    poster_image: {
      type: String,
    },
    poster_images: {
      type: Object,
    },
    poster_image_share: {
      type: String,
    },
    studio_banner_image: {
      type: String,
    },
    studio_banner_images: {
      type: Object,
    },
    mobile_cover_image: {
      type: String,
    },
    mobile_cover_images: {
      type: Object,
    },
    home_banner_image: {
      type: String,
    },
    home_banner_images: {
      type: Object,
    },
    mobile_poster_images: {
      type: Object,
    },
    mobile_studio_banner_images: {
      type: Object,
    },
    start_date: {
      type: Date,
    },
    relieve_date: {
      type: Date,
    },
    age_limit: {
      type: Number, // 1 - 13+ 2 - 18+ 3- ALL
      default: 3,
    },
    sho_released_on: {
      type: Date,
    },
    gudsho_release_date: {
      type: Date,
    },
    meta_title: {
      type: String,
    },
    meta_description: {
      type: String,
    },
    meta_types: {
      sho_and_series: {
        title: String,
        description: String,
      },
      audio: {
        title: String,
        description: String,
      },
      promo: {
        title: String,
        description: String,
      },
      search_status: {
        type: Boolean,
        default: false,
      },
      serp_status: {
        type: Boolean,
        default: false,
      },
    },
    is_active: {
      type: Number,
      default: 1,
      index: true,
    },
    status: {
      type: Number, //1 - Draft, 2 - Pending, 3 - Published  , 4-private
      default: 1,
      index: true,
    },
    page_view: {
      type: Number,
      default: 0,
      index: true,
    },
    is_public: {
      type: Number,
      default: 1, // Studio search condition
    },
    is_published: {
      type: Number,
      default: 1, // Studio search condition
    },
    tags: {
      type: Array,
    },
    keywords: {
      type: Array,
    },
    genre: [
      {
        type: Schema.Types.ObjectId,
        // ref "genres" dropped: no such model (populate threw MissingSchemaError). Ids kept.
        index: true,
      },
    ],
    directed_by: {
      type: Array,
    },
    produced_by: {
      type: Array,
    },
    writing_credits: {
      type: Array,
    },
    music_by: {
      type: Array,
    },
    editing_by: {
      type: Array,
    },
    cinematography_by: {
      type: Array,
    },
    stars_leads: {
      type: Array,
    },
    bought_count: {
      type: Number,
      default: 0,
    },
    monetization: {
      type: Number, // 1 - pay per view, 2 - Ads, 3 - Price & Ads, 4 - Comming soon 5 - Free,
      index: true,
    },
    facebook_shares: {
      type: Number,
      default: 0,
    },
    twitter_shares: {
      type: Number,
      default: 0,
    },
    whatsapp_shares: {
      type: Number,
      default: 0,
    },
    price: {
      type: Number,
    },
    gudsho_commission: {
      type: Number,
    },
    taxes: {
      type: Number,
    },
    geo_type: {
      type: Number, // 1 - All location, 2 - Allowed Areas, 3 - Blocked Areas
      index: true,
    },
    geo_area: {
      type: Array,
    },
    progress: {
      type: Number,
    },
    scheduled_at: {
      type: Date,
    },
    scheduled: {
      type: Boolean,
      default: false,
    },
    may_be_later: {
      type: Array,
    },
    content_language: {
      type: Array,
    },
    creator_id: {
      type: Schema.Types.ObjectId,
    },
    updator_id: {
      type: Schema.Types.ObjectId,
    },
    is_archived: {
      type: Number,
      default: 0,
    },
    archived_on: {
      type: Date,
    },
    default_genre: {
      type: Schema.Types.ObjectId,
      // ref "genres" dropped: no such model (populate threw MissingSchemaError). Ids kept.
      index: true,
    },
    default_language: {
      type: String,
    },
    available_subtitles: {
      type: Array,
    },
    available_languages: {
      type: Array,
    },
    title_image: {
      type: String,
    },
    title_images: {
      type: Object,
    },
    access_period: {
      type: Schema.Types.ObjectId,
      // ref "accessPeriod" dropped: no such model (populate threw MissingSchemaError). Ids kept.
      index: true,
    },
    default_promo: {
      type: Schema.Types.ObjectId,
    },
    published_on: {
      type: Date,
    },
    is_subscription: {
      type: Boolean,
      index: true,
      default: true,
    },
    use_video_thumbnail_image_instead: {
      type: Boolean,
      default: false,
    },
    stream_collection: {
      type: Schema.Types.ObjectId,
      ref: "StreamCollection", // was the collection name "streamCollections"
      index: true,
    },
    course: {
      type: Schema.Types.ObjectId,
      ref: "Course", // was the collection name "courses"
      index: true,
    },
    classes: {
      type: Schema.Types.ObjectId,
      ref: "Class", // was the collection name "classes"
      index: true,
    },
    subject: {
      type: Schema.Types.ObjectId,
      ref: "Subject", // was the collection name "subjects"
      index: true,
    },
    chapter: {
      type: Schema.Types.ObjectId,
      ref: "Chapter", // was the collection name "chapters"
      index: true,
    },
    provider: {
      type: Schema.Types.ObjectId,
      ref: "Studio", // was "providers" (no such model); providers are Studio partners
      index: true,
    },
    subjectid: {
      type: Schema.Types.ObjectId,
      // ref "subjectslist" dropped: no such model. Ids kept.
      index: true,
    },
  },
  {
    collection: "masterdetails",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

const MasterDetail =
  mongoose.models.MasterDetail ||
  mongoose.model("MasterDetail", masterDetailSchema);

export default MasterDetail;
