import { HttpError } from "./http";
import "server-only";

const API = "https://api.pinata.cloud/pinning";
const auth = () => ({ Authorization: `Bearer ${process.env.PINATA_JWT}` });

async function parse(res: Response) {
  const data = await res.json();
  if (!res.ok) throw new HttpError(502, data?.error?.details ?? data?.error ?? "Pinata error");
  return { cid: data.IpfsHash as string, size: data.PinSize as number };
}

export async function pinFile(file: File, meta: Record<string, string> = {}) {
  const body = new FormData();
  body.append("file", file, file.name);
  body.append("pinataMetadata", JSON.stringify({ name: file.name, keyvalues: meta }));
  return parse(await fetch(`${API}/pinFileToIPFS`, { method: "POST", headers: auth(), body }));
}

export async function pinJSON(content: unknown, name = `data-${Date.now()}.json`) {
  return parse(
    await fetch(`${API}/pinJSONToIPFS`, {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ pinataContent: content, pinataMetadata: { name } }),
    }),
  );
}
