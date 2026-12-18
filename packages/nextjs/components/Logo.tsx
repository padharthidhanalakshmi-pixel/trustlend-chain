import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export default function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight">
      <span className="relative grid size-8 place-items-center rounded-lg bg-gradient-to-br from-steel via-ocean to-navy shadow-md shadow-navy/20">
        <svg
          viewBox="0 0 24 24"
          className="size-4 text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 2 3 7v10l9 5 9-5V7z" />
          <path d="m3 7 9 5 9-5M12 12v10" />
        </svg>
      </span>
      <span className={light ? "text-white" : "text-navy"}>{APP_NAME}</span>
    </Link>
  );
}
