import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GOOGLE_TICKET_COOKIE, checkGoogleTicket } from "@/server/captcha";
import { createClient } from "@/server/supabase";

// Google OAuth lands here with ?code=…; exchanging it sets the Supabase session cookies.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const rawNext = url.searchParams.get("next") ?? "/dashboard";
  // only allow same-site relative paths, never "//evil.com"
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  const oauthError = url.searchParams.get("error_description");
  if (oauthError) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(oauthError)}`, url.origin));

  // No captcha ticket → no session: bots with a Google account can't skip the "I'm not a robot" check.
  const store = await cookies();
  const ticket = store.get(GOOGLE_TICKET_COOKIE)?.value;
  store.delete({ name: GOOGLE_TICKET_COOKIE, path: "/auth/callback" });
  if (!checkGoogleTicket(ticket))
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent('Complete the "I\'m not a robot" check before continuing with Google.')}`,
        url.origin,
      ),
    );

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=Google sign-in failed. Please try again.", url.origin));
}
