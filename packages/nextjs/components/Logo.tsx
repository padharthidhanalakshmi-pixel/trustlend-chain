import Link from "next/link";

/** Editorial wordmark: "Trust" in cream, italic honey "Lend". */
export default function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`font-serif text-[28px] leading-none tracking-[0.01em] ${light ? "text-white" : "text-navy"}`}
    >
      Trust<i className="text-honey">Lend</i>
    </Link>
  );
}
