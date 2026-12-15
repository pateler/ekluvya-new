// new file. My Learning settings (_archive/docs/old-new-switch/MY-LEARNING-API.md).
export const GOAL_VIDEO_OPTIONS = Object.freeze([5, 10, 15, 20, 30]);
export const DEFAULT_GOAL_VIDEOS = 5;
export const CONTINUE_LIMIT = 10;
/** Join links open this long before a live session starts. */
export const LIVE_JOIN_EARLY_MIN = 10;
/** "(SAMPLE)" labels: only dev:local sets this, so staging and production never send isSample. */
export const sampleLabelsOn = () => String(process.env.MY_LEARNING_SAMPLE_LABELS || "").toLowerCase() === "true";
