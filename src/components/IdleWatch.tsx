"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/design";
import { Dialog, DialogContent } from "@/design/client";
import {
  browserActivityStore,
  createIdleTracker,
  IDLE_LIMIT_MS,
  idleSignInPath,
  isActivityKey,
  type IdleState,
} from "@/lib/idle-sign-out";
import { signOutAndReload } from "@/lib/use-sign-out";

// The idle timer for a signed-in page (loaded by IdleSignOut): input on the page, other tabs'
// activity, a check every second, and the warning dialog.

const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

/** Same phase, and in the warning the same whole second: nothing to re-render. */
function sameState(a: IdleState, b: IdleState): boolean {
  return a.phase === b.phase && (a.phase !== "warning" || Math.ceil(a.msLeft / 1000) === Math.ceil(b.msLeft / 1000));
}

export default function IdleWatch() {
  const t = useTranslations("common.idle");
  const tracker = useMemo(() => createIdleTracker({ store: browserActivityStore() }), []);
  const [state, setState] = useState<IdleState>({ phase: "active", msLeft: IDLE_LIMIT_MS });
  const leaving = useRef(false);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    void signOutAndReload(idleSignInPath(window.location.pathname, window.location.search));
  }, []);

  const show = useCallback(
    (next: IdleState) => {
      if (next.phase === "expired") leave();
      setState((prev) => (sameState(prev, next) ? prev : next));
    },
    [leave],
  );

  useEffect(() => {
    const check = () => show(tracker.check());
    const onActivity = () => show(tracker.activity());
    // Another tab's activity (or its sign-out) changes the shared time.
    const onStorage = (e: StorageEvent) => { if (isActivityKey(e.key)) check(); };
    const options = { capture: true, passive: true } as const;

    show(tracker.start());
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, options);
    window.addEventListener("storage", onStorage);
    // Timers in hidden tabs and sleeping laptops are paused: look again when the page comes back.
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    const timer = setInterval(check, 1000);
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, options);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      clearInterval(timer);
    };
  }, [tracker, show]);

  const stay = () => show(tracker.stay());
  const seconds = Math.ceil(state.msLeft / 1000);
  return (
    // Closing the dialog any way (Escape, the close button, a click outside) is "Stay signed in".
    <Dialog open={state.phase === "warning"} onOpenChange={(open) => { if (!open) stay(); }}>
      <DialogContent
        title={t("title")}
        description={t("description", { minutes: IDLE_LIMIT_MS / 60_000 })}
        closeLabel={t("stay")}
        footer={
          <>
            <Button variant="ghost" onClick={leave}>{t("signOut")}</Button>
            <Button variant="primary" onClick={stay} autoFocus>{t("stay")}</Button>
          </>
        }
      >
        {/* Not live: a screen reader announcing every second would drown out the buttons. */}
        <p>{t("countdown", { seconds })}</p>
      </DialogContent>
    </Dialog>
  );
}
