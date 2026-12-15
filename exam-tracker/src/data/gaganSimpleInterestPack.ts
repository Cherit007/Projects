/**
 * Batch 2 · Simple Interest — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_SIMPLE_INTEREST_TOPIC_ID = 'qa-simple-interest'
export const GAGAN_SIMPLE_INTEREST_PACK_ID = 'gagan-si-batch2'

export const GAGAN_SIMPLE_INTEREST_ANSWER_KEY: Record<number, AnswerKey> = {
  1: 'D',
  2: 'D',
  3: 'B',
  4: 'A',
  5: 'B',
  6: 'B',
  7: 'C',
  8: 'B',
  9: 'C',
  10: 'A',
  11: 'B',
  12: 'D',
  13: 'A',
  14: 'C',
  15: 'B',
  16: 'B',
  17: 'C',
  18: 'B',
  19: 'A',
  20: 'B',
  21: 'B',
  22: 'D',
}

export const GAGAN_SIMPLE_INTEREST_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'A sum of ₹8,400 amounts to ₹11,046 at 8.75% p.a. simple interest in certain time. What is the simple interest on the sum of ₹9,600 at the same rate for the same time?',
    ['2686', '3012', '2990', '3024'],
    3,
    't = 18/5 yr from first case; SI on ₹9,600 = ₹3,024.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}'
  ),
  gaganQ(
    2,
    'A sum of ₹5,000 is divided into two parts such that the simple interest on the first part for 4⅕ years at 6⅔% p.a. is double the simple interest on the second part for 2¾ years at 4% p.a. What is the difference between the two parts?',
    ['620', '680', '560', '600'],
    3,
    'Parts in ratio 11:14; difference 3 parts of ₹200 = ₹600.',
  ),
  gaganQ(
    3,
    'A sum lent out at simple interest amount to ₹6,076 in 1 year and ₹7,504 in 4 years. The sum and the rate of interest p.a. are respectively:',
    ['₹5,600 and 9%', '₹5,600 and 8.5%', '₹5,400 and 9%', '₹5,400 and 10%'],
    1,
    '3-year SI = ₹1,428 → 1-yr SI ₹476; P = ₹5,600, R = 8.5%.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}'
  ),
  gaganQ(
    4,
    'A sum amounts to ₹14,395.20 at 9.25% p.a. simple interest in 5.4 years. What will be the simple interest on the same sum at 8.6% p.a. in 4.5 years?',
    ['3715.20', '3627', '3797.76', '3672'],
    0,
    'P = ₹9,600; SI at 8.6% for 4.5 yr = ₹3,715.20.',
  ),
  gaganQ(
    5,
    'A person invested one-fourth of the sum of ₹25,000 at a certain rate of simple interest and the rest at 4% p.a. higher rate. If the total interest received for 2 years is ₹4,125, what is the rate at which the second sum was invested?',
    ['9.5%', '9.25%', '5.25%', '7.5%'],
    1,
    'First part at 5.25%; second at 9.25%.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}'
  ),
  gaganQ(
    6,
    'A sum of ₹10,500 amounts to ₹13,825 in 3⅘ years at a certain rate percent per annum simple interest. What will be the simple interest on the same sum for 5 years at double the earlier rate?',
    ['8470', '8750', '8670', '8560'],
    1,
    'R = 25/3%; double rate for 5 yr → SI = ₹8,750.',
  ),
  gaganQ(
    7,
    'A certain sum is lent at 4% p.a. for 3 years, 8% p.a. for the next 4 years, and 12% p.a. beyond 7 years. If for a period of 11 years the simple interest obtained is ₹27,600, then the sum (in ₹) is:',
    ['27000', '25000', '30000', '32000'],
    2,
    'Total SI% on ₹100 principal for 11 yr = 92% → P = ₹30,000.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}'
  ),
  gaganQ(
    8,
    'The rate of interest for the first 2 years is 6% p.a., for the next 3 years is 10% p.a., and beyond 5 years is 12% p.a. If a person gets ₹12,771 as simple interest after 7 years, then how much money did he invest?',
    ['19450', '19350', '19300', '20000'],
    1,
    'Total interest = 66% of principal → P = ₹19,350.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}'
  ),
  gaganQ(
    9,
    'In how much time will the simple interest on a certain sum of money be 6/5 times of the sum at 20% per annum?',
    ['8 years', '7 years', '6 years', '5 years'],
    2,
    'SI/P = 6/5 = 20t/100 → t = 6 years.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}'
  ),
  gaganQ(
    10,
    'At what rate of interest will a sum of ₹4,500 amount to ₹6,525 at simple interest for 5 years?',
    ['9%', '8%', '10%', '12%'],
    0,
    'SI = ₹2,025 → R = 9% p.a.',
  ),
  gaganQ(
    11,
    'If the amount obtained by A by investing ₹9,100 for three years at 10% p.a. simple interest equals the amount obtained by B investing a certain sum for five years at 8% p.a. simple interest, then 90% of the sum invested by B (in ₹) is:',
    ['7800', '7605', '8540', '8450'],
    1,
    'B = ₹9,100×130/140; 90% of B = ₹7,605.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}'
  ),
  gaganQ(
    12,
    'A sum at simple interest amounts to ₹6,000 in 4 years and to ₹6,750 in 7 years at the same rate p.a. The sum (in ₹) is:',
    ['5100', '4800', '4000', '5000'],
    3,
    '3-yr SI = ₹750 → 1-yr ₹250; P = ₹5,000.',
    'SSC CGL MAINS 2020 {03 Feb. 2022}'
  ),
  gaganQ(
    13,
    'A sum of ₹8,400 amounts to ₹11,046 at 8.75% p.a. simple interest in a certain time. What is the simple interest on ₹10,800 at the same rate for the same time?',
    ['3402', '3204', '3024', '3420'],
    0,
    'SI ∝ principal; 8400:10800 = 7:9 → SI = ₹3,402.',
  ),
  gaganQ(
    14,
    'A sum of ₹5,000 is divided into two parts such that SI on the first for 4⅕ yr at 6⅔% is double the SI on the second for 2¾ yr at 4%. The ratio of the second part to the first part is:',
    ['11:14', '11:13', '14:11', '13:11'],
    2,
    'A₁:A₂ = 11:14 → second:first = 14:11.',
  ),
  gaganQ(
    15,
    'A sum of ₹50,250 is divided into two parts such that SI on the first for 7½ years at 8⅓% p.a. is 5/2 times the SI on the second for 5¼ years at 8% p.a. What is the difference (in ₹) between the parts?',
    ['10275', '12750', '12570', '15270'],
    1,
    'Parts 42:25 on 67 units; difference 17×₹750 = ₹12,750.',
    'SSC CGL MAINS 2021 {08 Aug. 2022}'
  ),
  gaganQ(
    16,
    '₹20,000 and ₹40,000 are lent at 10% and 15% p.a. simple interest respectively for three years. What is the total simple interest?',
    ['36000', '24000', '32000', '28000'],
    1,
    '₹6,000 + ₹18,000 = ₹24,000.',
  ),
  gaganQ(
    17,
    'What is the simple interest on ₹12,000 at 15% p.a. for three years?',
    ['7200', '6000', '5400', '4500'],
    2,
    'SI = 12000×15×3/100 = ₹5,400.',
  ),
  gaganQ(
    18,
    'The difference of simple interest from two banks on ₹8,000 in 3 years is ₹800. If the annual rates are R₁ and R₂ (R₁ > R₂), then R₁ − R₂ is:',
    ['5⅓%', '3⅓%', '1⅓%', '2⅓%'],
    1,
    '(R₁−R₂)% = (800/3)/8000×100 = 3⅓%.',
    'SSC CGL 2022 Tier-II'
  ),
  gaganQ(
    19,
    'What is the ratio of SI at 21% for 8 years to SI at 21% for 21 years on the same sum?',
    ['8:21', '21:5', '5:21', '21:8'],
    0,
    'SI ∝ time → 8:21.',
  ),
  gaganQ(
    20,
    'Simplify: √(10 + √(25 + √(108 + √(154 + √225)))) / √(16 + 19.25 × 4²)',
    ['7/18', '2/9', '5/18', '1/9'],
    1,
    'Nested radicals → 4/18 = 2/9.',
  ),
  gaganQ(
    21,
    'In 5 years, the simple interest on Rs. X is 2/5 of the principal. The rate per annum is:',
    ['12%', '8%', '10%', '5%'],
    1,
    '2 = 5R/100 → R = 8%.',
  ),
  gaganQ(
    22,
    'A sum triples itself in 9 years at simple interest. Find the rate of interest per annum.',
    ['38²⁄₉%', '33⅓%', '27¹⁄₉%', '22²⁄₉%'],
    3,
    'SI = 2P in 9 yr → R = 200/9 = 22²⁄₉%.',
  ),
]
