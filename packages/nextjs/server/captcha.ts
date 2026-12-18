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
const hue = () => `hsl(${randomInt(215, 260)} ${randomInt(45, 75)}% ${randomInt(28, 45)}%)`;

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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" rx="10" fill="#eef0ff"/>${noise()}${glyphs}</svg>`;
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
