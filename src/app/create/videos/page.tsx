import { after } from "next/server";
import { VideoCards } from "@/components/create/VideoCards";
import s from "@/components/create/create.module.css";
import { LinkButton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { maybeSweep } from "@/lib/escrow/sweeper";
import { catchUp, creationsOf } from "@/lib/studio/creations";
import { Refresh } from "./Refresh";

export const metadata = { title: "Your videos" };

export default async function VideosPage() {
  const user = await requireUser("/create/videos");
  await catchUp(user.id);
  const videos = await creationsOf(user.id);
  after(maybeSweep);

  return (
    <div className={`wrap ${s.page}`}>
      <header className={s.pageHead}>
        <h1 className={s.title}>Your videos</h1>
        {videos.length > 0 && <LinkButton href="/create" variant="primary" size="small">New video</LinkButton>}
      </header>
      {videos.some((v) => v.status === "waiting" || v.status === "working") && <Refresh />}
      {videos.length > 0 ? (
        <VideoCards videos={videos} />
      ) : (
        <div className={s.empty}>
          <p>Nothing here yet. Your first video starts with one line about what you want to show.</p>
          <LinkButton href="/create" variant="primary">Make a video</LinkButton>
        </div>
      )}
    </div>
  );
}
