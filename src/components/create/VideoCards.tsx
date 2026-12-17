import Link from "next/link";
import type { Creation } from "@/lib/studio/creations";
import { LOOKS } from "@/lib/studio/brief";
import s from "./create.module.css";

const STATE = { waiting: "In line", working: "Being made", ready: "Ready", failed: "Did not work" } as const;

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// The real first picture once there is a file; until then the sample of its look.
const cover = (v: Creation) => {
  if (v.videoId) return `/api/create/${v.publicId}/file/cover`;
  const look = v.brief.look === "auto" ? "glow" : v.brief.look;
  return `/looks/${look}.webp`;
};

export function VideoCards({ videos }: { videos: Creation[] }) {
  return (
    <ul className={s.videos}>
      {videos.map((v) => (
        <li key={v.id}>
          <Link href={`/create/${v.publicId}`} data-state={v.status}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover(v)} alt="" width={360} height={640} loading="lazy" data-sample={v.videoId ? undefined : ""} />
            <span className={s.state}>{STATE[v.status]}</span>
            <b>{v.title}</b>
            <small>
              {LOOKS.find((l) => l.key === v.brief.look && l.key !== "auto")?.label ?? "Our choice"} · {day(v.createdAt)}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
