import { handler } from "@/server/http";
import { lockerPdf } from "@/server/locker";
import { requireRole } from "@/server/roles";

// Downloads your own DigiLocker (demo) PDF. ?tampered=1 returns an edited copy to demonstrate a rejection.
export const GET = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const tampered = new URL(req.url).searchParams.get("tampered") === "1";
  const { name, bytes } = await lockerPdf(profile.id, tampered);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
});
