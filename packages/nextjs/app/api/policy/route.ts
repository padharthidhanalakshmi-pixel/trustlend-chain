import { getPolicy, setPolicy } from "@/server/credit";
import { fail, handler, ok } from "@/server/http";
import { getSession, requireRole } from "@/server/roles";

export const GET = handler(async () => {
  if (!(await getSession())) return fail("Sign in first.", 401);
  return ok(await getPolicy());
});

export const PUT = handler(async (req: Request) => {
  const { profile } = await requireRole("admin");
  const { ladder } = await req.json();
  return ok(await setPolicy(profile.id, ladder));
});
