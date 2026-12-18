"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import { LogOut } from "lucide-react";

export default function SignOutButton() {
  const router = useRouter();
  return (
    <button
      title="Sign out"
      className="btn-line !px-3"
      onClick={async () => {
        await createClient().auth.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      <LogOut className="size-4" />
    </button>
  );
}
