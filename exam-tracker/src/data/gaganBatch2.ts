/**
 * Gagan Practice King — Batch 2 (Ch.6–15).
 * Signal before starting Batch 3 (Boat & Stream → …).
 */

import {
  GAGAN_AVERAGE_PACK,
  GAGAN_AVERAGE_PACK_ID,
  GAGAN_AVERAGE_TOPIC_ID,
} from './gaganAveragePack'
import {
  GAGAN_COMPOUND_INTEREST_PACK,
  GAGAN_COMPOUND_INTEREST_PACK_ID,
  GAGAN_COMPOUND_INTEREST_TOPIC_ID,
} from './gaganCompoundInterestPack'
import {
  GAGAN_DISCOUNT_PACK,
  GAGAN_DISCOUNT_PACK_ID,
  GAGAN_DISCOUNT_TOPIC_ID,
} from './gaganDiscountPack'
import {
  GAGAN_MIXTURE_PACK,
  GAGAN_MIXTURE_PACK_ID,
  GAGAN_MIXTURE_TOPIC_ID,
} from './gaganMixtureAlligationPack'
import {
  GAGAN_PARTNERSHIP_PACK,
  GAGAN_PARTNERSHIP_PACK_ID,
  GAGAN_PARTNERSHIP_TOPIC_ID,
} from './gaganPartnershipPack'
import {
  GAGAN_PIPE_CISTERN_PACK,
  GAGAN_PIPE_CISTERN_PACK_ID,
  GAGAN_PIPE_CISTERN_TOPIC_ID,
} from './gaganPipeCisternPack'
import {
  GAGAN_RATIO_PROPORTION_PACK,
  GAGAN_RATIO_PROPORTION_PACK_ID,
  GAGAN_RATIO_PROPORTION_TOPIC_ID,
} from './gaganRatioProportionPack'
import {
  GAGAN_SIMPLE_INTEREST_PACK,
  GAGAN_SIMPLE_INTEREST_PACK_ID,
  GAGAN_SIMPLE_INTEREST_TOPIC_ID,
} from './gaganSimpleInterestPack'
import {
  GAGAN_SPEED_DISTANCE_PACK,
  GAGAN_SPEED_DISTANCE_PACK_ID,
  GAGAN_SPEED_DISTANCE_TOPIC_ID,
} from './gaganSpeedDistancePack'
import {
  GAGAN_TIME_WORK_PACK,
  GAGAN_TIME_WORK_PACK_ID,
  GAGAN_TIME_WORK_TOPIC_ID,
} from './gaganTimeWorkPack'
import type { GaganSeedPack } from './gaganBatch1'

export const GAGAN_BATCH2_META = {
  book: 'CGL & CHSL Practice King (Gagan Pratap / Champion)',
  batch: 2,
  chapters: [
    'Discount',
    'Simple Interest',
    'Compound Interest',
    'Ratio & Proportion',
    'Mixture & Alligation',
    'Partnership',
    'Average',
    'Time & Work',
    'Pipe & Cistern',
    'Time, Speed & Distance',
  ] as const,
}

export const GAGAN_BATCH2_PACKS: GaganSeedPack[] = [
  {
    packId: GAGAN_DISCOUNT_PACK_ID,
    topicId: GAGAN_DISCOUNT_TOPIC_ID,
    promptPrefix: 'Disc Q',
    label: 'Discount',
    items: GAGAN_DISCOUNT_PACK,
  },
  {
    packId: GAGAN_SIMPLE_INTEREST_PACK_ID,
    topicId: GAGAN_SIMPLE_INTEREST_TOPIC_ID,
    promptPrefix: 'SI Q',
    label: 'Simple Interest',
    items: GAGAN_SIMPLE_INTEREST_PACK,
  },
  {
    packId: GAGAN_COMPOUND_INTEREST_PACK_ID,
    topicId: GAGAN_COMPOUND_INTEREST_TOPIC_ID,
    promptPrefix: 'CI Q',
    label: 'Compound Interest',
    items: GAGAN_COMPOUND_INTEREST_PACK,
  },
  {
    packId: GAGAN_RATIO_PROPORTION_PACK_ID,
    topicId: GAGAN_RATIO_PROPORTION_TOPIC_ID,
    promptPrefix: 'Ratio Q',
    label: 'Ratio & Proportion',
    items: GAGAN_RATIO_PROPORTION_PACK,
  },
  {
    packId: GAGAN_MIXTURE_PACK_ID,
    topicId: GAGAN_MIXTURE_TOPIC_ID,
    promptPrefix: 'Mix Q',
    label: 'Mixture & Alligation',
    items: GAGAN_MIXTURE_PACK,
  },
  {
    packId: GAGAN_PARTNERSHIP_PACK_ID,
    topicId: GAGAN_PARTNERSHIP_TOPIC_ID,
    promptPrefix: 'Part Q',
    label: 'Partnership',
    items: GAGAN_PARTNERSHIP_PACK,
  },
  {
    packId: GAGAN_AVERAGE_PACK_ID,
    topicId: GAGAN_AVERAGE_TOPIC_ID,
    promptPrefix: 'Avg Q',
    label: 'Average',
    items: GAGAN_AVERAGE_PACK,
  },
  {
    packId: GAGAN_TIME_WORK_PACK_ID,
    topicId: GAGAN_TIME_WORK_TOPIC_ID,
    promptPrefix: 'TW Q',
    label: 'Time & Work',
    items: GAGAN_TIME_WORK_PACK,
  },
  {
    packId: GAGAN_PIPE_CISTERN_PACK_ID,
    topicId: GAGAN_PIPE_CISTERN_TOPIC_ID,
    promptPrefix: 'Pipe Q',
    label: 'Pipe & Cistern',
    items: GAGAN_PIPE_CISTERN_PACK,
  },
  {
    packId: GAGAN_SPEED_DISTANCE_PACK_ID,
    topicId: GAGAN_SPEED_DISTANCE_TOPIC_ID,
    promptPrefix: 'Speed Q',
    label: 'Time, Speed & Distance',
    items: GAGAN_SPEED_DISTANCE_PACK,
  },
]

export const GAGAN_BATCH2_TOPIC_IDS = GAGAN_BATCH2_PACKS.map((p) => p.topicId)

/** All seeded Gagan topic ids (Batch 1 + 2) for sectional / complete mixes. */
export { GAGAN_BATCH1_TOPIC_IDS } from './gaganBatch1'
