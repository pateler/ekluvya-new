// new file (F13). Study planner on the mirrored StudyPlan model (studyplans).
// One plan per profile: unique {userId, profileId}, profileId null for the account itself (A11 resolved).
// Plans are rules-based: chapters in progress (F1) and
// weak topics (F11) first, a weekly revision slot on Sunday.
import Chapter from "../models/Chapter.js";
import ChapterProgress from "../models/ChapterProgress.js";
import { StudyPlan } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { getWeakTopics } from "./weakTopicService.js";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Pure: a 7-day schedule from focus items [{ chapterSlug, title, reason }].
export function buildWeeklySchedule(focus, minutesPerDay) {
  const items = focus.length ? focus : [{ chapterSlug: "revision", title: "Revise your recent lessons", reason: "default" }];
  return DAYS.map((day, idx) => {
    if (idx === 6) {
      return { day, chapterSlug: "revision", taskTitle: "Weekly revision & weak-topic quick checks", minutes: minutesPerDay, completed: false };
    }
    const item = items[idx % items.length];
    const verb = item.reason === "weak" ? "Practise" : "Continue";
    return { day, chapterSlug: item.chapterSlug, taskTitle: `${verb}: ${item.title}`, minutes: minutesPerDay, completed: false };
  });
}

const view = (plan) =>
  plan && {
    exam_name: plan.examName,
    exam_date: plan.examDate,
    hours_per_day: plan.hoursPerDay,
    days_left: Math.max(0, Math.ceil((new Date(plan.examDate) - Date.now()) / 86400000)),
    weekly_schedule: plan.weeklySchedule.map((t, index) => ({
      index,
      day: t.day,
      chapter_slug: t.chapterSlug,
      task_title: t.taskTitle,
      minutes: t.minutes,
      completed: Boolean(t.completed),
    })),
    weak_topics: plan.weakTopics || [],
    generated_by: plan.generatedBy || "rules",
    updated_at: plan.updatedAt,
  };

const planKey = (owner) => ({ userId: owner.user_id, profileId: owner.profile_id || null });

export async function getPlan(owner) {
  return view(await StudyPlan.findOne(planKey(owner)).lean());
}

export async function generatePlan(owner, { exam_name, exam_date, hours_per_day }) {
  const [inProgress, weak] = await Promise.all([
    ChapterProgress.find({ user_id: owner.user_id, profile_id: owner.profile_id, content_type: "episode", percent_complete: { $lt: 100 } })
      .sort({ last_watched_at: -1 })
      .limit(4)
      .select("chapter_id")
      .lean(),
    getWeakTopics(owner, { limit: 4 }),
  ]);
  const chapters = inProgress.length
    ? await Chapter.find({ _id: { $in: inProgress.map((c) => c.chapter_id) } }).select("title slug").lean()
    : [];
  const focus = [
    ...weak.items.map((w) => ({ chapterSlug: w.topic, title: w.label || w.topic, reason: "weak" })),
    ...chapters.map((c) => ({ chapterSlug: c.slug, title: c.title, reason: "progress" })),
  ].slice(0, 6);

  const plan = await StudyPlan.findOneAndUpdate(
    planKey(owner),
    {
      $set: {
        ...planKey(owner),
        examName: exam_name,
        examDate: new Date(exam_date),
        hoursPerDay: hours_per_day,
        weeklySchedule: buildWeeklySchedule(focus, Math.round(hours_per_day * 60)),
        weakTopics: weak.items.map((w) => w.topic),
        generatedBy: "rules",
      },
    },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  return view(plan);
}

export async function setTaskCompleted(owner, index, completed) {
  const plan = await StudyPlan.findOneAndUpdate(
    { ...planKey(owner), [`weeklySchedule.${index}`]: { $exists: true } },
    { $set: { [`weeklySchedule.${index}.completed`]: completed } },
    { new: true },
  ).lean();
  if (!plan) throw httpError("Plan or task not found", 404);
  return view(plan);
}
