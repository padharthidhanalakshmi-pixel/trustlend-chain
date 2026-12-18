import { ok } from "@/server/http";

export const GET = () => ok({ status: "ok", time: new Date().toISOString() });
