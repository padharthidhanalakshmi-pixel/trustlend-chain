import type { FactorContribution, LoanStatus, RiskCategory } from "@/types/app";

export const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;

export const dateTime = (s: string) =>
  new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const shortHash = (h?: string | null, n = 6) => (h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : "—");

const STATUS_STYLE: Record<LoanStatus, string> = {
  submitted: "bg-slate-100 text-slate-700",
  assessed: "bg-[#eef0ff] text-ocean",
  approved: "bg-sky-50 text-sky-700",
  rejected: "bg-red-50 text-red-700",
  disbursed: "bg-amber-50 text-amber-700",
  closed: "bg-emerald-50 text-emerald-700",
};
const STATUS_LABEL: Record<LoanStatus, string> = {
  submitted: "Submitted",
  assessed: "Awaiting decision",
  approved: "Approved",
  rejected: "Rejected",
  disbursed: "Repaying",
  closed: "Closed",
};

export function StatusBadge({ status }: { status: LoanStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

const RISK_STYLE: Record<RiskCategory, { chip: string; bar: string; text: string }> = {
  Low: { chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500", text: "text-emerald-600" },
  Medium: { chip: "bg-amber-50 text-amber-700 ring-amber-200", bar: "bg-amber-500", text: "text-amber-600" },
  High: { chip: "bg-red-50 text-red-700 ring-red-200", bar: "bg-red-500", text: "text-red-600" },
};

export function RiskBadge({ category }: { category?: RiskCategory | null }) {
  if (!category) return <span className="text-xs text-ink/40">—</span>;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${RISK_STYLE[category].chip}`}
    >
      <span className={`size-1.5 rounded-full ${RISK_STYLE[category].bar}`} />
      {category} risk
    </span>
  );
}

/** Semicircle credit-score gauge, 300–900. */
export function ScoreGauge({ score, category }: { score: number; category: RiskCategory }) {
  const t = Math.min(Math.max((score - 300) / 600, 0), 1);
  const angle = Math.PI * (1 - t);
  const x = 100 + 80 * Math.cos(angle);
  const y = 100 - 80 * Math.sin(angle);
  return (
    <div className="relative mx-auto w-full max-w-[240px]">
      <svg viewBox="0 0 200 115" className="w-full">
        <defs>
          <linearGradient id="gauge" x1="0" x2="1">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
        </defs>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#eef0ff" strokeWidth="16" strokeLinecap="round" />
        <path
          d="M20 100 A80 80 0 0 1 180 100"
          fill="none"
          stroke="url(#gauge)"
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${t * 251.3} 251.3`}
        />
        <circle cx={x} cy={y} r="9" fill="#fff" stroke="#4f5bd5" strokeWidth="4" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-4xl font-black tracking-tight text-ink">{score}</p>
        <p className={`text-sm font-bold ${RISK_STYLE[category].text}`}>{category} risk</p>
      </div>
    </div>
  );
}

/** Diverging bars: red pushes risk up, green pulls it down. */
export function FactorBars({ factors, limit = 9 }: { factors: FactorContribution[]; limit?: number }) {
  const max = Math.max(...factors.map(f => Math.abs(f.contribution)), 0.5);
  return (
    <ul className="space-y-2.5">
      {factors.slice(0, limit).map(f => {
        const w = (Math.abs(f.contribution) / max) * 50;
        const up = f.contribution > 0;
        return (
          <li key={f.key} className="grid grid-cols-[1fr_1.1fr] items-center gap-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{f.label}</p>
              <p className="text-xs text-ink/45">{f.display}</p>
            </div>
            <div className="relative h-6 rounded-lg bg-paper">
              <span className="absolute inset-y-0 left-1/2 w-px bg-mist" />
              <span
                className={`absolute inset-y-1 rounded-md ${up ? "bg-red-400/80" : "bg-emerald-400/80"}`}
                style={up ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
              />
              <span
                className={`absolute top-1/2 -translate-y-1/2 text-[10px] font-bold ${up ? "right-1.5 text-red-600" : "left-1.5 text-emerald-600"}`}
              >
                {up ? "+" : ""}
                {f.contribution.toFixed(2)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wider text-ink/45">{label}</p>
        {icon && (
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-ocean to-steel text-white">
            {icon}
          </span>
        )}
      </div>
      <p className="mt-3 text-2xl font-black tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink/50">{hint}</p>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-base font-extrabold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-ink/50">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-paper px-4 py-8 text-center text-sm text-ink/45">{children}</p>;
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">{children}</p>;
}
