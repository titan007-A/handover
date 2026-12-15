import { readLocal } from "@/lib/storage";

// Serves uploads in local development. In production images live on Vercel Blob.
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const name = key.join("/");
  if (!/^[a-z0-9/_-]+\.webp$/i.test(name)) return new Response("Not found", { status: 404 });
  const data = await readLocal(name).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
