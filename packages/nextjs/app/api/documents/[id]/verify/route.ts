import { gatewayUrl } from "@/lib/utils";
import { verifyDocument } from "@/server/attack";
import { canSeeDocument } from "@/server/documents";
import { HttpError, handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import { createHash } from "node:crypto";

export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

// Retrieves the file back from IPFS by CID and checks its SHA-256 against the value recorded at upload
// (and, for loan agreements, against the original anchored in the smart contract).
export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole();
  const { data: doc } = await createAdminClient()
    .from("documents")
    .select("*")
    .eq("id", (await params).id)
    .single();
  if (!doc) throw new HttpError(404, "Document not found.");
  if (!(await canSeeDocument(profile, doc))) throw new HttpError(404, "Document not found.");
  const started = Date.now();
  // Loan agreements are also checked against the CID written into the smart contract, so a database swap is caught.
  if (doc.kind === "agreement" && doc.loan_id) {
    const v = await verifyDocument(doc.id).catch(() => null);
    if (v)
      return ok({
        match: v.untouched,
        expected: v.original.sha256,
        actual: v.current.sha256,
        bytes: 0,
        ms: Date.now() - started,
        onchain: true,
      });
  }
  const res = await fetch(gatewayUrl(doc.cid), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new HttpError(502, `IPFS gateway returned ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return ok({
    match: sha256 === doc.sha256,
    expected: doc.sha256,
    actual: sha256,
    bytes: bytes.length,
    ms: Date.now() - started,
  });
});
