/**
 * Batch 3 · Ch.16 Boat & Stream — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_BOAT_STREAM_TOPIC_ID = 'qa-boat-stream'
export const GAGAN_BOAT_STREAM_PACK_ID = 'gagan-boat-stream-batch3'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_BOAT_STREAM_ANSWER_KEY: Record<number, AnswerKey> = {
  1: D,
  2: B,
  3: C,
  4: C,
  5: C,
  6: A,
}

export const GAGAN_BOAT_STREAM_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'Abhi rows upstream a distance of 28 km in 4 h and rows downstream a distance of 50 km in 2 h. To row a distance of 44.8 km in still water, he will take:',
    ['3.2 hr', '2.2 hr', '2.4 hr', '2.8 hr'],
    3,
    'Upstream speed 28/4=7, downstream 50/2=25 → boat B=16 km/h, stream S=9 km/h. Time in still water = 44.8/16 = 2.8 h.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}',
  ),
  gaganQ(
    2,
    'The speed of a boat in still water is 18 km/h and the speed of the current is 6 km/h. In how much time (in hours) will the boat travel a distance of 90 km upstream and the same distance downstream?',
    ['9½ hr', '11¼ hr', '12 hr', '10 hr'],
    1,
    'Upstream 90/(18−6)=7.5 h; downstream 90/(18+6)=3.75 h; total = 11.25 h = 11¼ hr.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    3,
    'A man can row a distance of 900 meters against the stream in 12 minutes and returns to the starting points in 9 minutes. What is the speed (in km/h) of the man in still water?',
    ['4½ km/h', '6 km/h', '5¼ km/h', '5 km/h'],
    2,
    '0.9/(x−y)=12/60 and 0.9/(x+y)=9/60 → x−y=4.5, x+y=6 → x=5.25 km/h.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    4,
    'A boat can go 5 km upstream and 7½ km downstream in 45 minutes. It can also go 5 km downstream and 2½ km upstream in 25 minutes. How much time (in minutes) will it take to go 6 km upstream?',
    ['30', '24', '36', '32'],
    2,
    'From 5/(B−S)+7.5/(B+S)=45/60 and 5/(B+S)+2.5/(B−S)=25/60 → B−S=10, B+S=30 → B=20; 6 km upstream = 6/10 h = 36 min.',
    'SSC CGL MAINS 2019 {16 Nov. 2020}',
  ),
  gaganQ(
    5,
    'A man can row 10 km/h in still water. When the river is running at a speed of 4.5 km/h, then it takes him 2 h to row to a place and comes back to the initial point. How far is the place (in km) (rounded off to two decimal places)?',
    ['5.50', '8.98', '7.98', '6.25'],
    2,
    'Let distance D. Downstream speed 14.5, upstream 5.5 → 2D/14.5 + 2D/5.5 = 2 → D ≈ 7.98 km.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    6,
    'A boat covers 35 km downstream in 2 h and covers the same distance upstream in 7 h. Find the speed (in km/h) of the boat in still water',
    ['11.25', '28.75', '18.25', '10.55'],
    0,
    'Downstream 17.5 km/h, upstream 5 km/h → still water = (17.5+5)/2 = 11.25 km/h.',
  ),
]