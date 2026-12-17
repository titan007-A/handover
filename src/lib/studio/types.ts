// The parts of the studio's answers we use.

export type PlanItem = { text: string; value: string; year: string } & Record<string, unknown>;
export type PlanActor = { name: string; says: string } & Record<string, unknown>;
export type PlanVisual = { kind: string; items?: PlanItem[]; actors?: PlanActor[] } & Record<string, unknown>;
export type PlanScene = { narration: string; visual: PlanVisual } & Record<string, unknown>;
export type Plan = {
  title: string;
  style: string;
  voice: string;
  look: string;
  cta: string;
  caption: string;
  sources: { title: string; url: string }[];
  scenes: PlanScene[];
} & Record<string, unknown>;

export type PlayerData = { duration: number; scenes: { start: number }[] } & Record<string, unknown>;

export type StudioVideo = {
  id: string;
  status: "queued" | "drafting" | "changing" | "painting" | "voicing" | "ready" | "failed";
  message: string;
  error: string | null;
  notes: string[];
  doubts: string[];
  title: string;
  duration: number | null;
  images: boolean;
  can_undo: boolean;
  updated_at: string;
  render: { job_id: string; status: "queued" | "running" | "done" | "failed"; stage: string; progress: number; error: string | null; output_id: number | null } | null;
  plan?: Plan | null;
  player?: PlayerData | null;
};

// What the page gets.
export type Step = "waiting" | "queued" | "script" | "pictures" | "voice";

export type SceneView = { say: string; fields: { key: string; label: string; value: string; max: number }[]; start: number | null };

export type VideoView = {
  // changes whenever the video does
  version: string;
  state: "waiting" | "working" | "ready" | "failed";
  step: Step | null;
  away: boolean;
  error: string | null;
  title: string;
  hasPictures: boolean;
  canUndo: boolean;
  file: { state: "none" | "making" | "ready" | "failed"; progress: number };
  // left out when the page already has this version
  content?: {
    player: PlayerData;
    look: string;
    voice: string;
    mapLook: string;
    caption: string;
    cta: string;
    doubts: string[];
    sources: { title: string; url: string }[];
    scenes: SceneView[];
  } | null;
};
