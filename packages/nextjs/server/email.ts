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

export type Mail = { to: string | string[]; subject: string; html: string; text?: string };

export async function sendEmail({ to, subject, html, text }: Mail) {
  const info = await transporter.sendMail({ from: `"${APP_NAME}" <${FROM}>`, to, subject, html, text });
  return { messageId: info.messageId };
}

/** Checks the SMTP login without sending anything. */
export const verifySmtp = () => transporter.verify();

/** Simple branded HTML wrapper for emails. */
export function emailLayout(title: string, body: string) {
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:32px;border:1px solid #e0e3fa;border-radius:16px">
  <h2 style="color:#1e1b4b;margin:0 0 16px">${title}</h2>
  <div style="color:#16142f;line-height:1.6">${body}</div>
  <p style="color:#6a82fb;font-size:12px;margin-top:32px">Sent by ${APP_NAME}</p>
</div>`;
}
