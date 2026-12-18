import { setBlocked, userDetail } from "@/server/adminUsers";
import { fail, handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, { params }: Ctx) => {
  await requireRole("admin");
  return ok(await userDetail((await params).id));
});

/** { action: "block" | "unblock", reason } */
export const PATCH = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("admin");
  const { action, reason } = await req.json();
  if (action !== "block" && action !== "unblock") return fail("Choose block or unblock.");
  return ok(await setBlocked(profile, (await params).id, action === "block", String(reason ?? "")));
});
