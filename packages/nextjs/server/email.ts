import { APP_NAME } from "@/lib/config";
import nodemailer from "nodemailer";
import "server-only";

// Brevo SMTP relay. Credentials live in .env.local (never NEXT_PUBLIC_).
const transporter = nodemailer.createTransport({
  host: process.env.BREVO_SMTP_HOST ?? "smtp-relay.brevo.com",
  port: Number(process.env.BREVO_SMTP_PORT ?? 587),
  secure: false, // STARTTLS on 587
  auth: {
    user: process.env.BREVO_SMTP_USER_3,
    pass: process.env.BREVO_SMTP_PASSWORD_3,
  },
});

const FROM = process.env.BREVO_FROM_EMAIL_3!;

export type Mail = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

export async function sendEmail({ to, subject, html, text, attachments }: Mail) {
  const info = await transporter.sendMail({ from: `"${APP_NAME}" <${FROM}>`, to, subject, html, text, attachments });
  return { messageId: info.messageId };
}

/** Checks the SMTP login without sending anything. */
export const verifySmtp = () => transporter.verify();

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.dhanadev.tech";

/** Branded HTML wrapper for emails (inline styles so it renders in every mail client). */
export function emailLayout(title: string, body: string, cta?: { label: string; href: string }) {
  const button = cta
    ? `<p style="margin:28px 0 0"><a href="${cta.href.startsWith("http") ? cta.href : SITE_URL + cta.href}" style="display:inline-block;background:linear-gradient(120deg,#ffd39a,#f2a65a);color:#1d140c;text-decoration:none;font-weight:600;padding:13px 26px;border-radius:999px">${cta.label}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f4eadb;padding:32px 12px;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fffaf2;border:1px solid #ead8bf;border-radius:18px;overflow:hidden">
      <tr><td style="background:#120e0b;padding:24px 32px">
        <span style="font-family:Georgia,serif;font-size:24px;color:#f4eadb">Trust<i style="color:#ffd39a">Lend</i></span>
      </td></tr>
      <tr><td style="padding:32px">
        <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-weight:400;font-size:28px;color:#120e0b">${title}</h1>
        <div style="color:#4a3f36;font-size:15px;line-height:1.7">${body}</div>
        ${button}
      </td></tr>
      <tr><td style="border-top:1px solid #ead8bf;padding:16px 32px;color:#a08c78;font-size:12px">
        Sent by ${APP_NAME} · a hackathon demo on the Sepolia test network — no real money moves.
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

/** Emails a user by id. Skips undeliverable demo/test addresses. Never throws. */
export async function mailUser(
  userId: string | null | undefined,
  subject: string,
  body: string,
  cta?: { label: string; href: string },
) {
  if (!userId) return false;
  try {
    const { createAdminClient } = await import("./supabaseAdmin");
    const { data } = await createAdminClient().from("profiles").select("email").eq("id", userId).single();
    const to = data?.email as string | undefined;
    if (!to || /\.(test|demo)$/.test(to)) return false;
    await sendEmail({ to, subject, html: emailLayout(subject, body, cta) });
    return true;
  } catch (e) {
    console.error("mail", e);
    return false;
  }
}
