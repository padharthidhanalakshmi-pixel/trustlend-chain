import { cookies } from "next/headers";
import { GOOGLE_TICKET_COOKIE, checkPass, issueGoogleTicket } from "@/server/captcha";
import { fail, handler, ok } from "@/server/http";

// Called right before "Continue with Google": a solved captcha buys a ticket the OAuth callback will ask for.
export const POST = handler(async (req: Request) => {
  const { pass } = await req.json();
  if (!checkPass(pass, "picture") && !checkPass(pass, "digits"))
    return fail('Please complete the "I\'m not a robot" check first.', 400);
  const ticket = issueGoogleTicket();
  (await cookies()).set(GOOGLE_TICKET_COOKIE, ticket.value, {
    httpOnly: true,
    sameSite: "lax", // sent on Google's top-level redirect back to /auth/callback
    secure: process.env.NODE_ENV === "production",
    path: "/auth/callback",
    maxAge: ticket.maxAge,
  });
  return ok({ ok: true });
});
