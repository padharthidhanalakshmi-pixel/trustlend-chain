import ICONS from "./captchaIcons.json";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import "server-only";

/**
 * Self-hosted image captcha: no third-party keys. The digits are drawn as jittered strokes
 * (not SVG <text>), so the answer is not readable from the markup. The answer travels only
 * inside an HMAC, bound to an expiry, and is checked on the server before login.
 */
const LENGTH = 5;
const TTL_MS = 3 * 60 * 1000;
const W = 180;
const H = 60;

// Seven-segment layout on a 0..1 box: a top, b top-right, c bottom-right, d bottom, e bottom-left, f top-left, g middle.
const SEG: Record<string, [number, number, number, number]> = {
  a: [0, 0, 1, 0],
  b: [1, 0, 1, 0.5],
  c: [1, 0.5, 1, 1],
  d: [0, 1, 1, 1],
  e: [0, 0.5, 0, 1],
  f: [0, 0, 0, 0.5],
  g: [0, 0.5, 1, 0.5],
};
const DIGITS: Record<string, string> = {
  "0": "abcdef",
  "1": "bc",
  "2": "abged",
  "3": "abgcd",
  "4": "fgbc",
  "5": "afgcd",
  "6": "afgedc",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
};

const secret = () => {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error("OTP_SECRET is not set");
  return s;
};
const sign = (answer: string, exp: number) =>
  createHmac("sha256", secret()).update(`captcha:${answer}:${exp}`).digest("base64url");

const jitter = (n: number) => n + (Math.random() - 0.5) * 2.4;
// Warm amber / cream / rose tones to match the dark site theme.
const hue = () => `hsl(${randomInt(10, 45)} ${randomInt(60, 90)}% ${randomInt(58, 78)}%)`;

function glyph(d: string, x: number) {
  const w = 20;
  const h = 34;
  const y = 13 + randomInt(0, 6);
  const rot = randomInt(-14, 15);
  const skew = randomInt(-10, 11);
  const color = hue();
  const lines = [...DIGITS[d]]
    .map(s => {
      const [x1, y1, x2, y2] = SEG[s];
      return `M${jitter(x1 * w).toFixed(1)} ${jitter(y1 * h).toFixed(1)}L${jitter(x2 * w).toFixed(1)} ${jitter(y2 * h).toFixed(1)}`;
    })
    .join("");
  return `<path transform="translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2}) skewX(${skew})" d="${lines}" stroke="${color}" stroke-width="${(3 + Math.random()).toFixed(1)}" stroke-linecap="round" fill="none"/>`;
}

function noise() {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += `<path d="M${randomInt(0, W)} ${randomInt(0, H)}Q${randomInt(0, W)} ${randomInt(0, H)} ${randomInt(0, W)} ${randomInt(0, H)}" stroke="${hue()}" stroke-opacity="0.35" stroke-width="${randomInt(1, 3)}" fill="none"/>`;
  }
  for (let i = 0; i < 40; i++) {
    out += `<circle cx="${randomInt(0, W)}" cy="${randomInt(0, H)}" r="${(Math.random() * 1.6 + 0.4).toFixed(1)}" fill="${hue()}" fill-opacity="0.4"/>`;
  }
  return out;
}

export function createCaptcha() {
  const answer = Array.from({ length: LENGTH }, () => String(randomInt(0, 10))).join("");
  const exp = Date.now() + TTL_MS;
  const glyphs = [...answer].map((d, i) => glyph(d, 16 + i * 32 + randomInt(-3, 4))).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" rx="10" fill="#241b15"/>${noise()}${glyphs}</svg>`;
  return {
    image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    token: `${exp}.${sign(answer, exp)}`,
  };
}

