import { z } from "zod";
import type { Plan, PlanScene, PlanVisual, SceneView } from "./types";

// A scene has some thirty fields. These are the ones a person can read on screen, by the kind
// of scene, with the words we use for them.
const SHOWN: Record<string, [key: string, label: string][]> = {
  title: [["text", "Headline"], ["kicker", "Small line above"]],
  stat: [["value", "Number"], ["suffix", "Unit"], ["text", "What it counts"]],
  icons: [["text", "Caption"]],
  list: [["text", "Title"]],
  place: [["text", "Place"], ["detail", "Detail"]],
  quote: [["text", "Quote"], ["by", "Who said it"]],
  reveal: [["text", "Question"], ["answer", "Answer"]],
  dots: [["value", "Word or number"], ["text", "Caption"]],
  country: [["text", "Country"]],
  scene: [["text", "Title"], ["detail", "Red note"]],
};

const ITEMS: Record<string, [key: "text" | "value" | "year", label: string][]> = {
  compare: [["text", "Side"], ["value", "Value"]],
  list: [["text", "Point"]],
  timeline: [["year", "Year"], ["text", "What happened"]],
  country: [["text", "Card"]],
};

const MAX = 120;
const str = (v: unknown) => (typeof v === "string" ? v : "");

function fieldsOf(v: PlanVisual): SceneView["fields"] {
  const own = (SHOWN[v.kind] ?? []).map(([key, label]) => ({ key, label, value: str(v[key]), max: MAX }));
  const items = (ITEMS[v.kind] ? (v.items ?? []) : []).flatMap((item, i) =>
    ITEMS[v.kind]!.map(([key, label]) => ({ key: `items.${i}.${key}`, label: `${label} ${i + 1}`, value: str(item[key]), max: MAX })),
  );
  const said = (v.kind === "scene" ? (v.actors ?? []) : []).map((a, i) => ({ key: `actors.${i}.says`, label: `${a.name || "Person"} says`, value: str(a.says), max: 60 }));
  // an empty field is one this scene does not use, apart from the main one
  return [...own.filter((f, i) => i === 0 || f.value), ...items.filter((f) => f.value), ...said];
}

export const scenesOf = (plan: Plan, starts: { start: number }[]): SceneView[] =>
  plan.scenes.map((scene, i) => ({ say: scene.narration, fields: fieldsOf(scene.visual), start: starts[i]?.start ?? null }));

export const editSchema = z.object({
  title: z.string().trim().min(1).max(90),
  cta: z.string().trim().max(90),
  scenes: z
    .array(z.object({ from: z.number().int().min(0).max(30), say: z.string().trim().min(1, "A scene needs something to say.").max(600), fields: z.record(z.string().max(30), z.string().max(MAX)) }))
    .min(1, "Keep at least one scene.")
    .max(24),
});
export type Edit = z.infer<typeof editSchema>;

// Writes the edited words back into the full plan. Only fields a scene really shows can change.
export function applyEdit(plan: Plan, edit: Edit): Plan {
  const scenes = edit.scenes.flatMap(({ from, say, fields }): PlanScene[] => {
    const old = plan.scenes[from];
    if (!old) return [];
    const scene = structuredClone(old);
    scene.narration = say;
    for (const { key } of fieldsOf(old.visual)) {
      const value = fields[key];
      if (value === undefined) continue;
      const [list, index, name] = key.split(".");
      if (name === undefined) scene.visual[key] = value.trim();
      else {
        const row = (list === "items" ? scene.visual.items : scene.visual.actors)?.[Number(index)] as Record<string, unknown> | undefined;
        if (row) row[name] = value.trim();
      }
    }
    return [scene];
  });
  return { ...plan, title: edit.title, cta: edit.cta, scenes };
}
