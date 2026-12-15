/**
 * Response parsers at the API boundary (zod/mini: tree-shakeable, so public pages pay only for what they use).
 * Each parser checks the backend's actual shape and maps it to the client type in one place. A response that
 * does not match fails loudly as ApiError 502 'CONTRACT' instead of rendering half-empty screens.
 */
import * as z from 'zod/mini';
import { ApiError } from './http';
import type { TrackGroup } from './types';

export function parseWith<S extends z.ZodMiniType>(schema: S, what: string) {
  return (data: unknown): z.output<S> => {
    const result = schema.safeParse(data);
    if (result.success) return result.data;
    // Paths and messages only: response bodies can hold personal data.
    console.error(`[api] ${what} response does not match the contract`, result.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`));
    throw new ApiError(502, `Unexpected ${what} response`, 'CONTRACT');
  };
}

const id = z.union([z.string(), z.number()]).check(z.refine((v) => String(v).length > 0));
const idString = z.pipe(id, z.transform((v) => String(v)));
const optText = z.optional(z.nullable(z.string()));

/** Old /api/home/get-home-data: stream collections ("tracks") with their courses. */
export const parseTracks = parseWith(
  z.looseObject({
    data: z.array(
      z.looseObject({
        _id: idString,
        title: z.string(),
        order: z.optional(z.number()),
        data: z.optional(
          z.array(
            z.looseObject({
              _id: idString,
              title: z.string(),
              slug: optText,
              order: z.optional(z.number()),
              profile_picture: optText,
            }),
          ),
        ),
      }),
    ),
  }),
  'tracks',
);
export const toTracks = (res: ReturnType<typeof parseTracks>): TrackGroup[] =>
  res.data.map((t, i) => ({
    _id: t._id,
    title: t.title,
    order: t.order ?? i + 1,
    data: (t.data ?? []).map((c) => ({
      _id: c._id,
      title: c.title,
      slug: c.slug ?? undefined,
      order: c.order,
      profile_picture: c.profile_picture ?? undefined,
    })),
  }));

const price = z.looseObject({
  amount: z.number(),
  currency: optText,
  discounted_price: z.optional(z.nullable(z.number())),
  duration_label: optText,
});

export const parsePlans = parseWith(
  z.looseObject({
    subscriptionList: z.looseObject({
      subscriptions: z.array(
        z.looseObject({
          _id: idString,
          name: optText,
          title: optText,
          description: optText,
          days: z.optional(z.nullable(z.number())),
          prices: z.union([price, z.array(price)]),
        }),
      ),
    }),
  }),
  'plans',
);

export const durationLabel = (days?: number | null): string | undefined => {
  if (!days) return undefined;
  if (days >= 360) return `${Math.round(days / 365) * 12} months`;
  if (days >= 28) return `${Math.round(days / 30)} months`;
  return `${days} days`;
};

const isoDate = z.optional(z.nullable(z.string()));

export const parseBilling = parseWith(
  z.looseObject({
    subscription: z.nullable(
      z.looseObject({
        status: z.enum(['trialing', 'active', 'expired', 'cancelled', 'past_due', 'halted']),
        planSlug: optText,
        trialEndsAt: isoDate,
        currentPeriodEnd: isoDate,
      }),
    ),
    payments: z.array(
      z.looseObject({
        invoiceNumber: z.string(),
        amountInr: z.number(),
        status: z.string(),
        createdAt: z.string(),
      }),
    ),
  }),
  'billing status',
);

/** POST /api/ai/tutor: { refused, answer, remaining_today, daily_limit }. */
export const parseTutorAnswer = parseWith(
  z.looseObject({
    refused: z.boolean(),
    answer: z.string(),
    conversation_id: z.optional(z.nullable(z.string())),
    remaining_today: z.optional(z.number()),
    daily_limit: z.optional(z.number()),
  }),
  'tutor answer',
);

/** GET /api/ai/tutor/history: conversations, newest first, each with its messages. */
export const parseTutorHistory = parseWith(
  z.looseObject({
    items: z.array(
      z.looseObject({
        messages: z.array(z.looseObject({ role: z.enum(['user', 'assistant']), content: z.string(), created_at: isoDate })),
      }),
    ),
  }),
  'tutor history',
);

/** GET /api/progress/continue: chapters in progress, each with the last video watched in it. */
export const parseContinue = parseWith(
  z.looseObject({
    items: z.array(
      z.looseObject({
        chapter_id: z.string(),
        title: optText,
        percent_complete: z.optional(z.nullable(z.number())),
        last_video_id: optText,
        last_position_sec: z.optional(z.nullable(z.number())),
        last_watched_at: isoDate,
      }),
    ),
  }),
  'continue watching',
);

const count = z.optional(z.nullable(z.number()));

/** GET /api/parent/children: { students: [...] } (old {success,data} envelope already unwrapped). */
export const parseChildren = parseWith(
  z.looseObject({
    students: z.array(z.looseObject({ id: z.optional(z.string()), student_id: z.optional(z.string()), name: optText, class: optText })),
  }),
  'children',
);

/** GET /api/parent/digest/:id */
export const parseDigest = parseWith(
  z.looseObject({
    student: z.looseObject({ id: z.string(), name: optText }),
    period: z.looseObject({ from: z.string(), to: z.string() }),
    videos_completed: z.number(),
    watch_minutes: z.number(),
    minutes_by_day: z.array(z.looseObject({ day: z.string(), minutes: z.number() })),
    goals_met: z.number(),
    quick_checks_answered: z.number(),
    quick_checks_correct: z.number(),
    current_streak: z.number(),
    weak_topics: z.array(z.looseObject({ topic: z.string(), mastery_percent: z.number() })),
  }),
  'weekly digest',
);

/** GET /api/school-admin/analytics */
export const parseSchoolAnalytics = parseWith(
  z.looseObject({
    totals: z.looseObject({ students: z.number(), active_students: z.number(), videos_completed: z.number(), watch_minutes: count }),
    students: z.array(
      z.looseObject({
        id: z.string(),
        name: optText,
        class: optText,
        section: optText,
        active: z.boolean(),
        watch_minutes: count,
        videos_completed: z.number(),
        last_active: isoDate,
      }),
    ),
  }),
  'school analytics',
);

