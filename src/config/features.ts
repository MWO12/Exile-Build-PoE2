/**
 * Feature flags. Challenge Mode is PoE1 only (its gem, gear and tree planners use PoE1
 * data), so the PoE2 fork hides it. The code stays to keep upstream merges possible.
 * Start with `VITE_CHALLENGE_MODE=true` to get it back.
 */
export const CHALLENGE_MODE_ENABLED = import.meta.env.VITE_CHALLENGE_MODE === "true";