export function checkCaptcha(token: unknown, answer: unknown) {
  if (typeof token !== "string" || typeof answer !== "string") return false;
  const [expStr, mac] = token.split(".");
  const exp = Number(expStr);
  if (!exp || !mac || Date.now() > exp) return false;
  const expected = Buffer.from(sign(answer.trim(), exp));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ───────────── picture captcha (customers): "tap every picture of a car" ─────────────
// Icon shapes are Lucide's (ISC licence), redrawn with a random tilt, size, colour and noise in every tile,
// so the same picture never looks the same twice. Which tiles are correct travels only inside the HMAC.

type IconNode = [string, Record<string, string>][];
const PICTURES = ICONS as unknown as Record<string, IconNode>;
const LABELS: Record<string, string> = {
  coin: "coins",
  house: "house",
  car: "car",
  tree: "tree",
  phone: "phone",
  umbrella: "umbrella",
  bike: "cyclist",
  plane: "plane",
  fish: "fish",
  key: "key",
};
const TILES = 9;
const TILE = 84;

const pickAnswer = (picks: number[]) => `p:${[...picks].sort((a, b) => a - b).join(",")}`;

function shuffle<T>(xs: T[]) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function tile(name: string) {
  const s = (0.75 + Math.random() * 0.35).toFixed(2);
  const r = randomInt(-30, 31);
  const dx = (Math.random() - 0.5) * 3;
  const dy = (Math.random() - 0.5) * 3;
  const shape = PICTURES[name]
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ")}/>`,
    )
    .join("");
  let noise = "";
  for (let i = 0; i < 4; i++)
    noise += `<path d="M${randomInt(0, 25)} ${randomInt(0, 25)}Q${randomInt(0, 25)} ${randomInt(0, 25)} ${randomInt(0, 25)} ${randomInt(0, 25)}" stroke="${hue()}" stroke-opacity="0.22" stroke-width="${(0.4 + Math.random() * 0.6).toFixed(1)}" fill="none"/>`;
  for (let i = 0; i < 14; i++)
    noise += `<circle cx="${(Math.random() * 24).toFixed(1)}" cy="${(Math.random() * 24).toFixed(1)}" r="${(Math.random() * 0.5 + 0.15).toFixed(2)}" fill="${hue()}" fill-opacity="0.4"/>`;
  const bg = `hsl(${randomInt(18, 32)} ${randomInt(20, 35)}% ${randomInt(11, 17)}%)`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}" viewBox="0 0 24 24">` +
    `<rect width="24" height="24" fill="${bg}"/>${noise}` +
    `<g transform="translate(${12 + dx} ${12 + dy}) rotate(${r}) scale(${s}) translate(-12 -12)" fill="none" stroke="${hue()}" stroke-width="${(1.6 + Math.random() * 0.8).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round">${shape}</g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function createPictureCaptcha() {
  const names = Object.keys(PICTURES);
  const target = names[randomInt(0, names.length)];
  const others = names.filter(n => n !== target);
  const count = randomInt(2, 5); // 2–4 correct tiles
  const correct = shuffle([...Array(TILES).keys()]).slice(0, count);
  const tiles = [...Array(TILES).keys()].map(i =>
    tile(correct.includes(i) ? target : others[randomInt(0, others.length)]),
  );
  const exp = Date.now() + TTL_MS;
  return { kind: "picture" as const, label: LABELS[target], tiles, token: `${exp}.${sign(pickAnswer(correct), exp)}` };
}

export function checkPictureCaptcha(token: unknown, picks: unknown) {
  if (!Array.isArray(picks) || picks.length > TILES) return false;
  if (!picks.every(p => Number.isInteger(p) && p >= 0 && p < TILES)) return false;
  return checkCaptcha(token, pickAnswer([...new Set(picks as number[])]));
}

// ───────────── pass token ─────────────
// Solving a challenge (POST /api/auth/captcha) returns a short-lived pass, like the tick in "I'm not a robot".
// Login then only needs the pass; it is bound to the kind of challenge, so staff and customers can't swap them.
const PASS_TTL_MS = 2 * 60 * 1000;
export type CaptchaKind = "picture" | "digits";

export function issuePass(kind: CaptchaKind) {
  const exp = Date.now() + PASS_TTL_MS;
  return { pass: `${exp}.${sign(`pass:${kind}`, exp)}`, expiresAt: exp };
}

export function checkPass(pass: unknown, kind: CaptchaKind) {
  return checkCaptcha(pass, `pass:${kind}`);
}

export function checkDigitCaptcha(token: unknown, answer: unknown) {
  return typeof answer === "string" && /^\d{5}$/.test(answer.trim()) && checkCaptcha(token, answer);
}

// ───────────── Google sign-in ticket ─────────────
// "Continue with Google" leaves the site, so the captcha pass is swapped for a 10-minute ticket in an httpOnly
// cookie; /auth/callback refuses any Google sign-in that comes back without it.
export const GOOGLE_TICKET_COOKIE = "tl_google_ticket";
const TICKET_TTL_MS = 10 * 60 * 1000;

export function issueGoogleTicket() {
  const exp = Date.now() + TICKET_TTL_MS;
  return { value: `${exp}.${sign("google-ticket", exp)}`, maxAge: TICKET_TTL_MS / 1000 };
}

export function checkGoogleTicket(ticket: unknown) {
  return checkCaptcha(ticket, "google-ticket");
}
