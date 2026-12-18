"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { predict } from "@/lib/risk";

/** One full-height chapter; its children fade, rise and un-blur in sequence when it enters the screen. */
export function Chapter({ id, children }: { id?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setInView(true), { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <section
      ref={ref}
      id={id}
      data-ch
      className="flex min-h-screen items-center py-[120px] pl-[calc(5vw+50px)] pr-[5vw] max-[900px]:pl-[5vw]"
    >
      <div className={`chapter max-w-[560px] ${inView ? "in" : ""}`}>{children}</div>
    </section>
  );
}

/** Dots on the left showing which chapter you're in (driven by the sculpture's scroll position). */
export function Rail({ count }: { count: number }) {
  const [on, setOn] = useState(0);
  useEffect(() => {
    const f = (e: Event) => setOn((e as CustomEvent<number>).detail);
    window.addEventListener("chapter", f);
    return () => window.removeEventListener("chapter", f);
  }, []);
  return (
    <div className="fixed left-[5vw] top-1/2 z-10 flex -translate-y-1/2 flex-col gap-3.5 max-[900px]:hidden">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`size-1.5 rounded-full transition duration-400 ${i === on ? "scale-[1.6] bg-honey shadow-[0_0_14px_#f2a65a]" : "bg-[#5e5248]"}`}
        />
      ))}
    </div>
  );
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** "Mad-lib" sentence feeding the real credit model; the verdict and reasons update as you type. */
export function StoryRisk() {
  const [v, setV] = useState({ inc: 60000, amt: 300000, ten: 24, emi: 8000, his: 85 });
  const r = useMemo(
    () =>
      predict(
        {
          monthly_income: Math.max(1, v.inc),
          existing_emi: Math.max(0, v.emi),
          on_time_ratio: Math.min(100, Math.max(0, v.his)) / 100,
          missed_payments_12m: v.his >= 95 ? 0 : v.his >= 80 ? 1 : 3,
          employment_years: 4,
          credit_utilization: 0.3,
          savings_months: 3,
        },
        Math.max(1000, v.amt),
        Math.min(60, Math.max(1, v.ten)),
      ),
    [v],
  );
  const color = r.category === "Low" ? "#9cc5a1" : r.category === "Medium" ? "#f2a65a" : "#e07a6a";
  const against = r.factors.filter(f => f.contribution > 0).slice(0, 2);
  const helps = r.factors.find(f => f.contribution < 0);
  const lit = Math.round(((r.score - 300) / 600) * 20);
  const box = (k: keyof typeof v, w = "5.2ch") => (
    <input
      type="number"
      value={v[k]}
      onChange={e => setV(s => ({ ...s, [k]: Number(e.target.value) }))}
      style={{ width: w }}
      className="border-b border-dashed border-ocean bg-transparent text-center text-honey outline-none [appearance:textfield] focus:border-solid focus:text-white [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
  return (
    <>
      <p className="mt-8 font-serif text-[clamp(26px,2.6vw,36px)] leading-[1.55] text-[#a89886]">
        Priya earns ₹{box("inc")} a month, wants ₹{box("amt", "6.2ch")} over {box("ten", "2.6ch")} months, already pays
        ₹{box("emi")} in EMIs, and has repaid {box("his", "2.6ch")}% on time.
      </p>
      <div className="mt-10 flex flex-wrap items-baseline gap-5">
        <span className="font-serif text-[110px] leading-[0.8]" style={{ color }}>
          {r.score}
        </span>
        <span className="font-serif text-[44px] italic" style={{ color }}>
          {r.category.toLowerCase()} risk
        </span>
      </div>
      <div className="mt-5 flex gap-1">
        {Array.from({ length: 20 }, (_, i) => (
          <i
            key={i}
            className="h-1 flex-1 rounded transition duration-400"
            style={{ background: i < lit ? color : "#5e5248" }}
          />
        ))}
      </div>
      <p className="mt-4 text-base leading-relaxed text-[#a89886]">
        {against.length ? (
          <>
            Holding her back:{" "}
            <b className="font-medium text-ink">{against.map(f => f.label.toLowerCase()).join(", then ")}</b>.{" "}
          </>
        ) : null}
        {helps && (
          <>
            Working in her favour: <b className="font-medium text-ink">{helps.label.toLowerCase()}</b>.
          </>
        )}{" "}
        <span className="font-mono text-xs">(trained model · probability of default {(r.pd * 100).toFixed(1)}%)</span>
      </p>
    </>
  );
}

const EVENTS = [
  "Priya verified with demo PAN",
  "Loan application submitted",
  "AI risk scored: low",
  "Lender approved ₹3,00,000",
  "Contract disbursed funds",
  "First repayment ₹14,200 received",
];
type Ev = { i: number; d: string; p: string; h: string };
async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

/** Six sealed events; edit one and verification points to exactly where history was changed. */
export function StoryLedger() {
  const [L, setL] = useState<Ev[]>([]);
  const [mark, setMark] = useState<{ bad?: number; ok?: boolean }>({});
  const [msg, setMsg] = useState<{ t: string; c?: string }>({ t: "" });
  const build = useCallback(async () => {
    const out: Ev[] = [];
    let p = "0".repeat(64);
    for (let i = 0; i < EVENTS.length; i++) {
      const h = await sha(i + EVENTS[i] + p);
      out.push({ i, d: EVENTS[i], p, h });
      p = h;
    }
    setL(out);
    setMark({});
    setMsg({ t: "Six events, sealed." });
  }, []);
  useEffect(() => {
    build();
  }, [build]);
  async function verify() {
    let p = "0".repeat(64);
    for (const b of L) {
      const h = await sha(b.i + b.d + p);
      if (h !== b.h || b.p !== p) {
        setMark({ bad: b.i });
        return setMsg({
          t: `✗ Someone changed event ${b.i + 1}. Everything after it no longer matches.`,
          c: "#e07a6a",
        });
      }
      p = b.h;
    }
    setMark({ ok: true });
    setMsg({ t: "✓ Every event matches its seal. History intact.", c: "#9cc5a1" });
  }
  return (
    <>
      <div className="relative mt-10 pl-[30px] before:absolute before:bottom-1.5 before:left-[5px] before:top-1.5 before:w-px before:bg-gradient-to-b before:from-ocean before:to-transparent">
        {L.map(b => {
          const bad = mark.bad !== undefined && b.i >= mark.bad;
          return (
            <div key={b.i} className={`relative py-2.5 transition ${bad ? "animate-[shake_.4s]" : ""}`}>
              <span
                className="absolute -left-[30px] top-[17px] size-[11px] rounded-full border transition"
                style={{
                  background: bad ? "#e07a6a" : mark.ok ? "#9cc5a1" : "#120e0b",
                  borderColor: bad ? "#e07a6a" : mark.ok ? "#9cc5a1" : "#f2a65a",
                  boxShadow: bad ? "0 0 14px #e07a6a" : mark.ok ? "0 0 12px #9cc5a1" : "none",
                }}
              />
              <div className="text-base" style={{ color: bad ? "#e07a6a" : undefined }}>
                {b.d}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#5e5248]">{b.h.slice(0, 40)}…</div>
            </div>
          );
        })}
      </div>
      <div className="mt-11 flex flex-wrap items-center gap-4">
        <button className="go" onClick={verify}>
          Verify history
        </button>
        <button
          className="story-link"
          onClick={() => {
            setL(l => l.map(b => (b.i === 3 ? { ...b, d: "Lender approved ₹9,00,000" } : b)));
            setMark({});
            setMsg({ t: "Event 4 edited quietly… now verify.", c: "#f2a65a" });
          }}
        >
          Change approval to ₹9,00,000
        </button>
        <button className="story-link" onClick={build}>
          Reset
        </button>
      </div>
      <p className="mt-6 min-h-5 font-mono text-[13px] tracking-[0.04em]" style={{ color: msg.c ?? "#a89886" }}>
        {msg.t}
      </p>
    </>
  );
}

/** Fingerprints a local file (nothing is uploaded) to show what content addressing means. */
export function StoryDrop() {
  const [out, setOut] = useState<{ name: string; hash: string } | null>(null);
  return (
    <>
      <label className="group mt-10 inline-flex cursor-pointer items-center gap-3.5 text-base text-ink">
        <span className="grid size-14 place-items-center rounded-full border border-dashed border-ocean text-[22px] transition duration-400 group-hover:rotate-90 group-hover:bg-ocean/10">
          ↑
        </span>
        Drop a sample agreement
        <input
          type="file"
          hidden
          onChange={async e => {
            const f = e.target.files?.[0];
            if (!f) return;
            const d = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
            setOut({ name: f.name, hash: [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("") });
          }}
        />
      </label>
      {out && (
        <p className="mt-7 max-w-[520px] break-all font-mono text-[13px] leading-[1.8] text-honey">
          {out.name}
          <br />
          sha256:{out.hash}
          <br />
          <span className="text-[#5e5248]">
            fingerprinted in your browser · in the app, files are pinned to IPFS and found by their CID
          </span>
        </p>
      )}
    </>
  );
}

/** Live platform numbers, counting up. */
export function Count({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let v = 0;
    const step = Math.max(1, Math.ceil(to / 40));
    const t = setInterval(() => {
      v = Math.min(to, v + step);
      setN(v);
      if (v >= to) clearInterval(t);
    }, 30);
    return () => clearInterval(t);
  }, [to]);
  return <>{n.toLocaleString("en-IN")}</>;
}

export { inr };
