/**
 * Batch 2 · Compound Interest — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_COMPOUND_INTEREST_TOPIC_ID = 'qa-compound-interest'
export const GAGAN_COMPOUND_INTEREST_PACK_ID = 'gagan-ci-batch2'

export const GAGAN_COMPOUND_INTEREST_ANSWER_KEY: Record<number, AnswerKey> = {
  1: 'B',
  2: 'D',
  3: 'D',
  4: 'C',
  5: 'D',
  6: 'D',
  7: 'A',
  8: 'B',
  9: 'B',
  10: 'B',
  11: 'A',
  12: 'A',
  13: 'D',
  14: 'C',
  15: 'B',
  16: 'C',
  17: 'D',
  18: 'C',
  19: 'D',
  20: 'D',
  21: 'A',
  22: 'B',
  23: 'C',
}

export const GAGAN_COMPOUND_INTEREST_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'A sum of ₹18,000 is lent at 10% p.a. compound interest, compounded annually. What is the difference between the compound interest for the 3rd year and the 4th year?',
    ['215.40', '217.80', '220.60', '221.80'],
    1,
    'Year-on-year CI diff = 1.21% of ₹18,000 = ₹217.80.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}'
  ),
  gaganQ(
    2,
    'What is the compound interest on ₹31,250 for 2 years at 12% p.a. if interest is compounded every 8 months?',
    ['8106', '8016', '8156', '8116'],
    3,
    '8-monthly rate 8% for 3 terms → CI = ₹8,116.',
  ),
  gaganQ(
    3,
    'What is the compound interest on ₹7,200 for 2⅖ years at 20% p.a., compounded yearly (nearest integer)?',
    ['4290', '3960', '4205', '3997'],
    3,
    'CI ≈ ₹3,997 (69.4 units on principal scale).',
    'SSC CGL MAINS 2018 {12 Sept. 2019}'
  ),
  gaganQ(
    4,
    'A loan is returned in two equal yearly instalments of ₹44,100 each at 5% p.a. compounded annually. The total interest paid is:',
    ['5840', '6000', '6200', '6280'],
    2,
    'PW vs instalments → interest 62 units = ₹6,200.',
  ),
  gaganQ(
    5,
    'A loan was returned in two equal half-yearly instalments of ₹6,760 each. If interest was 8% p.a. compounded yearly, the interest paid was:',
    ['750', '810', '790', '770'],
    3,
    'Interest = 77 units → ₹770.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}'
  ),
  gaganQ(
    6,
    'A sum amounts to ₹4,205.55 at 15% p.a. in 2⅖ years, compounded yearly. The sum is:',
    ['3200', '3500', '2700', '3000'],
    3,
    'Principal = ₹3,000.',
  ),
  gaganQ(
    7,
    'A sum amounts to ₹15,500 in 2 years at 12% p.a. simple interest. The same sum amounts to what in 1½ years at 10% p.a. compounded half-yearly (nearest ₹1)?',
    ['14470', '13460', '14360', '15125'],
    0,
    'P = ₹12,500; half-yearly 5% for 3 terms → ≈ ₹14,470.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}'
  ),
  gaganQ(
    8,
    'Surekha borrowed money and returned it in two equal annual instalments of ₹5,547 each at 7½% p.a. compounded yearly. The total interest paid was:',
    ['1144', '1134', '1096', '1126'],
    1,
    'Interest = 378 units = ₹1,134.',
  ),
  gaganQ(
    9,
    'The compound interest on ₹5,500 at 15% p.a. for 2 years, with interest compounded every 8 months, is:',
    ['1880', '1820.50', '1773.75', '1850'],
    1,
    'Three 10% cycles → CI ≈ ₹1,820.50.',
  ),
  gaganQ(
    10,
    'The compound interest on ₹20,000 at 15% p.a. for 2⅔ years, compounded yearly, is:',
    ['9098', '9095', '8896', '9000'],
    1,
    'CI = ₹9,095.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}'
  ),
  gaganQ(
    11,
    'A loan is returned in two equal yearly instalments at 10% p.a. compounded annually; each instalment is ₹5,808. Total interest charged is:',
    ['1536', '1632', '1602', '1563'],
    0,
    'Interest = 32 units = ₹1,536.',
  ),
  gaganQ(
    12,
    '₹10,500 amounts to ₹13,650 in 2 years at simple interest. The same sum amounts to what in 1 year at the same rate if interest is compounded half-yearly (nearest ₹1)?',
    ['12134', '12314', '12124', '12143'],
    0,
    'R = 15% → half-yearly amount ≈ ₹12,134.',
  ),
  gaganQ(
    13,
    'Rahul invested equal sums under CI scheme A (10% p.a.) and B (12% p.a.), compounded annually. CI from A after 2 years is ₹1,050. Interest from B after 2 years is:',
    ['1722', '1372', '1270', '1272'],
    3,
    'Principal ₹5,000; B gives 25.44% → ₹1,272.',
    'SSC CGL MAINS 2019 {18 Nov. 2020}'
  ),
  gaganQ(
    14,
    'At what rate p.a. compounded annually will ₹15,625 amount to ₹21,952 in three years?',
    ['8%', '10%', '12%', '9%'],
    2,
    'Cube-root ratio 25:28 → R = 12%.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}'
  ),
  gaganQ(
    15,
    'What is the difference (in ₹) between interest on ₹50,000 for one year at 8% compounded half-yearly versus yearly?',
    ['70', '80', '50', '100'],
    1,
    'Effective half-yearly rate 8.16% vs 8% → Δ = ₹80.',
  ),
  gaganQ(
    16,
    'A sum becomes ₹11,880 after 4 years and ₹17,820 after 6 years on annual CI. Half of the initial sum (in ₹) is:',
    ['2750', '2530', '2640', '2410'],
    2,
    'Half of sum = ₹2,640.',
  ),
  gaganQ(
    17,
    'A loan is repaid in two equal yearly instalments of ₹5,808 at 10% p.a. compounded annually. 60% of the total interest charged (nearest ₹) is:',
    ['917', '911', '913', '922'],
    3,
    '60% of ₹1,536 ≈ ₹922.',
  ),
  gaganQ(
    18,
    'CI (annually) on a sum at 8% for 2 years is ₹6,656. The simple interest for 2 years at the same rate is:',
    ['5600', '6224', '6400', '6336'],
    2,
    'P = ₹40,000; SI = ₹6,400.',
    'SSC CGL MAINS 2021 {08 Aug. 2022}'
  ),
  gaganQ(
    19,
    'Vipul and Manish invest ₹15,000 and ₹20,000 at 20% and 30% p.a. CI respectively for 3 years. Total CI earned is:',
    ['32480', '31688', '29460', '34860'],
    3,
    'Total CI = ₹34,860.',
  ),
  gaganQ(
    20,
    'If interest is compounded half-yearly, find CI on ₹8,000 at 20% p.a. for 1 year.',
    ['1675', '1690', '1685', '1680'],
    3,
    'Two half-years at 10% → 21% CI = ₹1,680.',
    'SSC CGL 2022 Tier-II'
  ),
  gaganQ(
    21,
    'CI on ₹25,000 after 3 years at 12% p.a. compounded yearly is:',
    ['10123.20', '9824.00', '10520.00', '9956.86'],
    0,
    'Amount ₹35,123.20; CI = ₹10,123.20.',
  ),
  gaganQ(
    22,
    'Amount (integer) when ₹6,500 is borrowed at 10% p.a. for 2 years, CI half-yearly:',
    ['8150', '7900', '7650', '8250'],
    1,
    'Half-yearly compounding → ₹7,900.',
  ),
  gaganQ(
    23,
    'Rajnish borrowed ₹1,500 and repaid in two equal annual instalments (first after 1 year) at 40% p.a. CI. Each instalment (in ₹) was:',
    ['1125', '1470', '1225', '1350'],
    2,
    'Instalment = 49 units = ₹1,225.',
  ),
]
