/** A 3D rupee coin that flips while a payment or blockchain step is running. */
export function Coin3D({ size = 88, label }: { size?: number; label?: string }) {
  const face =
    "absolute inset-0 grid place-items-center rounded-full font-black text-white [backface-visibility:hidden] " +
    "bg-[radial-gradient(circle_at_30%_25%,#fff1d6,#ffd39a_35%,#f2a65a_70%,#b4602e_95%)] " +
    "shadow-[inset_0_0_0_5px_rgb(255_255_255/0.35),inset_0_-8px_16px_rgb(60_30_10/0.35)]";
  return (
    <div className="flex flex-col items-center gap-3" role="status" aria-label={label ?? "Working"}>
      <div style={{ perspective: 600 }}>
        <div className="relative animate-coin [transform-style:preserve-3d]" style={{ width: size, height: size }}>
          <div className={face} style={{ fontSize: size * 0.45 }}>
            ₹
          </div>
          <div className={`${face} [transform:rotateY(180deg)]`} style={{ fontSize: size * 0.2 }}>
            TL
          </div>
        </div>
      </div>
      <div className="h-2 animate-float-shadow rounded-full bg-ocean/40 blur-[3px]" style={{ width: size * 0.7 }} />
      {label && <p className="text-sm font-bold text-navy">{label}</p>}
    </div>
  );
}

/** Placeholder shaped like the customer home while it loads. */
export function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <div className="skeleton h-4 w-28" />
        <div className="skeleton h-8 w-72" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div style={{ perspective: 900 }}>
          <div className="skeleton h-60 rounded-[28px] [transform:rotateX(6deg)_rotateY(-6deg)] shadow-[0_30px_60px_rgb(0_0_0/0.12)]" />
        </div>
        <div className="panel space-y-4 p-6">
          <div className="skeleton h-4 w-32" />
          <div className="skeleton h-10 w-40" />
          <div className="skeleton h-4 w-56" />
          <div className="skeleton mt-6 h-11 w-full" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton h-20" />
        ))}
      </div>
      <div className="panel space-y-3 p-6">
        {[0, 1, 2].map(i => (
          <div key={i} className="flex items-center gap-3">
            <div className="skeleton size-10 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-3.5 w-1/2" />
              <div className="skeleton h-3 w-1/3" />
            </div>
            <div className="skeleton h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Generic list / panel placeholder. */
export function PanelSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="panel space-y-4 p-6" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-5 w-40" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="skeleton size-10 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/3" />
            <div className="skeleton h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
