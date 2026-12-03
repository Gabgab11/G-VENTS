import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_WRITE_EVERY_MS,
  IDLE_LIMIT_MS,
  IDLE_WARNING_MS,
  browserActivityStore,
  createIdleTracker,
  idleSignInPath,
  idleState,
  isActivityKey,
  noteActivity,
  parseActivity,
  type ActivityStore,
} from "./idle-sign-out";

/** One localStorage shared by every "tab" in a test, with a count of writes. */
function sharedStore(initial: number | null = null): ActivityStore & { writes: number } {
  let value = initial;
  return {
    writes: 0,
    read: () => value,
    write(at) { value = at; this.writes++; },
    clear: () => { value = null; },
  };
}

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

describe("idle sign-out rules", () => {
  it("is 5 minutes with a 30-second warning", () => {
    expect(IDLE_LIMIT_MS).toBe(300_000);
    expect(IDLE_WARNING_MS).toBe(30_000);
  });

  it("phases: active, then warning for the last 30 seconds, then expired at exactly 5 minutes", () => {
    expect(idleState(0, 0)).toEqual({ phase: "active", msLeft: 300_000 });
    expect(idleState(0, 269_999).phase).toBe("active");
    expect(idleState(0, 270_000)).toEqual({ phase: "warning", msLeft: 30_000 });
    expect(idleState(0, 299_999).phase).toBe("warning");
    expect(idleState(0, 300_000)).toEqual({ phase: "expired", msLeft: 0 });
    expect(idleState(0, 9_000_000)).toEqual({ phase: "expired", msLeft: 0 });
  });

  it("reads only real times from storage: not junk, not a time well ahead of the clock", () => {
    const now = 1_700_000_000_000;
    expect(parseActivity(String(now - 5), now)).toBe(now - 5);
    expect(parseActivity(String(now + 30_000), now)).toBe(now + 30_000); // clock skew between tabs
    for (const raw of [null, undefined, "", "abc", "-1", "0", "1.5", "1e400", String(now + 3_600_000)]) {
      expect(parseActivity(raw, now), String(raw)).toBeNull();
    }
  });

  it("a fresh sign-in starts the clock", () => {
    const store = sharedStore();
    const c = clock();
    expect(createIdleTracker({ store, now: c.now }).start().phase).toBe("active");
    expect(store.read()).toBe(c.now());
  });

  it("coming back to a page after more than 5 minutes signs out, and the first mouse move doesn't save it", () => {
    const c = clock();
    const store = sharedStore(c.now());
    c.advance(60 * 60_000); // laptop asleep for an hour
    const tracker = createIdleTracker({ store, now: c.now });
    expect(tracker.start().phase).toBe("expired");
    expect(tracker.activity().phase).toBe("expired");
    expect(tracker.stay().phase).toBe("expired");
    expect(store.writes).toBe(0);
  });

  it("activity keeps the session, writing at most every 5 seconds", () => {
    const store = sharedStore();
    const c = clock();
    const tracker = createIdleTracker({ store, now: c.now });
    tracker.start();
    for (let i = 0; i < 100; i++) {
      c.advance(100);
      tracker.activity();
    }
    expect(store.writes).toBe(1 + Math.floor(10_000 / ACTIVITY_WRITE_EVERY_MS)); // start + one per 5 s
    c.advance(IDLE_LIMIT_MS - ACTIVITY_WRITE_EVERY_MS - 1);
    expect(tracker.check().phase).not.toBe("expired");
  });

  it("once the warning shows, only Stay signed in keeps the session", () => {
    const store = sharedStore();
    const c = clock();
    const tracker = createIdleTracker({ store, now: c.now });
    tracker.start();
    c.advance(IDLE_LIMIT_MS - 10_000);
    expect(tracker.check().phase).toBe("warning");
    expect(tracker.activity().phase).toBe("warning"); // a stray mouse move doesn't dismiss it
    expect(tracker.stay()).toEqual({ phase: "active", msLeft: IDLE_LIMIT_MS });
    c.advance(IDLE_LIMIT_MS);
    expect(tracker.check().phase).toBe("expired");
  });

  it("activity in another tab keeps this tab signed in and closes its warning", () => {
    const store = sharedStore();
    const c = clock();
    const here = createIdleTracker({ store, now: c.now });
    const there = createIdleTracker({ store, now: c.now });
    here.start();
    c.advance(IDLE_LIMIT_MS - IDLE_WARNING_MS - 10_000);
    there.activity();
    c.advance(20_000); // this tab alone would be in its warning now
    expect(here.check().phase).toBe("active");
    c.advance(IDLE_LIMIT_MS - IDLE_WARNING_MS);
    expect(here.check().phase).toBe("warning");
    there.stay(); // "Stay signed in" clicked in the other tab
    expect(here.check().phase).toBe("active");
  });

  it("stops timing when a signed-out page clears the time, instead of signing out on a stale one", () => {
    const store = sharedStore();
    const c = clock();
    const tracker = createIdleTracker({ store, now: c.now });
    tracker.start();
    store.clear();
    c.advance(IDLE_LIMIT_MS * 3);
    expect(tracker.check().phase).toBe("active");
    expect(tracker.activity().phase).toBe("active");
    expect(store.read()).toBeNull();
  });

  it("PBT: never signs out within 5 minutes (less the write interval) of input that counted, never later than 5 minutes after it", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: IDLE_LIMIT_MS * 2 }), { maxLength: 40 }), fc.integer({ min: 0, max: IDLE_LIMIT_MS * 2 }), (gaps, wait) => {
        const store = sharedStore();
        const c = clock();
        const tracker = createIdleTracker({ store, now: c.now });
        tracker.start();
        let lastCounted = c.now();
        let expired = false;
        for (const gap of gaps) {
          c.advance(gap);
          const before = tracker.check().phase;
          const after = tracker.activity().phase;
          if (before === "expired") { expired = true; break; }
          if (before === "active" && after === "active") lastCounted = c.now();
        }
        if (expired) return;
        c.advance(wait);
        const idleFor = c.now() - lastCounted;
        const phase = tracker.check().phase;
        if (idleFor < IDLE_LIMIT_MS - ACTIVITY_WRITE_EVERY_MS) expect(phase).not.toBe("expired");
        if (idleFor >= IDLE_LIMIT_MS) expect(phase).toBe("expired");
      }),
    );
  });

  it("the door scanner's scans count, even during the warning, but can't revive an ended session", () => {
    const c = clock();
    const store = sharedStore(c.now());
    c.advance(IDLE_LIMIT_MS - 5_000);
    noteActivity(store, c.now());
    expect(store.read()).toBe(c.now());
    c.advance(IDLE_LIMIT_MS);
    noteActivity(store, c.now());
    expect(store.read()).toBe(c.now() - IDLE_LIMIT_MS);
    const untimed = sharedStore();
    noteActivity(untimed, c.now());
    expect(untimed.read()).toBeNull();
  });

  it("without localStorage (here, no window) the tab still times itself in memory", () => {
    const store = browserActivityStore(() => 5_000);
    expect(store.read()).toBeNull();
    store.write(4_000);
    expect(store.read()).toBe(4_000);
    store.clear();
    expect(store.read()).toBeNull();
  });

  it("reacts to other tabs' changes to the time, or to localStorage being cleared", () => {
    expect(isActivityKey("gventz_last_activity")).toBe(true);
    expect(isActivityKey(null)).toBe(true);
    expect(isActivityKey("gventz_theme")).toBe(false);
  });

  it("lands on sign-in, saying why and returning to the page after", () => {
    expect(idleSignInPath("/host/events/abc", "?tab=orders")).toBe("/sign-in?reason=idle&next=%2Fhost%2Fevents%2Fabc%3Ftab%3Dorders");
    expect(idleSignInPath("/", "")).toBe("/sign-in?reason=idle");
    expect(idleSignInPath("/sign-in", "?next=/x")).toBe("/sign-in?reason=idle");
    expect(idleSignInPath("/admin/orders", "")).toBe("/admin/sign-in?reason=idle&next=%2Fadmin%2Forders");
  });
});
