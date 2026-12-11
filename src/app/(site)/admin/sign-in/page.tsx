import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthScreen from "@/app/(site)/sign-in/AuthScreen";
import SignInArt from "@/app/(site)/sign-in/SignInArt";
import { safeNextPath } from "@/lib/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "G-ventZ admin", robots: { index: false, follow: false } };

// The admin dashboard's own sign-in (gventz.com/admin/sign-in), in the same style as the public
// one. It sits outside the (portal) group so the dashboard layout, which sends signed-out visitors
// here, doesn't wrap it. Someone already signed in goes straight on, unless the API asked for a
// code sign-in (reason=code). Who gets into the dashboard
// is still decided by the API: the staff list (public.platform_staff) and two-step sign-in.
export default async function AdminSignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; reason?: string | string[] }> }) {
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  // reason=code: the API refused this session because it was made with a password (audit
  // 2026-12-11, S6). Show the form instead of bouncing back, so they can sign in with the code.
  if (user && sp.reason !== "code") {
    const next = safeNextPath(typeof sp.next === "string" ? sp.next : null, "/admin");
    redirect(next === "/admin" || next.startsWith("/admin/") || next.startsWith("/admin?") ? next : "/admin");
  }
  // English, like the rest of the admin pages (D69).
  const intro = (
    <div lang="en" style={{ display: "contents" }}>
      <p className="si-eyebrow">G-ventZ admin</p>
      <h1 className="si-title">Staff sign-in</h1>
      <p className="si-sub">For G-ventZ staff only. Use your @hivaprod.com address: we&apos;ll email you a 6-digit code, then you confirm with your two-step sign-in.</p>
    </div>
  );
  return <AuthScreen mode="signin" adminIntro={intro} art={<SignInArt />} />;
}
