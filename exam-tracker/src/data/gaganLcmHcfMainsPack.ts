/**
 * Batch 4 · ClassNotes · LCM & HCF (Mains/CGL) — Gagan Concept King.
 * Source: Concept King ClassNotes OCR ch-024 (questions + key) + ch-025 (solutions).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_LCM_HCF_MAINS_TOPIC_ID = 'qa-lcm-hcf'
export const GAGAN_LCM_HCF_MAINS_PACK_ID = 'gagan-lcm-hcf-mains-batch4'

const A = 'A' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_LCM_HCF_MAINS_ANSWER_KEY: Record<number, AnswerKey> = {
  1: D,
  2: D,
  3: C,
  4: A,
  5: D,
  6: D,
  7: D,
  8: A,
  9: A,
}

export const GAGAN_LCM_HCF_MAINS_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'The HCF of two numbers is 21 and their LCM is 221 times the HCF. If one of the numbers lies between 200 and 300, then the sum of the digits of the other number is:',
    ['14', '17', '18', '15'],
    3,
    'Numbers = 21x, 21y with xy = 221 = 13×17. Pair with one in 200–300: 21×13=273. Other = 21×17=357 → digit sum 3+5+7=15.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    2,
    'The LCM of two numbers x and y is 204 times their HCF. If their HCF is 12 and the difference between the numbers is 60, then x + y = ?',
    ['660', '426', '852', '348'],
    3,
    'HCF=12, LCM=12×204. Numbers 12a and 12(a+5) with a(a+5)=204 → a=12. Sum = 144+204 = 348.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    3,
    'In finding the HCF of two numbers by division method, the last divisor is 17 and the quotients are 1, 11 and 2 respectively. What is the sum of the two numbers?',
    ['833', '867', '816', '901'],
    2,
    'Working backwards from divisor 17 with quotients 2, 11, 1 gives the two numbers 391 and 425; sum = 816.',
    'SSC CGL MAINS 2018',
  ),
  gaganQ(
    4,
    'The sum of two positive numbers is 240 and their HCF is 15. Find the number of pairs of numbers satisfying the given condition.',
    ['4', '8', '2', '5'],
    0,
    'Numbers 15a, 15b with a+b=16 and gcd(a,b)=1 → pairs (1,15),(3,13),(5,11),(7,9) → 4 pairs.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    5,
    'The sum of and difference between the LCM and HCF of two numbers are 512 and 496 respectively. If one number is 72, then the other number is:',
    ['80', '40', '64', '56'],
    3,
    'LCM+HCF=512, LCM−HCF=496 → LCM=504, HCF=8. Other = (LCM×HCF)/72 = 4032/72 = 56.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}',
  ),
  gaganQ(
    6,
    'Three numbers are in the ratio 1/2 : 2/3 : 3/4. If the difference between the greatest and the smallest number is 33, then HCF of the three numbers is:',
    ['9', '5', '13', '11'],
    3,
    'Ratio → 6:8:9. Diff greatest−smallest = 3 units = 33 → 1 unit = 11. Numbers 66, 88, 99 → HCF = 11.',
    'SSC CGL MAINS 2020 {03 Feb. 2022}',
  ),
  gaganQ(
    7,
    'The product of two numbers is 1500 and their HCF is 10. The number of such possible pairs is/are:',
    ['1', '3', '4', '2'],
    3,
    'Numbers 10x, 10y with xy=15 and gcd(x,y)=1 → (1,15),(3,5) → 2 pairs.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    8,
    'The LCM of x² − 8x + 15 and x² − 5x + 6 is:',
    [
      '(x − 2)(x − 3)(x − 5)',
      '(x − 6)²(x + 1)(x − 3)',
      '(x − 6)(x + 1)(x − 3)',
      '(x + 6)(x + 1)(x − 3)',
    ],
    0,
    'x²−8x+15=(x−3)(x−5); x²−5x+6=(x−2)(x−3). LCM = (x−2)(x−3)(x−5).',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    9,
    'If the HCF of x and y is 15, then the HCF of 36x² − 81y² and 81x² − 9y² is divisible by ____.',
    ['135', '120', '180', '90'],
    0,
    'With x=y=15, expressions become multiples of 45×15² and 72×15²; their HCF is a multiple of 135.',
    'SSC CGL 2022 Tier-II',
  ),
]
