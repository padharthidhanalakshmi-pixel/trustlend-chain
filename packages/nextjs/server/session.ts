import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const PROTECTED = [
  "/dashboard",
  "/digilocker",
  "/loans",
  "/identity",
  "/model",
  "/admin",
  "/audit",
  "/onboarding",
  "/borrow",
  "/transactions",
  "/credit",
  "/policy",
  "/documents",
  "/calculator",
  "/account",
];
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

export async function updateSession(request: NextRequest) {
  // If Supabase falls back to the Site URL, the OAuth ?code= lands on "/" — hand it to the callback route.
  const code = request.nextUrl.searchParams.get("code");
  if (code && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    url.search = `?code=${encodeURIComponent(code)}&next=/dashboard`;
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: toSet => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Local JWT check (ES256 + cached JWKS): no round trip to Supabase Auth on every page view.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;
  const path = request.nextUrl.pathname;
  // Accounts with an authenticator app stay "half signed in" until the 6-digit code is entered.
  const needsCode = user ? await needsSecondStep(supabase) : false;

  if ((!user || needsCode) && PROTECTED.some(p => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", path);
    if (needsCode) url.searchParams.set("step", "code");
    return NextResponse.redirect(url);
  }
  if (user && !needsCode && AUTH_PAGES.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

/** True when the account has a verified authenticator but this session has not passed it yet (aal1 → aal2). */
export async function needsSecondStep(supabase: SupabaseClient) {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.nextLevel === "aal2" && data.currentLevel !== "aal2";
}
