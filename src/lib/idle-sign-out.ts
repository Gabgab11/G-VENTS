// Signing out after a period without activity (user request 2026-11-30: "Auto sign out after 5mins
// of no activity on the website"). Supabase can't do this: its inactivity timeout counts token
// refreshes, not clicks, and the session is only refreshed when the access token expires (an hour).
// So the browser decides: every tab shares one "last activity" time in localStorage, a minute's
// typing in one tab keeps the others signed in, and whichever tab sees the time run out signs out.
// The server-side session cookie ends with it, so every tab is signed out.
//
// No React and no DOM here, so the rules can be tested; src/components/IdleSignOut.tsx wires them up.

/** How long without activity before signing out. */
export const IDLE_LIMIT_MS = 5 * 60_000;
/** How long before that the "Still there?" warning appears. */
export const IDLE_WARNING_MS = 30_000;
/** Activity is written at most this often: pointer moves fire many times a second. */
export const ACTIVITY_WRITE_EVERY_MS = 5_000;

const KEY = "gventz_last_activity";

export type IdlePhase = "active" | "warning" | "expired";
export type IdleState = { phase: IdlePhase; msLeft: number };

/** Where the last activity time is kept: localStorage, shared by every tab of this site. */
export interface ActivityStore {
  read(): number | null;
  write(at: number): void;
  clear(): void;
}

/** The phase `now` falls in, given the last activity. */
export function idleState(lastActivity: number, now: number, limitMs = IDLE_LIMIT_MS, warningMs = IDLE_WARNING_MS): IdleState {
  const msLeft = Math.max(0, lastActivity + limitMs - now);
  return { phase: msLeft === 0 ? "expired" : msLeft <= warningMs ? "warning" : "active", msLeft };
}

/** A stored time, or null for anything that isn't one (missing, edited by hand, from the future). */
export function parseActivity(raw: string | null | undefined, now: number): number | null {
  if (!raw) return null;
  const at = Number(raw);
  // A time ahead of the clock would keep the session alive past the limit; a minute of clock skew
  // between tabs is the most that can happen honestly.
  return Number.isSafeInteger(at) && at > 0 && at <= now + 60_000 ? at : null;
}

/**
 * localStorage when the browser allows it; otherwise (private windows, blocked storage) a value kept
 * in memory, so the tab still signs out on its own, just without sharing activity with other tabs.
 */
export function browserActivityStore(now: () => number = Date.now): ActivityStore {
  let memory: number | null = null;
  const local = (): Storage | null => {
    try {
      return typeof window === "undefined" ? null : window.localStorage;
    } catch {
      return null;
    }
  };
  return {
    read() {
      try {
        const s = local();
        return s ? parseActivity(s.getItem(KEY), now()) : memory;
      } catch {
        return memory;
      }
    },
    write(at) {
      memory = at;
      try {
        local()?.setItem(KEY, String(at));
      } catch {
        // Storage full or blocked: the in-memory value still covers this tab.
      }
    },
    clear() {
      memory = null;
      try {
        local()?.removeItem(KEY);
      } catch {
        // As above.
      }
    },
  };
}

/** Whether a `storage` event from another tab concerns the activity time. */
export function isActivityKey(key: string | null): boolean {
  return key === KEY || key === null; // null: that tab cleared all of localStorage
}

export type IdleTracker = {
  /** Called once the page knows it's signed in: a fresh sign-in (nothing stored) starts the clock. */
  start(): IdleState;
  /** Reads the shared time: the tab's current phase. */
  check(): IdleState;
  /**
   * Input on the page. Counts only while active: once the warning shows, only "Stay signed in" (or
   * activity in another tab) keeps the session, and once expired nothing does. A laptop woken after
   * an hour must sign out on the first mouse move, not count it as activity.
   */
  activity(): IdleState;
  /** "Stay signed in" on the warning. Too late once expired. */
  stay(): IdleState;
};

export function createIdleTracker({
  store,
  now = Date.now,
  limitMs = IDLE_LIMIT_MS,
  warningMs = IDLE_WARNING_MS,
  writeEveryMs = ACTIVITY_WRITE_EVERY_MS,
}: {
  store: ActivityStore;
  now?: () => number;
  limitMs?: number;
  warningMs?: number;
  writeEveryMs?: number;
}): IdleTracker {
  const stateAt = (t: number): IdleState => {
    const last = store.read();
    // Nothing stored after start(): another tab saw the session end and cleared it. Nothing to time.
    return last === null ? { phase: "active", msLeft: limitMs } : idleState(last, t, limitMs, warningMs);
  };
  const record = (t: number): IdleState => {
    store.write(t);
    return idleState(t, t, limitMs, warningMs);
  };
  return {
    start() {
      const t = now();
      return store.read() === null ? record(t) : stateAt(t);
    },
    check: () => stateAt(now()),
    activity() {
      const t = now();
      const last = store.read();
      if (last === null) return stateAt(t);
      const state = idleState(last, t, limitMs, warningMs);
      if (state.phase !== "active") return state;
      // Writing on every event is wasteful; this can sign out up to writeEveryMs early, never late.
      return t - last >= writeEveryMs ? record(t) : state;
    },
    stay() {
      const t = now();
      const state = stateAt(t);
      return state.phase === "expired" ? state : record(t);
    },
  };
}

/**
 * For work that keeps someone busy without touching the page, like the door scanner reading
 * tickets: counts as activity, even while the warning shows (a scan is deliberate), unless the session
 * has already timed out or isn't being timed.
 */
export function noteActivity(store: ActivityStore = browserActivityStore(), now: number = Date.now()): void {
  const last = store.read();
  if (last !== null && idleState(last, now).phase !== "expired") store.write(now);
}

/** Where an idle sign-out lands: the sign-in page, which says why and returns to this page after. */
export function idleSignInPath(pathname: string, search: string): string {
  const next = `${pathname}${search}`;
  const params = new URLSearchParams({ reason: "idle" });
  if (next !== "/" && !next.startsWith("/sign-in") && !next.startsWith("/sign-up")) params.set("next", next);
  return `/sign-in?${params.toString()}`;
}
