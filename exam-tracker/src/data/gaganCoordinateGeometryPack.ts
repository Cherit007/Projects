/**
 * Batch 3 · Ch.21 Co-ordinate Geometry — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_COORDINATE_GEOMETRY_TOPIC_ID = 'qa-coordinate-geometry'
export const GAGAN_COORDINATE_GEOMETRY_PACK_ID = 'gagan-coordinate-geometry-batch3'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_COORDINATE_GEOMETRY_ANSWER_KEY: Record<number, AnswerKey> = {
  1: C,
  2: C,
  3: B,
  4: C,
  5: B,
  6: A,
  7: B,
  8: A,
  9: C,
  10: D,
  11: D,
  12: D,
  13: C,
  14: C,
  15: C,
  16: C,
  17: A,
  18: B,
  19: A,
  20: A,
  21: C,
}

export const GAGAN_COORDINATE_GEOMETRY_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'The graph of x − 7y = −42 intersects the y-axis at P(α, β) and the graph of 6x + y − 15 = 0 intersects the x-axis at Q(γ, δ). What is the value of α + β + γ + δ?',
    [
    '6',
    '5',
    '17/2',
    '9/2',
    ],
    2,
    'P(0,6), Q(5/2,0) → sum 17/2.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}',
  ),
  gaganQ(
    2,
    'The graphs of 3x + y − 5 = 0 and 2x − y − 5 = 0 intersect at P(α, β). What is the value of 3α + β?',
    [
    '3',
    '4',
    '5',
    '−4',
    ],
    2,
    'P(2,−1) → 3α+β = 5.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}',
  ),
  gaganQ(
    3,
    'The graphs of 3x − 5y = 19 and 3y − 7x + 1 = 0 intersect at P(α, β). What is the value of (3α − β)?',
    [
    '−2',
    '−1',
    '1',
    '0',
    ],
    1,
    'P(−2,−5) → 3α−β = −1.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    4,
    'The graphs of 2x + 3y = 11 and x − 2y + 12 = 0 intersect at P(x₁, y₁) and x − 2y + 12 = 0 meets the x-axis at Q(x₂, y₂). What is (x₁ − x₂ + y₁ + y₂)?',
    [
    '13',
    '−11',
    '15',
    '−9',
    ],
    2,
    'P(−2,5), Q(−12,0) → 15.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    5,
    'What is the area (sq. units) of the triangle enclosed by x + y = 3, 2x + 5y = 12 and the x-axis?',
    [
    '2',
    '3',
    '4',
    '6',
    ],
    1,
    'Vertices (3,0),(6,0),(1,2); area = 3.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    6,
    'The graphs of 5x − 2y + 1 = 0 and 4y − 3x + 5 = 0 intersect at P(a, b). What is (2a − 3b)?',
    [
    '4',
    '6',
    '−4',
    '−3',
    ],
    0,
    'P(−1,−2) → 2a−3b = 4.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    7,
    'The graphs of 3x − 20y − 2 = 0 and 11x − 5y + 61 = 0 intersect at P(a, b). What is (a² + b² − ab)/(a² − b² + ab)?',
    [
    '37/35',
    '31/41',
    '5/7',
    '41/31',
    ],
    1,
    'P(6,−1) → ratio 31/41.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}',
  ),
  gaganQ(
    8,
    'The area (sq. units) of the triangle formed by 8x + 3y = 24, 2x + 8 = y and the x-axis is:',
    [
    '28',
    '14',
    '15',
    '24',
    ],
    0,
    'Base 7, height 8 → area 28.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}',
  ),
  gaganQ(
    9,
    'What is the area (sq. units) of the triangle formed by 2x + 5y − 12 = 0, x + y = 3 and y = 0?',
    [
    '6',
    '5',
    '3',
    '2',
    ],
    2,
    'Base 3, height 2 → area 3.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}',
  ),
  gaganQ(
    10,
    'The graphs of 3x − 2y = 8 and 4x + 3y = 5 intersect at P(α, β). What is (2α − β)?',
    [
    '4',
    '6',
    '3',
    '5',
    ],
    3,
    'P(2,−1) → 5.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}',
  ),
  gaganQ(
    11,
    'The graphs of 4x − 2y = 10 and 4x + ky = 2 intersect at (a, 4). The value of k is:',
    [
    '−3',
    '4',
    '3',
    '−4',
    ],
    3,
    'a=9/2; from second eq. k = −4.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    12,
    'What is the reflection of the point (5, −3) in the line y = 3?',
    [
    '(5, −6)',
    '(−5, 3)',
    '(5, 3)',
    '(5, 9)',
    ],
    3,
    'Reflect across y=3 → (5, 9).',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    13,
    'What is the area (sq. units) enclosed by 2x − 3y + 6 = 0, 4x + y = 16 and y = 0?',
    [
    '11.5',
    '10.5',
    '14',
    '12',
    ],
    2,
    'Triangle with base 8, height 3.5 → 14.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}',
  ),
  gaganQ(
    14,
    'The graphs of 4x + y/3 = 8/3 and x/2 + 3y/4 + 5/2 = 0 intersect at P. P also lies on:',
    [
    'x − 3y − 12 = 0',
    '4x − y + 7 = 0',
    '3x − y − 7 = 0',
    'x + 2y − 5 = 0',
    ],
    2,
    'Intersection (1,−4) satisfies 3x−y−7=0.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}',
  ),
  gaganQ(
    15,
    'The graphs of 7x + 11y = 3 and 8x + y = 15 intersect at P, which also lies on:',
    [
    '2x + y = 2',
    '2x − y = 1',
    '3x + 5y = 1',
    '3x + 2y = 3',
    ],
    2,
    'P(2,−1) satisfies 3x+5y=1.',
    'SSC CGL MAINS 2020 {03 Feb. 2022}',
  ),
  gaganQ(
    16,
    'What is the area (sq. units) of the triangle enclosed by 2x + 5y = 12, x + y = 3 and the x-axis?',
    [
    '2.5',
    '3.5',
    '3',
    '4',
    ],
    2,
    'Base 3, height 2 → area 3.',
    'SSC CGL MAINS 2020 {03 Feb. 2022}',
  ),
  gaganQ(
    17,
    'What is the solution of 2x + 3y = 12 and 3x − 2y = 5?',
    [
    'x = 3, y = 2',
    'x = 2, y = 3',
    'x = −2, y = 3',
    'x = 3, y = −2',
    ],
    0,
    'Elimination → (3, 2).',
    'SSC CGL MAINS 2021 {08 Aug. 2022}',
  ),
  gaganQ(
    18,
    'The graph of x = a (a ≠ 0) is a:',
    [
    'line parallel to x-axis',
    'line parallel to y-axis',
    'line at 45° to y-axis',
    'line at 45° to x-axis',
    ],
    1,
    'Vertical line x = constant.',
    'SSC CGL MAINS 2021 {08 Aug. 2022}',
  ),
  gaganQ(
    19,
    'For what m do 17x + my + 102 = 0 and 23x + 299y + 138 = 0 have infinitely many solutions?',
    [
    '221',
    '223',
    '220',
    '219',
    ],
    0,
    'Ratio match → m = 221.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    20,
    'For what m do 18x − 72y + 13 = 0 and 7x − my − 17 = 0 have no solution?',
    [
    '28',
    '24',
    '9',
    '12',
    ],
    0,
    'Parallel distinct lines → m = 28.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    21,
    'Where does the graph 57x − 19y = 399 cut the coordinate axes?',
    [
    'x-axis (−7,0) and y-axis (0,−21)',
    'x-axis (−7,0) and y-axis (0,21)',
    'x-axis (7,0) and y-axis (0,−21)',
    'x-axis (7,0) and y-axis (0,21)',
    ],
    2,
    'x-intercept 7, y-intercept −21.',
    'SSC CGL 2022 Tier-II',
  ),
]
