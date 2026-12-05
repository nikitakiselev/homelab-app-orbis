import { parseProgress, PROGRESS_KEY, type Progress } from "./game/progress.ts";

type ProgressSession = {
  progress: Progress;
  save(progress: Progress): void;
  onActive(listener: (active: boolean) => void): void;
  close(): void;
};

const HANDSHAKE_INTERVAL = 200;
const HANDSHAKE_ATTEMPTS = 25;

export function connectProgress(browser: Window): Promise<ProgressSession> {
  const host = browser.top;
  if (!host || host === browser) {
    return Promise.resolve(standaloneProgress(browser));
  }

  return new Promise((resolve, reject) => {
    let hostOrigin: string | null = null;
    let active = true;
    let onActive: ((value: boolean) => void) | undefined;
    let attempts = 0;

    function close() {
      browser.clearInterval(timer);
      browser.removeEventListener("message", receive);
    }

    function receive({ data, origin, source }: MessageEvent) {
      if (source !== host || !data || typeof data !== "object") return;
      if (hostOrigin !== null) {
        if (origin === hostOrigin && data.type === "orbis:active" && typeof data.active === "boolean") {
          active = data.active;
          onActive?.(active);
        }
        return;
      }
      if (
        data.type !== "orbis:init" ||
        typeof data.active !== "boolean" ||
        (data.progress !== null && typeof data.progress !== "string") ||
        !(origin.startsWith("https://") || origin.startsWith("http://"))
      ) return;

      browser.clearInterval(timer);
      hostOrigin = origin;
      active = data.active;
      resolve({
        progress: parseProgress(data.progress),
        save: (progress) => host?.postMessage({ type: "orbis:save", progress: JSON.stringify(progress) }, origin),
        onActive(listener) {
          onActive = listener;
          onActive(active);
        },
        close,
      });
    }

    function requestProgress() {
      if (attempts === HANDSHAKE_ATTEMPTS) {
        close();
        reject(new Error("Не удалось загрузить прогресс из WebOS"));
        return;
      }
      attempts++;
      host?.postMessage({ type: "orbis:ready" }, "*");
    }

    const timer = browser.setInterval(requestProgress, HANDSHAKE_INTERVAL);
    browser.addEventListener("message", receive);
    requestProgress();
  });
}

function standaloneProgress(browser: Window): ProgressSession {
  let raw: string | null = null;
  try {
    raw = browser.localStorage.getItem(PROGRESS_KEY);
  } catch {
    // The game can run in a standalone browser with storage disabled.
  }
  return {
    progress: parseProgress(raw),
    save(progress) {
      try {
        browser.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
      } catch {
        // A standalone session can continue even when progress is temporary.
      }
    },
    onActive: (listener) => listener(true),
    close() {},
  };
}
