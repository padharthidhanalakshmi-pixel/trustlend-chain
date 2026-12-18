"use client";

import { useState } from "react";
import { customer } from "@/lib/api";
import { notification } from "@/utils/scaffold-eth";
import { BellRing, Loader2, Mail, Play } from "lucide-react";

const OPTIONS = [
  ["10d", "10 days before"],
  ["5d", "5 days before"],
  ["2d", "2 days before"],
  ["1d", "1 day before"],
  ["1h", "1 hour before"],
  ["overdue", "Overdue"],
];

/** Admin: EMI reminder emails — what runs automatically, a manual run, and a sample to any inbox. */
export default function RemindersCard() {
  const [busy, setBusy] = useState<"run" | "sample" | null>(null);
  const [to, setTo] = useState("");
  const [t, setT] = useState("1d");
  const [last, setLast] = useState<string | null>(null);

  async function run() {
    setBusy("run");
    try {
      const r = await customer.runReminders();
      setLast(r.sent.length ? r.sent.join(" · ") : `Checked ${r.checked} active loan(s): nothing due yet.`);
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  async function sample() {
    setBusy("sample");
    try {
      await customer.sampleReminder(to, t);
      notification.success(`Sample reminder sent to ${to}`);
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="panel space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-bold text-navy">
            <BellRing className="size-4 text-ocean" /> EMI reminder emails
          </p>
          <p className="mt-1 max-w-xl text-sm text-ink/55">
            Borrowers are emailed (and notified in the app) <b>10 days, 5 days, 2 days, 1 day and 1 hour</b> before each
            EMI is due, and once if it goes overdue. The job runs automatically every 15 minutes.
          </p>
        </div>
        <button className="btn-line" disabled={busy !== null} onClick={run}>
          {busy === "run" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run now
        </button>
      </div>
      {last && <p className="rounded-xl bg-paper px-3 py-2 font-mono text-xs text-ink/60">{last}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-mist pt-4">
        <span className="text-sm text-ink/55">Send a sample to</span>
        <input
          className="field !w-60 !py-1.5"
          type="email"
          placeholder="you@example.com"
          value={to}
          onChange={e => setTo(e.target.value.trim())}
        />
        <select className="field !w-40 !py-1.5" value={t} onChange={e => setT(e.target.value)}>
          {OPTIONS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-main !py-1.5" disabled={busy !== null || !to.includes("@")} onClick={sample}>
          {busy === "sample" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} Send sample
        </button>
      </div>
    </div>
  );
}
