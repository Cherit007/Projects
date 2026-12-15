/**
 * Batch 3 · Ch.25 Probability — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_PROBABILITY_TOPIC_ID = 'qa-probability'
export const GAGAN_PROBABILITY_PACK_ID = 'gagan-probability-batch3'

const B = 'B' as const
const C = 'C' as const
const D = 'D' as const


export const GAGAN_PROBABILITY_ANSWER_KEY: Record<number, AnswerKey> = {
  1: B,
  2: D,
  3: C,
  4: D,
}

export const GAGAN_PROBABILITY_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'A glass jar contains 6 white, 8 black, 4 red and 3 blue marbles. If a single marble is chosen at random from the jar, what is the probability that it is black or blue?',
    ['8/21', '11/21', '5/21', '1/7'],
    1,
    'Total=21; black+blue=11 → 11/21.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    2,
    'A speaks the truth 5 out of 7 times and B speaks truth 8 out of 9 times. What is the probability that they contradict each other in stating the same fact?',
    ['1/7', '1/9', '1/4', '1/3'],
    3,
    '(5/7)(1/9)+(2/7)(8/9)=5/63+16/63=21/63=1/3.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    3,
    'The probabilities of solving a problem by three students A, B and C are 3/7, 5/9 and 1/5, respectively. The probability that the problem will be solved is:',
    ['155/315', '64/315', '251/315', '32/315'],
    2,
    '1−(4/7)(4/9)(4/5)=1−64/315=251/315.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    4,
    'A person can hit a target 5 times out of 8 shots. If he fires 10 shots, what is the probability that he will hit the target twice?',
    [
      '(1135 × 3⁸) / 8¹⁰',
      '(1165 × 3⁸) / 8¹⁰',
      '(1175 × 3⁸) / 8¹⁰',
      '(1125 × 3⁸) / 8¹⁰',
    ],
    3,
    '¹⁰C₂ (5/8)² (3/8)⁸ = 45 · 25 · 3⁸ / 8¹⁰ = (1125 × 3⁸)/8¹⁰.',
    'SSC CGL 2022 Tier-II',
  ),
]
