/**
 * Batch 2 · Ch.6 Discount — Gagan Practice King (TCS).
 * Printed Q1–10 (previously folded into P&L pack as Q64–73).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_DISCOUNT_TOPIC_ID = 'qa-discount'
export const GAGAN_DISCOUNT_PACK_ID = 'gagan-discount-batch2'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_DISCOUNT_ANSWER_KEY: Record<number, AnswerKey> = {
  1: C,
  2: D,
  3: C,
  4: D,
  5: D,
  6: A,
  7: D,
  8: D,
  9: B,
  10: B,
}

export const GAGAN_DISCOUNT_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'The marked price of an article is ₹1500. If two successive discounts, each of x%, on the marked price is equal to a single discount of ₹587.40, then what will be the selling price of the article if a single discount of x% is given on the marked price?',
    ['₹1,025', '₹1,155', '₹1,170', '₹1,200'],
    2,
    'MP=1500. After two successive x% discounts SP=1500−587.40=912.60 → (1−x/100)²=912.60/1500 → x=22%. Single 22% discount → SP=1500×0.78=1170.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    2,
    'An umbrella is marked for ₹150 and sold for ₹138. The rate of discount is:',
    ['9%', '6%', '5%', '8%'],
    3,
    'Discount = 150−138=12 → 12/150×100 = 8%.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    3,
    'An article is listed at ₹7,600 and the discount offered is 10%. What additional discount must be given to bring the net selling price to ₹5814?',
    ['10%', '8%', '15%', '12%'],
    2,
    'After 10%: 7600×0.9=6840. Need 5814 → additional = (6840−5814)/6840 = 15%.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    4,
    'When an article is sold at 5 percent discount, then there is a profit of 14 percent. If the discount is 11 percent, then what will be the profit?',
    ['7.6 percent', '8.4 percent', '7.2 percent', '6.8 percent'],
    3,
    '0.95 MP = 1.14 CP → MP/CP = 1.14/0.95. At 11% discount: SP=0.89 MP → profit = 0.89×1.14/0.95 − 1 = 6.8%.',
    'SSC CGL MAINS 2021 {08 Aug. 2022}',
  ),
  gaganQ(
    5,
    'Marked price of an article is ₹28000. It can be sold at one of the following ways: Way A — a single discount of 24 percent; Way B — two successive discounts of 16 percent and 10 percent. Which way will have lowest selling price and what will be the value of it?',
    [
      'Way A, ₹21168',
      'Way B, ₹21280',
      'Way A, ₹21280',
      'Way B, ₹21168',
    ],
    3,
    'Way A: 24% off → SP=21280. Way B: 16% then 10% → equivalent 24.4% → SP=21168 (lower).',
    'Discount',
  ),
  gaganQ(
    6,
    'An article is sold for ₹54120 after two successive discounts of 12 percent and 18 percent. What is the marked price of the article?',
    ['₹75000', '₹78000', '₹72000', '₹81000'],
    0,
    'SP = MP×0.88×0.82 = 54120 → MP = 54120/(0.88×0.82) = 75000.',
  ),
  gaganQ(
    7,
    'Find the single equivalent discount for successive discounts of 12%, 18% and 25% on the marked price of a car.',
    ['35.28%', '42.65%', '40.25%', '45.88%'],
    3,
    'Factor = 0.88×0.82×0.75 = 0.5412 → equivalent discount = 45.88%.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    8,
    'A dishonest dealer marks up his goods by 50% and then gives a discount of 20% on the marked price. Apart from this, he uses a faulty balance which reads 1 kg for 900 gm. What is his net profit percentage (rounded off to the nearest integer)?',
    ['24', '27', '36', '33'],
    3,
    'SP factor on true CP: 1.5×0.8=1.2, and he sells 900g as 1kg → effective gain ≈ 1.2×(1000/900)−1 ≈ 33%.',
  ),
  gaganQ(
    9,
    'Successive discounts of 10% and 10% are equivalent to a single discount of:',
    ['18%', '19%', '20%', '21%'],
    1,
    '0.9×0.9=0.81 → single discount 19%.',
  ),
  gaganQ(
    10,
    'At a clearance sale, a shopkeeper gives 45% discount. If a customer paid ₹330 during the sale, then what is the marked price of that shirt?',
    ['₹550', '₹600', '₹500', '₹650'],
    1,
    '0.55 MP = 330 → MP = 600.',
  ),
]
