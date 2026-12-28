/**
 * Gagan Practice King — Batch 4.
 * Ch.26–27 (Statistics + CHSL Mains 2022) finish the Practice King TOC.
 */

import type { GaganSeedPack } from './gaganBatch1'
import {
  GAGAN_CHSL_MAINS_2022_PACK,
  GAGAN_CHSL_MAINS_2022_PACK_ID,
  GAGAN_CHSL_MAINS_2022_TOPIC_ID,
} from './gaganChslMains2022Pack'
import { GAGAN_BATCH4_CHAPTERS } from './gaganPackShared'
import {
  GAGAN_STATISTICS_PACK,
  GAGAN_STATISTICS_PACK_ID,
  GAGAN_STATISTICS_TOPIC_ID,
} from './gaganStatisticsPack'

export const GAGAN_BATCH4_META = {
  book: 'CGL & CHSL Practice King (Gagan Pratap / Champion)',
  batch: 4,
  chapters: GAGAN_BATCH4_CHAPTERS,
}

export const GAGAN_BATCH4_PACKS: GaganSeedPack[] = [
  {
    packId: GAGAN_STATISTICS_PACK_ID,
    topicId: GAGAN_STATISTICS_TOPIC_ID,
    promptPrefix: 'Stat Q',
    label: 'Statistics',
    items: GAGAN_STATISTICS_PACK,
  },
  {
    packId: GAGAN_CHSL_MAINS_2022_PACK_ID,
    topicId: GAGAN_CHSL_MAINS_2022_TOPIC_ID,
    promptPrefix: 'CHSL Q',
    label: 'CHSL Mains 2022',
    items: GAGAN_CHSL_MAINS_2022_PACK,
  },
]

export const GAGAN_BATCH4_TOPIC_IDS = [
  ...new Set(GAGAN_BATCH4_PACKS.map((p) => p.topicId)),
]
