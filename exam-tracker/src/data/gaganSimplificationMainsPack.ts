/**
 * Batch 4 · ClassNotes · Simplification (Mains/CGL Tier-II) — Gagan Concept King.
 * Source: Concept King ClassNotes OCR ch-023 (questions + answer key + solutions).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_SIMPLIFICATION_MAINS_TOPIC_ID = 'qa-simplification'
export const GAGAN_SIMPLIFICATION_MAINS_PACK_ID = 'gagan-simplification-mains-batch4'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

const SRC = 'SSC CGL 2022 Tier-II'

export const GAGAN_SIMPLIFICATION_MAINS_ANSWER_KEY: Record<number, AnswerKey> = {
  1: D,
  2: D,
  3: A,
  4: C,
  5: A,
  6: B,
}

export const GAGAN_SIMPLIFICATION_MAINS_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    '√(8 + √1681) = ?',
    ['5', '6', '4', '7'],
    3,
    '√1681 = 41 → √(8+41) = √49 = 7.',
    SRC,
  ),
  gaganQ(
    2,
    '30 − [40 − {56 − (25 − 13 − 12)}] = ?',
    ['38', '22', '14', '46'],
    3,
    'Innermost: 25−13−12 = 0 → 56−0 = 56 → 40−56 = −16 → 30−(−16) = 46.',
    SRC,
  ),
  gaganQ(
    3,
    '√(20 − √(20 − √(20 − √(20 − …∞)))) = ?',
    ['4', '6', '5', '2'],
    0,
    'For x = √(a − √(a − …)), x = (√(4a+1) − 1)/2. With a=20: (√81 − 1)/2 = 4.',
    SRC,
  ),
  gaganQ(
    4,
    '[76 − {90 ÷ 5 × (24 − 36 ÷ 3) ÷ 3}] = ?',
    ['71.5', '75.5', '4', '77.5'],
    2,
    '36÷3=12 → 24−12=12 → 90÷5=18 → 18×12÷3 = 72 → 76−72 = 4.',
    SRC,
  ),
  gaganQ(
    5,
    'Find the value of: 3 − (−6){−2 − 9 − 3} ÷ 7{1 + (−2)(−1)}',
    ['−1', '15', '7', '1'],
    0,
    '{−2−9−3}=−14; {1+2}=3 → 3 − (−6)(−14) ÷ 7×3 = 3 − 84÷21 = 3−4 = −1.',
    SRC,
  ),
  gaganQ(
    6,
    '(0.7³ + 0.3³) / (0.7² − 0.7×0.3 + 0.3²) = ?',
    ['2', '1', '3', '−1'],
    1,
    'Identity (a³+b³)/(a²−ab+b²) = a+b → 0.7+0.3 = 1.',
    SRC,
  ),
]
