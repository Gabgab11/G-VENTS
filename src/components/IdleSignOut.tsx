"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { browserActivityStore } from "@/lib/idle-sign-out";
import { useSessionAnswer } from "@/lib/use-session";

// Signs out after 5 minutes without activity, with a "Still there?" warning 30 seconds before
// (src/lib/idle-sign-out.ts has the rules). On every page, in both root layouts. The timer and its
// dialog load only for signed-in visitors, so signed-out pages pay just for this check (NFR-18).
const IdleWatch = dynamic(() => import("./IdleWatch"), { ssr: false });

export default function IdleSignOut() {
  const session = useSessionAnswer();
  const signedIn = session?.signedIn === true;
  useEffect(() => {
    // A signed-out page stops the clock, so the next sign-in starts afresh instead of finding the
    // last session's time and signing straight out again.
    if (session && !session.signedIn) browserActivityStore().clear();
  }, [session]);
  return signedIn ? <IdleWatch /> : null;
}
