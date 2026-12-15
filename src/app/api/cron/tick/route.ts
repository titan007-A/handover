import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { runTimers } from "@/lib/escrow/sweeper";

export async function GET(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${env().CRON_SECRET}`)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runTimers());
}
