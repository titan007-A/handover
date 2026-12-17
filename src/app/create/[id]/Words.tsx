"use client";

import { useState } from "react";
import { Button, Field, inputClass, labelClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import type { SceneView } from "@/lib/studio/types";
import { askForChange, editWords } from "../actions";
import s from "@/components/create/create.module.css";

type Row = SceneView & { from: number };
type Props = {
  id: string;
  title: string;
  cta: string;
  scenes: SceneView[];
  disabled: boolean;
  run: (action: () => Promise<FormState>, then?: () => void) => void;
  onPlay: (at: number) => void;
};

// Every line that is said or shown, scene by scene.
export function Words({ id, title, cta, scenes, disabled, run, onPlay }: Props) {
  const [rows, setRows] = useState<Row[]>(() => scenes.map((x, from) => ({ ...x, from })));
  const [name, setName] = useState(title);
  const [end, setEnd] = useState(cta);
  const [touched, setTouched] = useState(false);

  const edit = (next: Row[]) => {
    setRows(next);
    setTouched(true);
  };
  const put = (i: number, row: Partial<Row>) => edit(rows.map((r, n) => (n === i ? { ...r, ...row } : r)));
  const move = (i: number, by: number) => {
    const next = [...rows];
    next.splice(i + by, 0, ...next.splice(i, 1));
    edit(next);
  };

  const save = () =>
    run(() =>
      editWords(id, {
        title: name,
        cta: end,
        scenes: rows.map((r) => ({ from: r.from, say: r.say, fields: Object.fromEntries(r.fields.map((f) => [f.key, f.value])) })),
      }),
    );

  return (
    <div className={s.words}>
      <Field label="Title" name="video-title" maxLength={90} value={name} onChange={(e) => { setName(e.target.value); setTouched(true); }} />
      <ol>
        {rows.map((row, i) => (
          <li key={row.from}>
            <div className={s.sceneHead}>
              <b>Scene {i + 1}</b>
              <span>
                {row.start !== null && !touched && <button type="button" onClick={() => onPlay(row.start!)}>Play</button>}
                {!touched && <button type="button" disabled={disabled} onClick={() => run(() => askForChange(id, "", row.from))}>Write again</button>}
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move scene ${i + 1} up`}>↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move scene ${i + 1} down`}>↓</button>
                <button type="button" onClick={() => edit(rows.filter((_, n) => n !== i))} disabled={rows.length === 1} aria-label={`Remove scene ${i + 1}`}>Remove</button>
              </span>
            </div>
            <label>
              <span className={labelClass}>The voice says</span>
              <textarea className={inputClass} rows={2} maxLength={600} value={row.say} onChange={(e) => put(i, { say: e.target.value })} />
            </label>
            {row.fields.length > 0 && (
              <div className={s.shown}>
                {row.fields.map((f, n) => (
                  <label key={f.key}>
                    <span>{f.label}</span>
                    <input className={inputClass} maxLength={f.max} value={f.value} onChange={(e) => put(i, { fields: row.fields.map((x, m) => (m === n ? { ...x, value: e.target.value } : x)) })} />
                  </label>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <Field label="Last line on screen" name="video-cta" maxLength={90} value={end} onChange={(e) => { setEnd(e.target.value); setTouched(true); }} />
      <div className={s.row}>
        <Button variant="primary" disabled={disabled || !touched} onClick={save}>Save the words</Button>
        {touched && <span className="muted">The voice is recorded again after you save.</span>}
      </div>
    </div>
  );
}
