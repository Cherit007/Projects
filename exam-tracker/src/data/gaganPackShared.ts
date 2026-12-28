/** Shared helpers for Gagan Practice King seed packs (batch imports). */

import type { AnswerKey } from '../utils/questionBank'

export type GaganPackItem = {
  number: number
  stem: string
  options: Record<'A' | 'B' | 'C' | 'D', string>
  answerKey: AnswerKey
  explanation?: string
  sourceTag?: string
}

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export function gaganQ(
  number: number,
  stem: string,
  options: [string, string, string, string],
  answer: 0 | 1 | 2 | 3,
  explanation?: string,
  sourceTag?: string,
): GaganPackItem {
  const keys = [A, B, C, D] as const
  return {
    number,
    stem,
    options: {
      A: options[0],
      B: options[1],
      C: options[2],
      D: options[3],
    },
    answerKey: keys[answer],
    explanation,
    sourceTag,
  }
}

/** SSC CGL-style practice presets used by Practice page. */
export const GAGAN_TOPIC_TEST = {
  questionCount: 15,
  durationSec: 20 * 60,
  marksCorrect: 2,
  marksWrong: 0.5,
  shuffle: true,
} as const

/** Tier-I Quant sectional (25 Q). */
export const GAGAN_SECTIONAL_QUANT = {
  questionCount: 25,
  durationSec: 25 * 60,
  marksCorrect: 2,
  marksWrong: 0.5,
  shuffle: true,
} as const

/** Larger Quant pool drill across seeded Gagan topics. */
export const GAGAN_COMPLETE_QUANT = {
  questionCount: 50,
  durationSec: 50 * 60,
  marksCorrect: 2,
  marksWrong: 0.5,
  shuffle: true,
} as const

export const GAGAN_BATCH1_META = {
  book: 'CGL & CHSL Practice King (Gagan Pratap / Champion)',
  batch: 1,
  chapters: [
    'Number System',
    'Simplification',
    'LCM & HCF',
    'Percentage',
    'Profit & Loss',
  ] as const,
}

export const GAGAN_BATCH2_CHAPTERS = [
  'Discount',
  'Simple Interest',
  'Compound Interest',
  'Ratio & Proportion',
  'Mixture & Alligation',
  'Partnership',
  'Average',
  'Time & Work',
  'Pipe & Cistern',
  'Time, Speed & Distance',
] as const

export const GAGAN_BATCH3_CHAPTERS = [
  'Boat & Stream',
  'Algebra',
  'Trigonometry',
  'Height & Distance',
  'Geometry',
  'Co-ordinate Geometry',
  'Polygon',
  'Mensuration',
  'Data Interpretation',
  'Probability',
] as const

/** Practice King Ch.26–27 + Concept King ClassNotes Mains (NS→P&L). */
export const GAGAN_BATCH4_CHAPTERS = [
  'Statistics',
  'CHSL Mains 2022',
  'Number System (Mains)',
  'Simplification (Mains)',
  'LCM & HCF (Mains)',
  'Percentage (Mains)',
  'Profit & Loss (Mains)',
] as const
