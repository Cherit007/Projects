/**
 * Batch 3 · Ch.19 Height & Distance — Gagan Practice King (TCS).
 */

import { gaganQ, type GaganPackItem } from './gaganPackShared'
import type { AnswerKey } from '../utils/questionBank'

export const GAGAN_HEIGHT_DISTANCE_TOPIC_ID = 'qa-height-distance'
export const GAGAN_HEIGHT_DISTANCE_PACK_ID = 'gagan-height-distance-batch3'

const A = 'A' as const
const B = 'B' as const
const C = 'C' as const
const D = 'D' as const

export const GAGAN_HEIGHT_DISTANCE_ANSWER_KEY: Record<number, AnswerKey> = {
  1: D,
  2: A,
  3: A,
  4: A,
  5: A,
  6: B,
  7: D,
  8: C,
  9: D,
  10: C,
  11: A,
  12: A,
}

export const GAGAN_HEIGHT_DISTANCE_PACK: GaganPackItem[] = [
  gaganQ(
    1,
    'From the top of a tower the angles of depression of two objects on the ground on the same side of it are observed to be 60° and 30° respectively and the distance between the objects is 400√3 m. The height (in m) of the tower is:',
    ['600√3', '800√3', '800', '600'],
    3,
    'h(cot30°−cot60°)=400√3 → h(√3−1/√3)=400√3 → h·(2/√3)=400√3 → h=600.',
    'SSC CGL MAINS 2018 {11 Sept. 2019}',
  ),
  gaganQ(
    2,
    'From a point exactly midway between the foot of two towers P and Q, the angles of elevation of their tops are 30° and 60°, respectively. The ratio of the height of P to that of Q is:',
    ['1 : 3', '1 : 2', '1 : 2√3', '2 : 3√3'],
    0,
    'Same base distance d: hP=d·tan30°=d/√3, hQ=d·tan60°=d√3 → ratio 1:3.',
    'SSC CGL MAINS 2018 {12 Sept. 2019}',
  ),
  gaganQ(
    3,
    'P and Q are two points on the ground on either side of a pole. The angles of elevation of the top of the pole as observed from P and Q are 60° and 30°, respectively and the distance between them is 84√3 m. What is the height (in m) of the pole?',
    ['63', '73.5', '52.5', '6'],
    0,
    'h(cot30°+cot60°)=84√3 → h(√3+1/√3)=84√3 → h·(2/√3)=84√3 → h=63.',
    'SSC CGL MAINS 2018 {13 Sept. 2019}',
  ),
  gaganQ(
    4,
    'As observed from the top of a light house, 120√3 m above the sea level, the angle of depression of a ship sailing towards it changes from 30° to 60°. The distance travelled by the ship during the period of observation is:',
    ['240 m', '240√3 m', '180√3 m', '180 m'],
    0,
    'd1=h·cot30°=120√3·√3=360; d2=h·cot60°=120√3/√3=120; distance=360−120=240 m.',
    'SSC CGL MAINS 2019 {15 Nov. 2020}',
  ),
  gaganQ(
    5,
    'From the top of a hill, 240 m high, the angles of depression of the top and bottom of a pole are 30° and 60°, respectively. The difference (in m) between the height of the pole and its distance from the hill is:',
    ['80(2−√3)', '120(√3−1)', '120(2−√3)', '80(√3−1)'],
    0,
    'Distance from hill x=240·cot60°=240/√3=80√3. Pole height=240−x·tan30°=240−80=160. Difference |160−80√3|=80(2−√3).',
    'SSC CGL MAINS 2019 {16 Nov. 2020}',
  ),
  gaganQ(
    6,
    'The length of the shadow of a vertical tower on level ground increases by 10 m when the altitude of the sun changes from 45° to 30°. The height of the tower is:',
    ['10(√3+1) m', '5(√3+1) m', '5√3 m', '10√3 m'],
    1,
    'h(cot30°−cot45°)=10 → h(√3−1)=10 → h=10/(√3−1)=5(√3+1).',
    'SSC CGL MAINS 2019 {18 Nov. 2020}',
  ),
  gaganQ(
    7,
    'The angles of elevation of the top of a tower 25√3 m high from two points on the level ground on its opposite sides are 45° and 60°. What is the distance (in m) between the two points (correct to one decimal place)?',
    ['45.3', '58.4', '50.6', '68.3'],
    3,
    'd=h(cot45°+cot60°)=25√3(1+1/√3)=25√3+25≈43.3+25=68.3.',
    'SSC CGL MAINS 2020 {29 Jan. 2022}',
  ),
  gaganQ(
    8,
    'Two pillars A and B of the same height are on opposite sides of a road which is 40 m wide. The angles of elevation of the tops of the pillars A and B are 30° and 45°, respectively, at a point on the road between the pillars. What is the distance (in m) of the point from the foot of pillar A?',
    ['40(√3−1)', '20(2−√3)', '20(3−√3)', '39√3'],
    2,
    'Let distance from A be x; then h=x/√3=(40−x)·1 → x=40√3−x√3 → x(1+√3)=40√3 → x=20(3−√3).',
    'SSC CGL MAINS 2020 {03 Feb. 2022}',
  ),
  gaganQ(
    9,
    'A person 1.8 metre tall is 30√3 metre away from a tower. If the angle of elevation from his eye to the top of the tower is 30°, then what is the height (in m) of the tower?',
    ['32.5', '37.8', '30.5', '31.8'],
    3,
    'Tower above eye=30√3·tan30°=30. Total height=30+1.8=31.8.',
    'SSC CGL MAINS 2021 {08 Aug. 2022}',
  ),
  gaganQ(
    10,
    'Two ships are on the opposite sides of a light house such that all three of them are collinear. The angles of depression of the two ships from the top of the light house are 30° and 60°. If the ships are 230√3 m apart, then find the height of the light house (in m).',
    ['175.4', '165.2', '172.5', '180.5'],
    2,
    'h(cot30°+cot60°)=230√3 → h(√3+1/√3)=230√3 → h·(2/√3)=230√3 → h=345/2=172.5.',
    'SSC CGL 2022 Tier-II',
  ),
  gaganQ(
    11,
    'The angle of elevation of the top of a building at a distance of 70 m from its foot on a horizontal plane is found to be 60°. Find the height of the building.',
    ['70√3 m', '60√3 m', '50√3 m', '70/√3 m'],
    0,
    'h=70·tan60°=70√3 m.',
    'Height & Distance',
  ),
  gaganQ(
    12,
    'From the top of an upright pole 24√3 feet high, the angle of elevation of the top of an upright tower was 60°. If the foot of the pole was 60 feet away from the foot of the tower, what tall (in feet) was the tower?',
    ['84√3', '36√3', '44√3', '60√3'],
    0,
    'Extra height above pole=60·tan60°=60√3. Tower=24√3+60√3=84√3.',
    'Height & Distance',
  ),
]
