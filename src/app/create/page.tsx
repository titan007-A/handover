import type { Metadata } from "next";
import Link from "next/link";
import { VideoCards } from "@/components/create/VideoCards";
import s from "@/components/create/create.module.css";
import { currentUser } from "@/lib/auth/session";
import { briefSchema, type Brief } from "@/lib/studio/brief";
import { studioSet } from "@/lib/studio/client";
import { creationsOf, leftToday } from "@/lib/studio/creations";
import { Maker } from "./Maker";

export const metadata: Metadata = {
  title: "Make an animated video",
  description: "Type an idea and get a finished vertical video: script, voice, animation, music and captions. Change anything in plain words, then download it.",
};

const choices = briefSchema.omit({ idea: true });

// An idea can come in the address, from someone who had to sign in first.
function startFrom(query: Record<string, string | string[] | undefined>): Brief {
  const idea = typeof query.idea === "string" ? query.idea.slice(0, 300) : "";
  return { idea, ...choices.parse(query) };
}

export default async function CreatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const [left, latest] = user ? await Promise.all([leftToday(user), creationsOf(user.id, 4)]) : [null, []];

  return (
    <div className={`wrap ${s.page}`}>
      <Maker start={startFrom(await searchParams)} left={left} open={studioSet()} />
      {latest.length > 0 && (
        <section className={s.latest}>
          <header>
            <h2>Your latest videos</h2>
            <Link href="/create/videos">See all</Link>
          </header>
          <VideoCards videos={latest} />
        </section>
      )}
    </div>
  );
}
