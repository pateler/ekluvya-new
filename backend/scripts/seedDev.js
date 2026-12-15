// Dev/demo seed for the LOCAL throwaway database only (S5): prints the DB name first and refuses anything
// that is not on loopback. Idempotent: fixed ids + upserts, so it can be re-run.
//
//   npm run seed:dev                       (uses MONGO_URI from .env.local, see npm run dev:env)
//   node scripts/seedDev.js --uri mongodb://127.0.0.1:27018/ekluvya_dev
//
// Demo logins (OTP sign-in; with SMS_MODE=mock the OTP is 123456 and comes back as sandboxOtp):
//   9000000001 student · 9000000002 parent · 9000000003 teacher · 9000000004 school admin · 9000000005 admin
// Catalogue: School → IIT JEE Foundation → Class 8 → Maths → Ch 1 "Mathematical Tools",
// one series per provider (Ekluvya, AhaGuru, Tutorix) with free-preview and locked episodes.
import "../lib/loadEnv.js";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { assertLocalMongo } from "../lib/localDb.js";

const id = (hex) => new mongoose.Types.ObjectId(hex.padStart(24, "0"));
const now = new Date();

export const DEMO = {
  schoolCode: "EKL-DEMO",
  users: [
    { _id: id("de0001"), phone: "9000000001", role: "student", first_name: "Ananya", last_name: "Demo" },
    { _id: id("de0002"), phone: "9000000002", role: "parent", first_name: "Priya", last_name: "Parent" },
    { _id: id("de0003"), phone: "9000000003", role: "teacher", first_name: "Ravi", last_name: "Teacher" },
    { _id: id("de0004"), phone: "9000000004", role: "school_admin", first_name: "Sunita", last_name: "Principal" },
    { _id: id("de0005"), phone: "9000000005", role: "admin", first_name: "Admin", last_name: "Ekluvya" },
  ],
  streamCollection: id("ca0001"),
  course: id("ca0101"),
  class8: id("ca0201"),
  maths: id("ca0301"),
  chapter: id("ca0401"),
  providers: [
    { _id: id("ca0501"), name: "Ekluvya" },
    { _id: id("ca0502"), name: "AhaGuru" },
    { _id: id("ca0503"), name: "Tutorix" },
  ],
  plan: id("ca0601"),
};

const active = { is_active: true, is_archived: false, created_at: now, updated_at: now };

async function upsert(collection, doc) {
  const { _id, ...fields } = doc;
  const rest = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  await mongoose.connection.collection(collection).updateOne({ _id }, { $set: rest }, { upsert: true });
}

