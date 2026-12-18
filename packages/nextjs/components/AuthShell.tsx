import Link from "next/link";
import Landing from "./landing/Landing";
import { X } from "lucide-react";

/**
 * Sign-in / sign-up / reset open as a dialog on top of the home page: the story and its 3D sculpture
 * stay visible (dimmed) behind the card, and the close button goes back to the home page.
 */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden inert>
        <Landing />
      </div>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-[rgb(10_7_5/0.55)] backdrop-blur-[3px]"
      >
        <div className="flex min-h-full items-center justify-center px-4 py-10">
          <div className="relative w-full max-w-md animate-fade-up rounded-[28px] border border-mist bg-[rgb(28_22_18/0.82)] p-8 shadow-[0_40px_120px_-20px_rgb(0_0_0/0.8)] backdrop-blur-xl sm:p-10">
            <Link
              href="/"
              aria-label="Close"
              className="absolute right-5 top-5 grid size-9 place-items-center rounded-full text-ink/50 transition hover:bg-white/5 hover:text-ink"
            >
              <X className="size-5" />
            </Link>
            {children}
            <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[#5e5248]">
              Sepolia testnet · simulated funds only
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
