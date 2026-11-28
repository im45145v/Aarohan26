import { z } from "zod";

export class UploadRateLimitError extends Error {}

export async function requestUpload(input: { type: string; size: number; checksum: string }) {
  const response = await fetch("/api/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (response.status === 429) throw new UploadRateLimitError();
  if (!response.ok) throw new Error("Upload request failed.");
  return z.object({ key: z.string(), url: z.string().url() }).parse(await response.json());
}
