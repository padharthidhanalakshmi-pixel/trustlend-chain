import { APP_NAME } from "@/lib/config";
import "server-only";

/** Verification-code email (inline styles so it renders in every mail client). */
const COPY = {
  signup: {
    title: "Verify your email",
    intro: `use this code to finish creating your ${APP_NAME} account.`,
    ignore: "If you didn't try to sign up",
  },
  reset: {
    title: "Reset your password",
    intro: `use this code to reset your ${APP_NAME} password.`,
    ignore: "If you didn't ask to reset your password",
  },
  pin: {
    title: "Reset your payment PIN",
    intro: `use this code to set a new ${APP_NAME} payment PIN. Your PAN card (demo) has already been checked.`,
    ignore: "If you didn't ask to change your PIN, someone may know your password — change it now. Otherwise",
  },
};
const PURPOSE = { signup: "verification", reset: "password reset", pin: "payment PIN reset" } as const;

export function otpEmail(name: string, code: string, kind: keyof typeof COPY = "signup") {
  const copy = COPY[kind];
  const digits = code
    .split("")
    .map(
      d =>
        `<td style="width:44px;height:54px;border:1px solid #e0e3fa;border-radius:10px;background:#f5f6ff;text-align:center;font:700 26px ui-monospace,Menlo,monospace;color:#1e1b4b">${d}</td>`,
    )
    .join('<td style="width:8px"></td>');

  const html = `<!doctype html><html><body style="margin:0;background:#f5f6ff;padding:32px 12px;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border:1px solid #e0e3fa;border-radius:16px;overflow:hidden">
      <tr><td style="background:linear-gradient(135deg,#1e1b4b,#4f5bd5 55%,#6a82fb);padding:28px 32px">
        <span style="display:inline-block;width:34px;height:34px;border-radius:9px;background:#ffffff22;color:#fff;font-weight:800;text-align:center;line-height:34px">${APP_NAME.charAt(0)}</span>
        <span style="color:#fff;font-weight:700;font-size:17px;margin-left:10px;vertical-align:middle">${APP_NAME}</span>
      </td></tr>
      <tr><td style="padding:32px">
        <h1 style="margin:0 0 8px;font-size:22px;color:#1e1b4b">${copy.title}</h1>
        <p style="margin:0 0 24px;color:#6e6a86;font-size:15px;line-height:1.6">Hi ${escapeHtml(name || "there")}, ${copy.intro}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px"><tr>${digits}</tr></table>
        <p style="margin:0;color:#6e6a86;font-size:13px;line-height:1.6">This code expires in <b>10 minutes</b>. ${copy.ignore}, you can safely ignore this email.</p>
      </td></tr>
      <tr><td style="border-top:1px solid #e8e6ff;padding:16px 32px;color:#a09ec0;font-size:12px">For your security, never share this code with anyone.</td></tr>
    </table>
  </td></tr></table></body></html>`;

  const text = `Your ${APP_NAME} ${PURPOSE[kind]} code is ${code}. It expires in 10 minutes.`;
  return {
    subject: `${code} is your ${APP_NAME} ${PURPOSE[kind]} code`,
    html,
    text,
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
