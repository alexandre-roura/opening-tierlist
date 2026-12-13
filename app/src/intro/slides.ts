import { CRITERIA, type Criterion } from "../content/media";

export type Slide =
  | { kind: "bullets"; title: string; bullets: readonly string[] }
  | { kind: "criterion"; criterion: Criterion }
  | { kind: "end"; title: string };

export const INTRO_SLIDES: readonly Slide[] = [
  {
    kind: "bullets",
    title: "Tier list Openings",
    bullets: [
      "5 tiers : S, A, B, C, D, réglables.",
      "Touchez une lettre ou glissez la carte pour classer.",
      "Les openings arrivent de manière aléatoire.",
      "Il peut y avoir plusieurs openings d'un même anime.",
      "Environ 500 openings prévus.",
      "Quelques critères de notation existent, mais peuvent être omis si nécessaire.",
    ],
  },
  ...CRITERIA.map((criterion): Slide => ({ kind: "criterion", criterion })),
  { kind: "end", title: "C'est parti !! 🥳🥳🤪" },
];
