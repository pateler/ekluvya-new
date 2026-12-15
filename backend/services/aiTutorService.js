// new file (F12). AI chapter tutor for old-site chapters / videos.
// Pipeline (services/aiProvider.runLearnerAi): learner input safety + child-safety -> per-plan daily
// quota (ai_usage, limit from services/entitlementService.js) -> Gemini, Groq fallback -> output
// filter. Conversations are stored in AIConversation (aiconversations) with profileId.
// Old-site chapters have no transcripts, so the context is the chapter title / description and the
// video title; the prompt tells the model to stay on that syllabus.
import Chapter from "../models/Chapter.js";
import { AIConversation } from "../models/AIConversation.js";
import { resolveVideo } from "./progressService.js";
import { AiQuotaError, runLearnerAi } from "./aiProvider.js";
import { httpError } from "../lib/featureHandler.js";
import Episode from "../models/ShoSeriesEpisode.js";
import MasterDetail from "../models/MasterDetail.js";

const LANG = { en: "English", hi: "Hindi", hinglish: "Hinglish (Hindi in Latin script)" };

export function buildChapterTutorPrompt({ question, language, chapter, videoTitle, history }) {
  return [
    'You are "Ask Ekluvya", a kind, Socratic tutor for Indian school students (CBSE/ICSE/State, JEE/NEET).',
    `Answer in ${LANG[language] || "English"}, in short steps a student can follow. Ask one guiding question when useful.`,
    "Stay on the chapter below. If the question is off-syllabus, unsafe or asks for personal details, politely decline.",
    "Never ask for or repeat phone numbers, e-mails or addresses.",
    "",
    `Chapter: ${chapter?.title || "General"}`,
    chapter?.description ? `About the chapter: ${String(chapter.description).slice(0, 1200)}` : "",
    videoTitle ? `The student is watching: ${videoTitle}` : "",
    history?.length ? `Earlier in this chat:\n${history.map((m) => `${m.role}: ${m.content}`).join("\n")}` : "",
    "",
    `Student question: ${question}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function askTutor(owner, { question, chapter_id, video_id, language = "en", conversation_id }) {
  let chapterId = chapter_id;
  let videoTitle = null;
  if (video_id) {
    const video = await resolveVideo(video_id);
    if (!video) throw httpError("Video not found", 404);
    chapterId = chapterId || video.chapterId;
    const doc = (await Episode.findById(video.videoId).select("title").lean()) || (await MasterDetail.findById(video.videoId).select("title").lean());
    videoTitle = doc?.title || null;
  }
  const chapter = chapterId ? await Chapter.findById(chapterId).select("title slug description").lean() : null;

  const previous = conversation_id
    ? await AIConversation.findOne({ _id: conversation_id, userId: owner.user_id, profileId: owner.profile_id || null, feature: "tutor" })
    : null;
  if (conversation_id && !previous) throw httpError("Conversation not found", 404);

  let result;
  try {
    result = await runLearnerAi({
      userId: owner.user_id,
      profileId: owner.profile_id,
      feature: "tutor",
      checkText: question,
      prompt: buildChapterTutorPrompt({ question, language, chapter, videoTitle, history: previous?.messages?.slice(-6) }),
    });
  } catch (error) {
    if (error instanceof AiQuotaError) throw httpError(error.message, 429);
    throw error;
  }
  if (result.blocked) return { refused: true, answer: result.message, reason: result.reason, conversation_id: conversation_id || null };

  const messages = [
    { role: "user", content: question },
    { role: "assistant", content: result.text },
  ];
  let conversation = previous;
  if (conversation) {
    conversation.messages.push(...messages);
    await conversation.save();
  } else {
    conversation = await AIConversation.create({
      userId: owner.user_id,
      profileId: owner.profile_id || undefined,
      feature: "tutor",
      chapterSlug: chapter?.slug,
      messages,
    });
  }
  return {
    refused: false,
    answer: result.text,
    conversation_id: String(conversation._id),
    remaining_today: result.quota.remaining,
    daily_limit: result.quota.limit,
  };
}

export async function listConversations(owner, { skip = 0, limit = 20 }) {
  const filter = { userId: owner.user_id, profileId: owner.profile_id || null, feature: "tutor" };
  const [items, total] = await Promise.all([
    AIConversation.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    AIConversation.countDocuments(filter),
  ]);
  return {
    total,
    items: items.map((c) => ({
      id: String(c._id),
      chapter_slug: c.chapterSlug || null,
      messages: (c.messages || []).map((m) => ({ role: m.role, content: m.content, created_at: m.createdAt })),
      updated_at: c.updatedAt,
    })),
  };
}
