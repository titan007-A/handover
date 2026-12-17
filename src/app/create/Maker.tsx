"use client";

import { useActionState, useState } from "react";
import { Looks } from "@/components/create/Looks";
import { Voices } from "@/components/create/Voices";
import { Button, Notice } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { IDEAS, KINDS, LENGTHS, type Brief } from "@/lib/studio/brief";
import { startVideo } from "./actions";
import s from "@/components/create/create.module.css";

const SHOWN = 3;
const MAX = 300;

export function Maker({ start, left, open }: { start: Brief; left: number | null; open: boolean }) {
  const [state, action, pending] = useActionState(startVideo, {} as FormState);
  const [idea, setIdea] = useState(start.idea);
  const [look, setLook] = useState(start.look);
  const [voice, setVoice] = useState<string>(start.voice);
  const [kind, setKind] = useState<string>(start.kind);
  const [length, setLength] = useState<string>(start.length);
  const [pictures, setPictures] = useState(start.pictures);
  const [turn, setTurn] = useState(0);

  const ideas = IDEAS[look];
  const shown = Array.from({ length: SHOWN }, (_, i) => ideas[(turn + i) % ideas.length]!);
  const chosen = [kind, length, voice].filter((v) => v !== "auto").length + (pictures ? 1 : 0);
  const none = left === 0;

  return (
    <form action={action} className={s.maker} noValidate>
      <div className={s.ask}>
        <h1 className={s.title}>
          <label htmlFor="idea">What is your video about?</label>
        </h1>
        <div className={s.box}>
          <textarea
            id="idea"
            name="idea"
            rows={3}
            maxLength={MAX}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="One line is enough. We write the script, record the voice and draw it."
            aria-invalid={state.errors?.idea ? true : undefined}
            aria-describedby={state.errors?.idea ? "idea-err" : undefined}
          />
          <div className={s.ideas}>
            <span>Try one:</span>
            {shown.map((text) => (
              <button key={text} type="button" onClick={() => setIdea(text)}>
                {text}
              </button>
            ))}
            <button type="button" className={s.other} onClick={() => setTurn((n) => n + SHOWN)}>
              Other ideas
            </button>
          </div>
        </div>
        {state.errors?.idea && (
          <p id="idea-err" className={s.problem} role="alert">
            {state.errors.idea}
          </p>
        )}
      </div>

      <div className={s.part}>
        <h2>Pick a look</h2>
        <Looks value={look} onPick={setLook} />
      </div>

      <details className={s.more}>
        <summary>
          <span>More choices</span>
          <small>{chosen ? `${chosen} chosen` : "Voice, length, type. You can skip these."}</small>
        </summary>
        <div className={s.moreBody}>
          <Pills title="Length" name="length" list={LENGTHS} value={length} onPick={setLength} />
          <Pills title="Type" name="kind" list={KINDS} value={kind} onPick={setKind} />
          <fieldset>
            <legend>Voice</legend>
            <Voices name="voice" value={voice} onPick={setVoice} />
          </fieldset>
          <label className={s.tick}>
            <input type="checkbox" name="pictures" checked={pictures} onChange={(e) => setPictures(e.target.checked)} />
            <span>
              <b>Painted pictures</b>
              <small>Adds a painted picture to each scene. It takes a few minutes longer.</small>
            </span>
          </label>
        </div>
      </details>

      <div className={s.go}>
        {state.message && <Notice tone="err">{state.message}</Notice>}
        <Button type="submit" variant="primary" busy={pending} disabled={!open || none} className={s.big}>
          {pending ? "Starting…" : "Make my video"}
        </Button>
        <p>
          {!open
            ? "Video making is not open yet. Please come back soon."
            : none
              ? "You have used today's videos. You can make more tomorrow."
              : left === null
                ? "Free. You can change everything afterwards."
                : `Free. ${left} left today. You can change everything afterwards.`}
        </p>
      </div>
    </form>
  );
}

type PillsProps = { title: string; name: string; list: readonly { key: string; label: string }[]; value: string; onPick: (key: string) => void };

function Pills({ title, name, list, value, onPick }: PillsProps) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className={s.pills}>
        {list.map((o) => (
          <label key={o.key}>
            <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onPick(o.key)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
