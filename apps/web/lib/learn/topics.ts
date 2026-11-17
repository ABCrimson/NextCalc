import type { MathTopic } from '@nextcalc/math-engine/knowledge';
import type { Messages } from 'next-intl';

/**
 * Single source of truth for the Learning Hub topics.
 *
 * The hub grid (`learn-content.tsx`), the topic route (`learn/[topic]/page.tsx`)
 * and `generateStaticParams` all read this table, so every `MathTopic` has a
 * hub card, a route and a description. Only the `MathTopic` type is imported
 * so the client bundle does not pull in the knowledge base.
 */
export interface TopicDefinition {
  /** URL segment under /learn */
  readonly slug: string;
  /** Knowledge-base topic */
  readonly topic: MathTopic;
  /** Tailwind gradient classes (-400 shades for dark backgrounds) */
  readonly color: string;
  /** OKLCH glow colour */
  readonly glowColor: string;
  /** Glyph shown in the icon badge */
  readonly icon: string;
  /** Key under the `learn.topicDescriptions` message namespace */
  readonly descriptionKey: keyof Messages['learn']['topicDescriptions'];
}

export const TOPICS = [
  {
    slug: 'calculus',
    topic: 'Calculus',
    color: 'from-blue-400 to-cyan-400',
    glowColor: 'oklch(0.72 0.18 220 / 0.35)',
    icon: '∫',
    descriptionKey: 'calculus',
  },
  {
    slug: 'algebra',
    topic: 'Algebra',
    color: 'from-purple-400 to-pink-400',
    glowColor: 'oklch(0.72 0.20 320 / 0.35)',
    icon: 'x',
    descriptionKey: 'algebra',
  },
  {
    slug: 'linear-algebra',
    topic: 'Linear Algebra',
    color: 'from-fuchsia-400 to-purple-400',
    glowColor: 'oklch(0.72 0.22 310 / 0.35)',
    icon: '⟨⟩',
    descriptionKey: 'linearAlgebra',
  },
  {
    slug: 'abstract-algebra',
    topic: 'Abstract Algebra',
    color: 'from-rose-400 to-fuchsia-400',
    glowColor: 'oklch(0.72 0.20 350 / 0.35)',
    icon: 'G',
    descriptionKey: 'abstractAlgebra',
  },
  {
    slug: 'number-theory',
    topic: 'Number Theory',
    color: 'from-green-400 to-emerald-400',
    glowColor: 'oklch(0.72 0.18 155 / 0.35)',
    icon: 'ℕ',
    descriptionKey: 'numberTheory',
  },
  {
    slug: 'topology',
    topic: 'Topology',
    color: 'from-orange-400 to-red-400',
    glowColor: 'oklch(0.72 0.18 45 / 0.35)',
    icon: '○',
    descriptionKey: 'topology',
  },
  {
    slug: 'analysis',
    topic: 'Analysis',
    color: 'from-indigo-400 to-violet-400',
    glowColor: 'oklch(0.72 0.20 280 / 0.35)',
    icon: 'ε',
    descriptionKey: 'analysis',
  },
  {
    slug: 'differential-equations',
    topic: 'Differential Equations',
    color: 'from-amber-400 to-orange-400',
    glowColor: 'oklch(0.78 0.16 75 / 0.35)',
    icon: "y'",
    descriptionKey: 'differentialEquations',
  },
  {
    slug: 'probability',
    topic: 'Probability',
    color: 'from-sky-400 to-blue-400',
    glowColor: 'oklch(0.72 0.16 240 / 0.35)',
    icon: 'P',
    descriptionKey: 'probability',
  },
  {
    slug: 'statistics',
    topic: 'Statistics',
    color: 'from-lime-400 to-green-400',
    glowColor: 'oklch(0.80 0.18 130 / 0.35)',
    icon: 'σ',
    descriptionKey: 'statistics',
  },
  {
    slug: 'discrete-math',
    topic: 'Discrete Math',
    color: 'from-cyan-400 to-teal-400',
    glowColor: 'oklch(0.76 0.13 190 / 0.35)',
    icon: '∑',
    descriptionKey: 'discreteMath',
  },
  {
    slug: 'geometry',
    topic: 'Geometry',
    color: 'from-teal-400 to-cyan-400',
    glowColor: 'oklch(0.72 0.16 200 / 0.35)',
    icon: '△',
    descriptionKey: 'geometry',
  },
  {
    slug: 'set-theory',
    topic: 'Set Theory',
    color: 'from-yellow-400 to-amber-400',
    glowColor: 'oklch(0.85 0.16 90 / 0.35)',
    icon: '∈',
    descriptionKey: 'setTheory',
  },
  {
    slug: 'logic',
    topic: 'Logic',
    color: 'from-violet-400 to-indigo-400',
    glowColor: 'oklch(0.70 0.20 290 / 0.35)',
    icon: '∀',
    descriptionKey: 'logic',
  },
] as const satisfies readonly TopicDefinition[];

const BY_SLUG: ReadonlyMap<string, TopicDefinition> = new Map(TOPICS.map((t) => [t.slug, t]));
const BY_TOPIC: ReadonlyMap<MathTopic, TopicDefinition> = new Map(TOPICS.map((t) => [t.topic, t]));

/** Resolve a route slug to its topic definition, or `undefined` for an unknown slug. */
export function getTopicBySlug(slug: string): TopicDefinition | undefined {
  return BY_SLUG.get(slug);
}

/** Route slug for a topic. */
export function getTopicSlug(topic: MathTopic): string {
  const def = BY_TOPIC.get(topic);
  if (!def) throw new Error(`Unknown topic: ${topic}`);
  return def.slug;
}
