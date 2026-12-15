// new file (F2). Seeds the badge catalogue. Written, NOT run by the migration.
// Run manually:  node scripts/seedBadges.js            (dry run, prints what would change)
//                node scripts/seedBadges.js --commit   (upserts by code; never deletes)
import "dotenv/config";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import Badge from "../models/Badge.js";

export const BADGES = [
  { code: "streak_3", title: "3-day streak", title_hi: "3 दिन की लय", rule: "streak_days", threshold: 3, xp_reward: 15, icon: "flame", order: 1 },
  { code: "streak_7", title: "7-day streak", title_hi: "7 दिन की लय", rule: "streak_days", threshold: 7, xp_reward: 40, icon: "flame", order: 2 },
  { code: "streak_30", title: "30-day streak", title_hi: "30 दिन की लय", rule: "streak_days", threshold: 30, xp_reward: 200, icon: "trophy", order: 3 },
  { code: "videos_1", title: "First lesson", title_hi: "पहला पाठ", rule: "videos_completed", threshold: 1, xp_reward: 10, icon: "play", order: 10 },
  { code: "videos_25", title: "25 lessons", title_hi: "25 पाठ", rule: "videos_completed", threshold: 25, xp_reward: 75, icon: "play", order: 11 },
  { code: "videos_100", title: "100 lessons", title_hi: "100 पाठ", rule: "videos_completed", threshold: 100, xp_reward: 250, icon: "medal", order: 12 },
  { code: "goals_5", title: "Goal getter", title_hi: "लक्ष्य पूरा", rule: "goals_met", threshold: 5, xp_reward: 30, icon: "target", order: 20 },
  { code: "checks_20", title: "Sharp mind", title_hi: "तेज़ दिमाग", rule: "checks_correct", threshold: 20, xp_reward: 40, icon: "bulb", order: 30 },
  { code: "xp_1000", title: "1,000 XP", title_hi: "1,000 XP", rule: "xp", threshold: 1000, xp_reward: 0, icon: "star", order: 40 },
];

const commit = process.argv.includes("--commit");

const main = async () => {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set");
  await mongoose.connect(uri, { autoIndex: false });
  for (const badge of BADGES) {
    const exists = await Badge.exists({ code: badge.code });
    console.log(`${exists ? "update" : "insert"} ${badge.code}`);
    if (commit) await Badge.updateOne({ code: badge.code }, { $set: { ...badge, is_active: true } }, { upsert: true });
  }
  console.log(commit ? "Committed." : "Dry run only. Re-run with --commit to write.");
};

// MIGRATION-NOTE: run only when called directly, so seedMyLearning (dev:local) can import BADGES without connecting.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
