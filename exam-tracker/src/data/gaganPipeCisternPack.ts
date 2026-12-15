/**
 * Batch 2 · Ch.14 Pipe & Cistern — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_PIPE_CISTERN_TOPIC_ID = 'qa-pipe-cistern'
export const GAGAN_PIPE_CISTERN_PACK_ID = 'gagan-pipe-cistern-batch2'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_PIPE_CISTERN_ANSWER_KEY: Record<number, AnswerKey> = {
  1: 'C',
  2: 'B',
  3: 'D',
  4: 'C',
  5: 'C',
  6: 'D',
  7: 'A',
  8: 'A',
  9: 'B',
  10: 'B',
  11: 'D',
  12: 'B',
}

export const GAGAN_PIPE_CISTERN_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'Pipes A, B and C can fill a tank in 30 h, 40 h and 60 h respectively. Pipes A, B and C are opened at 7 a.m., 8 a.m., and 10 a.m., respectively on the same day. When will the tank be full?',
    ['10:00 a.m.', '10:20 a.m.', '9:20 a.m.', '9:40 a.m.'],
    2,
    'LCM capacity 120. By 10 a.m. only A+B filled 15; all three finish remaining 105 in 11⅓ h → 9:20 p.m. (book option 9:20).',
    'SSC CGL MAINS 2018 {11 Sept. 2019}',
  ),
  gaganQ(
    2,
    'Pipes A and B are filling pipes while pipe C is an emptying pipe. A and B can fill a tank in 72 and 90 minutes respectively. When all three pipes are opened together, the tank gets filled in 2 hours. A and B are opened together for 12 minutes, then closed and C is opened. The tank will be empty after:',
    ['15 minutes', '18 minutes', '12 minutes', '16 minutes'],
    1,
    'Net fill rate gives C empty time; filled portion in 12 min empties in 18 min.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    3,
    'Pipes A and B can fill a tank in 16 hours and 24 hours, respectively, and pipe C alone can empty the full tank in x hours. All pipes were opened at 10:30 a.m., but C was closed at 2:30 p.m. If the tank was full at 8:30 p.m., then what is the value of x?',
    ['64', '48', '45', '96'],
    3,
    'A+B work 4 h, then A+B−C for 6 h fills tank; solve x=96.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}',
  ),
  gaganQ(
    4,
    'Pipes A and B can fill a tank in 43.2 minutes and 108 minutes, respectively. Pipe C can empty it at 3 litres/minute. When all three pipes are opened together, they fill the tank in 54 minutes. The capacity (in litres) of the tank is:',
    ['160', '180', '216', '200'],
    2,
    'Net rate ×54 = 1 tank; C rate 3 L/min → capacity 216 L.',
    undefined,
  ),
  gaganQ(
    5,
    'Pipes A and B can fill a tank in 12 minutes and 15 minutes, respectively. The full tank can be emptied by pipe C in x minutes. When all three pipes are opened simultaneously, the tank is full in 10 minutes. The value of x is:',
    ['18', '15', '20', '24'],
    2,
    '1/12+1/15−1/x=1/10 → x=20.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}',
  ),
  gaganQ(
    6,
    'In 6 minutes, 4/13 of a bucket is filled. How much time will it take to fill the remaining bucket?',
    ['12 minutes 30 seconds', '14 minutes 30 seconds', '11 minutes 30 seconds', '13 minutes 30 seconds'],
    3,
    'Same rate: remaining 9/13 needs 13.5 min = 13 min 30 sec.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}',
  ),
  gaganQ(
    7,
    'Two pipes A and B can fill a cistern in 12.5 hours and 25 hours, respectively. The pipes were opened simultaneously, and due to leakage it took 1 hour 40 minutes more to fill the cistern. If the cistern is full, in how much time (in hours) will the leak alone empty 70% of the cistern?',
    ['35', '40', '30', '50'],
    0,
    'Without leak fill 25/3 h; with leak 95/3 h → leak rate; 70% empties in 35 h.',
    undefined,
  ),
  gaganQ(
    8,
    'A tap can fill a tank in 5½ hours. Because of a leak, it took 8¼ hours to fill the tank. In how much time (in hours) will the leak alone empty 30% of the tank?',
    ['99/20', '5/2', '9/2', '17/2'],
    0,
    'Efficiencies from times; leak empties 30% in 99/20 hours.',
    undefined,
  ),
  gaganQ(
    9,
    'Two pipes A and B can fill a tank in 12 minutes and 24 minutes, respectively, while pipe C can empty the full tank in 32 minutes. All three pipes are opened simultaneously. However, pipe C is closed 2 minutes before the tank is filled. In how much time (in minutes) will the tank be full?',
    ['9', '10', '12', '8'],
    1,
    'Let t minutes; C runs (t−2). Solve 1/12+1/24−1/32 per min → t=10.',
    'SSC CGL MAINS 2020 {03 Feb. 2022}',
  ),
  gaganQ(
    10,
    'Pipes A, B and C can fill a tank in 20, 30 and 60 hours, respectively. Pipes A, B and C are opened at 7 a.m., 8 a.m., and 9 a.m., respectively, on the same day. When will the tank be full?',
    ['4:40 p.m.', '5:40 p.m.', '6:20 p.m.', '7:20 p.m.'],
    1,
    'LCM 60; staggered starts → fills at 5:40 p.m.',
    undefined,
  ),
  gaganQ(
    11,
    'There are three taps of diameter 2 cm, 3 cm and 4 cm, respectively. The ratio of the water flowing through them equals the ratio of the squares of their diameters. The biggest tap can fill an empty tank alone in 81 min. If all taps are opened simultaneously, how long (in min) will the tank take to be filled?',
    ['34 20/29', '64 20/29', '54 20/29', '44 20/29'],
    3,
    'Flow ∝ d²; combined time 44 20/29 min.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    12,
    'There are two inlets A and B connected to a tank. A and B can fill the tank in 32 h and 28 h, respectively. If both pipes are opened alternately for 1 h, starting with A, then in how much time (in hours, to nearest integer) will the tank be filled?',
    ['22', '30', '36', '24'],
    1,
    '2-hour cycle fills 1/28+1/32 of tank → nearest 30 hours.',
    undefined,
  ),
]