export async function seedDev() {
  const { schoolCode } = DEMO;
  const [student, parent, teacher] = DEMO.users;

  for (const u of DEMO.users) {
    await upsert("users", {
      ...u,
      name: `${u.first_name} ${u.last_name}`,
      country_code: "+91",
      is_active: 1,
      is_archived: 0,
      is_phone_verified: 1,
      school_code: ["student", "teacher", "school_admin"].includes(u.role) ? schoolCode : undefined,
      class: u.role === "student" ? "8" : undefined,
      section: u.role === "student" ? "A" : undefined,
      dpdp_consent: { accepted_at: now, version: "dev-seed" },
      created_at: now,
      updated_at: now,
    });
  }

  // Every old-site account has a default profile (the switcher and per-profile progress use it).
  await mongoose.connection.collection("profiles").updateOne(
    { user_id: student._id, is_default_profile: 1 },
    { $set: { first_name: student.first_name, last_name: student.last_name, is_active: 1, is_archived: 0, maturity_rating: 4, created_at: now, updated_at: now } },
    { upsert: true },
  );

  // Parent and teacher links to the demo student (both link stores the app reads).
  await upsert("users", { _id: parent._id, childrenIds: [student._id] });
  await upsert("users", { _id: student._id, parentId: parent._id });
  for (const [linked, type] of [
    [parent, "parent"],
    [teacher, "teacher"],
  ]) {
    await mongoose.connection
      .collection("student_links")
      .updateOne(
        { student_id: student._id, linked_user_id: linked._id, link_type: type },
        { $set: { source: "admin", status: "active", revoked_by: null, revoked_at: null, created_at: now, updated_at: now } },
        { upsert: true },
      );
  }

  // Catalogue
  await upsert("streamcollections", { _id: DEMO.streamCollection, title: "School", order: 1, type: 1, row_count: 1, ...active });
  await upsert("courses", {
    _id: DEMO.course,
    title: "IIT JEE Foundation",
    slug: "iit-jee-foundation",
    order: 1,
    streamcollection_ids: [DEMO.streamCollection],
    ...active,
  });
  await upsert("classes", { _id: DEMO.class8, title: "8", slug: "class-8", order: 8, course_ids: [DEMO.course], ...active });
  await upsert("subjects", {
    _id: DEMO.maths,
    title: "Maths",
    slug: "maths",
    order: 1,
    course_ids: [DEMO.course],
    class_ids: [DEMO.class8],
    ...active,
  });
  await upsert("chapters", {
    _id: DEMO.chapter,
    title: "Mathematical Tools",
    slug: "mathematical-tools",
    order: 1,
    chapter_order: 1,
    course_ids: [DEMO.course],
    class_ids: [DEMO.class8],
    subject_ids: [DEMO.maths],
    ...active,
  });

  const episodes = ["Introduction to Mathematical Tools", "Units and Measurements", "Graphs and Slopes"];
  for (const [p, provider] of DEMO.providers.entries()) {
    await upsert("studios", { _id: provider._id, name: provider.name, ...active });
    const seriesId = id(`ca07${p}1`);
    await upsert("masterdetails", {
      _id: seriesId,
      title: `${provider.name}: Mathematical Tools`,
      sho_type: 2,
      chapter: DEMO.chapter,
      course: DEMO.course,
      classes: DEMO.class8,
      subject: DEMO.maths,
      channels: provider._id,
      // no series-level monetization: it would override the per-episode free preview below
      is_subscription: true,
      is_active: 1,
      is_archived: 0,
      is_published: 1,
      status: 1,
      order: p + 1,
      created_at: now,
      updated_at: new Date(now.getTime() + p),
    });
    for (const [e, title] of episodes.entries()) {
      await upsert("shoseriesepisodes", {
        _id: id(`ca08${p}${e}`),
        master_details_id: seriesId,
        studio_id: provider._id,
        title: `${title} (${provider.name})`, // episode titles are unique across the collection
        slug: `${provider.name.toLowerCase()}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        description: `${title}: Class 8 Maths, ${provider.name}.`,
        video_duration: ["00:09:41", "00:12:05", "00:14:30"][e],
        // Local dev has no CDN: the player shows its "unavailable" state, the rest of the flow works.
        hls_playlist_url: `https://cdn.example.invalid/${provider.name.toLowerCase()}/ch1-${e + 1}/master.m3u8`,
        thumbnail_list: [],
        episode_index: e + 1,
        order: e + 1,
        monetization: e === 0 ? 5 : 8, // first episode free preview, rest need a plan
        is_subscription: e !== 0,
        status: 1,
        is_active: true,
        is_archived: false,
        is_published: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // Plan: old site (/api/subscriptions)
  await upsert("subscriptions", {
    _id: DEMO.plan,
    name: { en: "Yearly" },
    slug: "yearly",
    description: { en: "All providers, all classes" },
    prices: [{ currency: "INR", currency_type: 1, currency_sign: "₹", amount: 2999, is_active: true, is_archived: false }],
    days: 365,
    device_limit: 2,
    rank: 1,
    status: true,
    category: 1, // SUBSCRIPTION_PURCHASE_TYPE.SUBSCRIPTION (2 = bulk/school)
    ...active,
  });

  return {
    users: DEMO.users.length,
    providers: DEMO.providers.length,
    episodes: DEMO.providers.length * episodes.length,
  };
}

async function main() {
  const flag = process.argv.indexOf("--uri");
  const uri = flag > -1 ? process.argv[flag + 1] : process.env.MONGO_URI;
  assertLocalMongo(uri, { label: "seed:dev" }); // prints DB name + host, throws unless loopback
  await mongoose.connect(uri);
  const counts = await seedDev();
  console.log(`seed:dev done: ${counts.users} users, ${counts.providers} providers, ${counts.episodes} episodes`);
  await mongoose.disconnect();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
