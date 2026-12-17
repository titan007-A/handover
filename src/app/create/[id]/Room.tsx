"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Looks } from "@/components/create/Looks";
import { Loop } from "@/components/create/Loop";
import { Preview, type PreviewHandle } from "@/components/create/Preview";
import { Voices } from "@/components/create/Voices";
import s from "@/components/create/create.module.css";
import { Button, LinkButton, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { labelOf, LOOKS, MAP_LOOKS, VOICES, type Look } from "@/lib/studio/brief";
import type { Step, VideoView } from "@/lib/studio/types";
import { askForChange, deleteVideo, makeVideoFile, setOption, tryAgain, undoChange } from "../actions";
import { useVideo } from "./useVideo";
import { Words } from "./Words";

type Props = { id: string; idea: string; look: Look; pictures: boolean; title: string; status: VideoView["state"] };

const REQUESTS = ["Make it shorter", "Make the first line stronger", "Use simpler words", "Make it funnier"];
const OTHER_LOOKS = LOOKS.map((l) => l.key).filter((k) => k !== "auto" && k !== "map");

export function Room({ id, idea, look, pictures, title, status }: Props) {
  const { view, content, lost, refresh } = useVideo(id);
  const [problem, setProblem] = useState<string>();
  const [busy, startBusy] = useTransition();
  const [request, setRequest] = useState("");
  const player = useRef<PreviewHandle>(null);

  function run(action: () => Promise<FormState>, then?: () => void) {
    setProblem(undefined);
    startBusy(async () => {
      const result = await action();
      if (!result.ok) setProblem(result.message);
      else then?.();
      await refresh();
    });
  }

  if (lost) {
    return (
      <div className={`wrap ${s.page}`}>
        <div className={s.empty}>
          <p>This video was deleted.</p>
          <LinkButton href="/create" variant="primary">Make a new one</LinkButton>
        </div>
      </div>
    );
  }

  const state = view?.state ?? status;
  const remove = (
    <button type="button" className={s.quiet} disabled={busy} onClick={() => window.confirm("Delete this video? It can't be brought back.") && run(() => deleteVideo(id))}>
      Delete this video
    </button>
  );

  // nothing to show yet: the first version is still being made, or could not be
  if (!content) {
    return (
      <div className={`wrap ${s.page}`}>
        <div className={s.making}>
          <div className={s.phone}>{look === "auto" ? <Loop look="glow" eager /> : <Loop look={look} eager />}</div>
          <div className={s.makingText}>
            <p className="kicker">Your idea</p>
            <h1 className={s.title}>{idea}</h1>
            {problem && <Notice tone="err">{problem}</Notice>}
            {state === "failed" ? (
              <>
                <Notice tone="err">{view?.error ?? "This video could not be made."}</Notice>
                <div className={s.row}>
                  <Button variant="primary" busy={busy} onClick={() => run(() => tryAgain(id))}>Try again</Button>
                  <LinkButton href={`/create?idea=${encodeURIComponent(idea)}`}>Change the idea</LinkButton>
                </div>
              </>
            ) : state === "ready" ? (
              <p>{view?.away ? "The studio is not answering right now. Your video is safe, and this page opens it as soon as the studio is back." : "Opening your video…"}</p>
            ) : (
              <>
                <Steps step={view?.step ?? null} pictures={view?.hasPictures ?? pictures} />
                <p className={s.calm}>
                  {view?.step === "waiting"
                    ? "The studio is busy or resting right now. Your idea is saved and starts by itself."
                    : "This usually takes two to eight minutes. You can close this page; the video will be in Your videos."}
                </p>
              </>
            )}
            {remove}
          </div>
        </div>
      </div>
    );
  }

  const working = state === "waiting" || state === "working";
  const still = busy || working || state === "failed";
  const map = content.look === "map";

  return (
    <div className={`wrap ${s.page}`}>
      <header className={s.pageHead}>
        <div>
          <Link href="/create/videos" className={s.back}>Your videos</Link>
          <h1 className={s.title}>{view?.title || title}</h1>
        </div>
        {view?.canUndo && (
          <Button size="small" disabled={still} onClick={() => run(() => undoChange(id))}>Undo last change</Button>
        )}
      </header>

      <div className={s.room}>
        <div className={s.left}>
          <Preview
            ref={player}
            data={content.player}
            sound={`/api/create/${id}/file/sound?v=${view?.version || "1"}`}
            busy={working ? <Changing step={view?.step ?? null} /> : undefined}
          />
          <Save id={id} view={view} disabled={still} onMake={() => run(() => makeVideoFile(id))} />
        </div>

        <div className={s.right}>
          {problem && <Notice tone="err">{problem}</Notice>}
          {view?.away && <Notice tone="info">The studio is not answering right now. Your video is safe; changes work again when it is back.</Notice>}
          {state === "failed" && (
            <Notice tone="err">
              That change did not work. <button type="button" className={s.inline} onClick={() => run(() => tryAgain(id))}>Try again</button>
              {view?.canUndo && <> or <button type="button" className={s.inline} onClick={() => run(() => undoChange(id))}>go back to how it was</button></>}.
            </Notice>
          )}

          <section className={s.card}>
            <h2>What should change?</h2>
            <form
              className={s.change}
              onSubmit={(e) => {
                e.preventDefault();
                if (request.trim()) run(() => askForChange(id, request), () => setRequest(""));
              }}
            >
              <textarea className={inputClass} rows={2} maxLength={500} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Say it in your own words, like “make the ending happier”" aria-label="What should change?" />
              <div className={s.chips}>
                {REQUESTS.map((text) => (
                  <button key={text} type="button" onClick={() => setRequest(text)}>{text}</button>
                ))}
              </div>
              <Button type="submit" variant="primary" disabled={still || !request.trim()}>Change it</Button>
            </form>
          </section>

          <details className={s.fold}>
            <summary>
              <span>Look</span>
              <small>{labelOf(LOOKS, content.look)}</small>
            </summary>
            <div>
              {map ? (
                <div className={s.pills}>
                  {MAP_LOOKS.map((m) => (
                    <label key={m.key}>
                      <input type="radio" name="map-look" checked={content.mapLook === m.key} disabled={still} onChange={() => run(() => setOption(id, { mapLook: m.key }))} />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <Looks value={content.look} keys={OTHER_LOOKS} disabled={still} onPick={(key) => run(() => setOption(id, { look: key }))} />
              )}
              <label className={s.tick}>
                <input type="checkbox" checked={view?.hasPictures ?? false} disabled={still} onChange={(e) => { const on = e.target.checked; run(() => setOption(id, { pictures: on })); }} />
                <span>
                  <b>Painted pictures</b>
                  <small>Takes a few minutes longer.</small>
                </span>
              </label>
            </div>
          </details>

          <VoiceFold key={content.voice} now={content.voice} disabled={still} onSave={(voice) => run(() => setOption(id, { voice }))} />

          <details className={s.fold}>
            <summary>
              <span>Words</span>
              <small>{content.scenes.length} scenes</small>
            </summary>
            <Words
              key={view?.version}
              id={id}
              title={view?.title || title}
              cta={content.cta}
              scenes={content.scenes}
              disabled={still}
              run={run}
              onPlay={(at) => player.current?.playFrom(at)}
            />
          </details>

          <Caption text={content.caption} />

          {(content.sources.length > 0 || content.doubts.length > 0) && (
            <details className={s.fold}>
              <summary>
                <span>Where the facts come from</span>
                <small>{content.sources.length} sources</small>
              </summary>
              <div>
                <p className="muted">A computer wrote this script. Check anything important before you post it.</p>
                {content.doubts.length > 0 && <ul>{content.doubts.map((d) => <li key={d}>{d}</li>)}</ul>}
                <ul className={s.sources}>
                  {content.sources.map((x) => (
                    <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer nofollow">{x.title || x.url}</a></li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          {remove}
        </div>
      </div>
    </div>
  );
}

const STEPS: { key: Step; label: string }[] = [
  { key: "script", label: "Writing the script" },
  { key: "pictures", label: "Painting the pictures" },
  { key: "voice", label: "Recording the voice" },
];

const waitingFor = (step: Step | null) => (step === "waiting" ? "Waiting for the studio" : "Waiting in line");

function Steps({ step, pictures }: { step: Step | null; pictures: boolean }) {
  const list = STEPS.filter((x) => x.key !== "pictures" || pictures || step === "pictures");
  const at = list.findIndex((x) => x.key === step);
  return (
    <ol className={s.steps} aria-live="polite">
      {at < 0 && <li data-state="now">{waitingFor(step)}</li>}
      {list.map((x, i) => (
        <li key={x.key} data-state={i < at ? "done" : i === at ? "now" : "next"}>{x.label}</li>
      ))}
    </ol>
  );
}

// Over the old version while a change is made. Which steps a change needs depends on the change.
function Changing({ step }: { step: Step | null }) {
  return (
    <p className={s.changing} role="status">
      {STEPS.find((x) => x.key === step)?.label ?? waitingFor(step)}
    </p>
  );
}

function Save({ id, view, disabled, onMake }: { id: string; view: VideoView | null; disabled: boolean; onMake: () => void }) {
  const file = view?.file ?? { state: "none", progress: 0 };
  const done = Math.round(file.progress * 100);
  if (file.state === "ready") {
    return (
      <div className={s.save}>
        <a className={s.download} href={`/api/create/${id}/file/video?download`} download>Download the video</a>
        <p>An MP4 for Reels, Shorts and TikTok. Keep a copy: files are cleared after a few days, and you can make it again here.</p>
      </div>
    );
  }
  if (file.state === "making") {
    return (
      <div className={s.save} role="status">
        <div className={s.bar}><span style={{ width: `${Math.max(4, done)}%` }} /></div>
        <p>Making your file… {done}%. You can close this page.</p>
      </div>
    );
  }
  return (
    <div className={s.save}>
      <Button variant="primary" block disabled={disabled} onClick={onMake}>{file.state === "failed" ? "Try the file again" : "Get the video"}</Button>
      <p>{file.state === "failed" ? "The file could not be made. Your video is fine; please try again." : "Happy with it? We make the file in about a minute or two."}</p>
    </div>
  );
}

function VoiceFold({ now, disabled, onSave }: { now: string; disabled: boolean; onSave: (key: string) => void }) {
  const [pick, setPick] = useState(now);
  return (
    <details className={s.fold}>
      <summary>
        <span>Voice</span>
        <small>{labelOf(VOICES, now)}</small>
      </summary>
      <div>
        <Voices name="new-voice" value={pick} onPick={setPick} auto={false} />
        <Button variant="primary" size="small" disabled={disabled || pick === now} onClick={() => onSave(pick)}>Use {labelOf(VOICES, pick)}</Button>
      </div>
    </details>
  );
}

function Caption({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  if (!text) return null;
  return (
    <section className={s.card}>
      <header>
        <h2>Caption for your post</h2>
        <Button
          size="small"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </header>
      <p className={s.caption}>{text}</p>
    </section>
  );
}
