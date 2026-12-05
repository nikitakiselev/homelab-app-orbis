export const PROGRESS_KEY = "homelab-orbis";
const LEVEL_COUNT = 10;

export type Progress = {
  /** Highest level the player may start. */
  unlocked: number;
  best: Record<number, { score: number; stars: number }>;
  sound: boolean;
  music: boolean;
};

export function parseProgress(raw: string | null): Progress {
  const progress: Progress = {
    unlocked: 1,
    best: {},
    sound: true,
    music: true,
  };
  if (!raw) return progress;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return progress;
  }
  if (!value || typeof value !== "object") return progress;
  const data = value as Record<string, unknown>;
  if (typeof data.unlocked === "number" && Number.isFinite(data.unlocked)) {
    progress.unlocked = Math.max(
      1,
      Math.min(LEVEL_COUNT, Math.floor(data.unlocked)),
    );
  }
  if (typeof data.sound === "boolean") progress.sound = data.sound;
  if (typeof data.music === "boolean") progress.music = data.music;
  if (data.best && typeof data.best === "object") {
    for (const [key, item] of Object.entries(data.best)) {
      const id = Number(key);
      const entry = item as { score?: unknown; stars?: unknown } | null;
      if (
        Number.isInteger(id) &&
        id >= 1 &&
        id <= LEVEL_COUNT &&
        entry &&
        typeof entry.score === "number" &&
        typeof entry.stars === "number"
      ) {
        progress.best[id] = {
          score: Math.max(0, Math.floor(entry.score)),
          stars: Math.max(1, Math.min(3, Math.floor(entry.stars))),
        };
      }
    }
  }
  return progress;
}

/** Records a won level: opens the next one and keeps the best score and stars. */
export function recordResult(
  progress: Progress,
  level: number,
  score: number,
  stars: number,
): Progress {
  const old = progress.best[level];
  return {
    ...progress,
    unlocked: Math.min(LEVEL_COUNT, Math.max(progress.unlocked, level + 1)),
    best: {
      ...progress.best,
      [level]: {
        score: Math.max(score, old?.score ?? 0),
        stars: Math.max(stars, old?.stars ?? 0),
      },
    },
  };
}
