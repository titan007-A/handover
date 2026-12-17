import { z } from "zod";

// What can be asked for. The keys are the studio's own names; the labels are ours.

export const LOOKS = [
  { key: "auto", label: "Choose for me", about: "We match the look to your idea" },
  { key: "map", label: "World tour", about: "Flies country to country" },
  { key: "story", label: "Characters", about: "Little people act it out" },
  { key: "glow", label: "Glow", about: "Bright drawings in the dark" },
  { key: "paper", label: "Paper", about: "Clean, light, easy to read" },
  { key: "kinetic", label: "Big words", about: "Bold text, on the beat" },
  { key: "stick", label: "Stick figures", about: "Simple drawings, fun tone" },
] as const;

// a world tour is written country by country, so it keeps its look but has three of its own
export const MAP_LOOKS = [
  { key: "cards", label: "Classic" },
  { key: "horror", label: "Dark and eerie" },
  { key: "neon", label: "Bright labels" },
] as const;

export const KINDS = [
  { key: "auto", label: "Choose for me" },
  { key: "facts", label: "Facts" },
  { key: "story", label: "A story" },
  { key: "lesson", label: "A life lesson" },
  { key: "news", label: "News, explained" },
] as const;

export const LENGTHS = [
  { key: "auto", label: "Choose for me" },
  { key: "short", label: "20 to 35 seconds" },
  { key: "medium", label: "35 to 60 seconds" },
  { key: "long", label: "60 to 90 seconds" },
] as const;

export const VOICES = [
  { key: "auto", label: "Choose for me", about: "Matched to the script" },
  { key: "bm_george", label: "George", about: "Deep, British, documentary" },
  { key: "am_fenrir", label: "Fenrir", about: "Deep, American" },
  { key: "bm_fable", label: "Fable", about: "British storyteller" },
  { key: "af_heart", label: "Heart", about: "Warm and calm, American" },
  { key: "bf_emma", label: "Emma", about: "Soft, British" },
  { key: "af_nicole", label: "Nicole", about: "Quiet and close, American" },
  { key: "am_puck", label: "Puck", about: "Lively, American" },
  { key: "af_bella", label: "Bella", about: "Bright, American" },
  { key: "am_michael", label: "Michael", about: "Clear and confident, American" },
  { key: "af_sarah", label: "Sarah", about: "American" },
  { key: "am_adam", label: "Adam", about: "American" },
  { key: "bm_lewis", label: "Lewis", about: "British" },
  { key: "bf_isabella", label: "Isabella", about: "British" },
] as const;

type Key<T extends readonly { key: string }[]> = T[number]["key"];
const keys = <T extends readonly { key: string }[]>(list: T) => list.map((o) => o.key) as [Key<T>, ...Key<T>[]];

export const lookKeys = keys(LOOKS);
export const voiceKeys = keys(VOICES);

export const briefSchema = z.object({
  idea: z
    .string()
    .transform((t) => t.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(8, "Write a little more: what is the video about?").max(300, "Keep it under 300 characters.")),
  look: z.enum(lookKeys).catch("auto"),
  kind: z.enum(keys(KINDS)).catch("auto"),
  length: z.enum(keys(LENGTHS)).catch("auto"),
  voice: z.enum(voiceKeys).catch("auto"),
  // a ticked box, or nothing at all
  pictures: z.literal("on").optional().catch(undefined).transform(Boolean),
});

export type Brief = z.infer<typeof briefSchema>;
export type Look = Brief["look"];

export const IDEAS: Record<Look, string[]> = {
  auto: [
    "Why an octopus has three hearts",
    "The man who sold the Eiffel Tower, twice",
    "What happens to your body when you stop eating sugar",
    "The shortest war in history lasted 38 minutes",
    "Why we forget our dreams",
  ],
  map: [
    "Most famous breakfasts from every country",
    "Most famous festivals from every country",
    "Most famous bridges from every country",
    "Biggest animals from every country",
    "Most famous desserts from every country",
  ],
  story: [
    "A lighthouse keeper who finds a message in a bottle",
    "A baker who gives away one loaf a day",
    "Two brothers who stop talking over a small debt",
    "A taxi driver who returns a lost ring",
    "A boy who plants one tree every birthday",
  ],
  glow: [
    "How deep the ocean really is",
    "What a black hole does to time",
    "How your brain cleans itself at night",
    "The sound that went around the world four times",
    "Why gold never rusts",
  ],
  paper: [
    "Why small daily habits beat big plans",
    "How to say no without feeling guilty",
    "Three questions to ask before you buy anything",
    "Why the first hour of your day matters",
    "How compound interest works, in plain words",
  ],
  kinetic: [
    "Stop waiting for the perfect moment to start",
    "Nobody is thinking about you as much as you think",
    "Discipline is choosing what you want most",
    "Your phone is not your friend after midnight",
    "Rest is part of the work",
  ],
  stick: [
    "How Australia lost a war against emus in 1932",
    "Why your dog follows you to the bathroom",
    "How tea started a revolution",
    "The day a whole town danced and could not stop",
    "What pigeons did in the First World War",
  ],
};

export const labelOf = (list: readonly { key: string; label: string }[], key: string) => list.find((o) => o.key === key)?.label ?? key;
