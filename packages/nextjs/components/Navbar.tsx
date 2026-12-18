import Link from "next/link";
import Logo from "./Logo";
import { createClient } from "@/server/supabase";
import { ArrowRight } from "lucide-react";

export default async function Navbar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <header className="sticky top-4 z-50 px-4">
      <nav className="mx-auto flex h-14 max-w-5xl items-center justify-between rounded-2xl border border-white/60 bg-white/80 px-4 shadow-[0_12px_32px_rgb(79_91_213/0.14)] backdrop-blur-xl">
        <Logo />
        <div className="hidden items-center gap-7 text-sm font-medium text-ink/60 md:flex">
          <a href="#features" className="hover:text-navy">
            Features
          </a>
          <a href="#how" className="hover:text-navy">
            How it works
          </a>
          <a href="#roles" className="hover:text-navy">
            Roles
          </a>
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <Link href="/dashboard" className="btn-main !py-2">
              Dashboard <ArrowRight className="size-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden rounded-xl border-[1.5px] border-ocean/20 bg-white/80 px-4 py-2 text-sm font-bold text-navy transition hover:-translate-y-px hover:border-ocean hover:bg-[#eef0ff] sm:block"
              >
                Log in
              </Link>
              <Link href="/signup" className="btn-main !py-2">
                Get started
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
