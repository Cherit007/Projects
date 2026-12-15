/**
 * Batch 4 · Statistics — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_STATISTICS_TOPIC_ID = 'qa-statistics'
export const GAGAN_STATISTICS_PACK_ID = 'gagan-statistics-batch4'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_STATISTICS_ANSWER_KEY: Record<number, AnswerKey> = {
  1: D,
  2: A,
  3: A,
  4: C,
  5: D,
  6: B,
  7: C,
  8: A,
}

export const GAGAN_STATISTICS_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'Find the mode for the given distribution (rounded off to two decimal places).\nClass Interval: 5–10, 10–15, 15–20, 20–25, 25–30, 30–31\nFrequency: 8, 7, 6, 9, 11, 10',
    ['35.25', '40.25', '30.33', '28.33'],
    3,
    'Modal class 25–30 (f₁=11); Mode = L + ((f₁−f₀)/(2f₁−f₀−f₂))·h = 25 + ((11−9)/(22−9−10))·5 = 25 + 10/3 = 28.33.',
    'SSC CGL 2022',
  ),
  gaganQ(
    2,
    'The arithmetic mean of the following data is:\n23, 17, 20, 19, 21',
    ['20', '19', '23', '21'],
    0,
    '(23+17+20+19+21)/5 = 100/5 = 20.',
    'SSC CGL 2022',
  ),
  gaganQ(
    3,
    'Find the standard deviation of the following data (rounded off to two decimal places):\n5, 3, 4, 7',
    ['1.48', '3.21', '4.12', '2.45'],
    0,
    'Mean = 19/4 = 4.75; variance = 8.75/4 = 2.1875; SD = √2.1875 ≈ 1.48.',
    'SSC CGL 2022',
  ),
  gaganQ(
    4,
    'The median of the following data is:\n32, 25, 33, 27, 35, 29 and 30',
    ['32', '27', '30', '29'],
    2,
    'Ascending: 25, 27, 29, 30, 32, 33, 35; median = 4th term = 30.',
    'SSC CGL 2022',
  ),
  gaganQ(
    5,
    'For a sample data, mean = 60 and median = 48. For this distribution, the mode is:',
    ['18', '48', '12', '24'],
    3,
    'Mode = 3×Median − 2×Mean = 3×48 − 2×60 = 144 − 120 = 24.',
    'SSC CGL 2022',
  ),
  gaganQ(
    6,
    'The mode of the following data is ______.\n13, 15, 31, 12, 27, 13, 27, 30, 27, 28 and 16',
    ['28', '27', '30', '31'],
    1,
    '27 appears most often (3 times); mode = 27.',
    'SSC CGL 2022',
  ),
  gaganQ(
    7,
    'The median of a set of 11 distinct observations is 73.2. If each of the largest five observations of the set is increased by 3, then the median of the new set:',
    [
      'is 3 times that of the original set',
      'is increased by 3',
      'remains the same as that of the original set',
      'is decreased by 3',
    ],
    2,
    'For 11 observations, median is the 6th term; changing the largest five does not affect the 6th term.',
    'SSC CGL 2022',
  ),
  gaganQ(
    8,
    'What is the mode of the given data?\n5, 7, 9, 7, 3, 7, 5, 7, 8, 6, 7',
    ['7', '6', '5', '3'],
    0,
    '7 appears five times; mode = 7.',
    'SSC CGL 2022',
  ),
]
