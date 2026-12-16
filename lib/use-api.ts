"use client";

// A React hook that loads one API endpoint and, optionally, keeps it fresh by asking again every
// few seconds ("polling"). This is how leaderboards update live: no websockets, just a new
// request every ~5 seconds while a round is live (docs/04-architecture.md, "Live updates").
//
//   const { data, error, loading } = useApi<RoundLeaderboard>("/editions/2027/...", 5000);
//
// `refreshMs` is how often to ask again, or null to ask only once. Polling also pauses while the
// browser tab is hidden (no point updating a page nobody looks at, and it saves the server work
// on finals night), and catches up as soon as the tab is visible again.

import { useEffect, useState } from "react";
import { ApiRequestError, getJson } from "./api-client";

type ApiState<T> = {
  path: string | null; // which request this state belongs to
  data?: T;
  error?: ApiRequestError;
};

export type ApiResult<T> = {
  data: T | undefined; // the latest good answer (kept while a later refresh fails)
  error: ApiRequestError | undefined; // the latest failure, cleared by the next success
  loading: boolean; // true until the first answer (or failure) for this path
  reload: () => void; // ask again now, e.g. after the page changed something
};

export function useApi<T>(path: string | null, refreshMs: number | null = null): ApiResult<T> {
  const [state, setState] = useState<ApiState<T>>({ path: null });
  // Bumped by reload(). It is one of the effect's inputs below, so changing it starts a new load.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (path === null) {
      return;
    }
    const currentPath = path;

    // `cancelled` stops a slow answer from an old request overwriting newer state after the
    // page moved on (another path, or the component was removed).
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // True while a request is waiting for its answer. There must only ever be one chain of
    // load -> wait -> load; a second load() started meanwhile would start a second chain.
    let inFlight = false;

    async function load() {
      inFlight = true;
      try {
        const data = await getJson<T>(currentPath);
        if (!cancelled) {
          setState({ path: currentPath, data });
        }
      } catch (caught) {
        const error =
          caught instanceof ApiRequestError ? caught : new ApiRequestError("INTERNAL_ERROR", 0);
        if (!cancelled) {
          // Keep the last good data for this path: a dropped connection during a live round
          // should show slightly old results with a warning, not an empty page.
          setState((previous) => ({
            path: currentPath,
            data: previous.path === currentPath ? previous.data : undefined,
            error,
          }));
        }
      }
      inFlight = false;
      scheduleNext();
    }

    function scheduleNext() {
      if (cancelled || refreshMs === null) {
        return;
      }
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") {
          void load();
        }
        // When hidden, do nothing now: onVisible() below reloads when the tab comes back.
      }, refreshMs);
    }

    function onVisible() {
      // If a request is already running, it schedules the next one when it finishes.
      if (document.visibilityState === "visible" && refreshMs !== null && !inFlight) {
        clearTimeout(timer);
        void load();
      }
    }

    void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path, refreshMs, version]);

  // State left over from another path (the page just changed) does not count.
  const isCurrent = state.path === path;
  return {
    data: isCurrent ? state.data : undefined,
    error: isCurrent ? state.error : undefined,
    loading: path !== null && !isCurrent,
    reload: () => setVersion((previous) => previous + 1),
  };
}

// How often pages refresh while results can change.
export const LIVE_REFRESH_MS = 5000;

// Is a round in a state where its results can still change? "closed" counts: admins may still
// correct results while they check them before finalizing.
export function canChange(status: string): boolean {
  return status === "live" || status === "closed";
}
