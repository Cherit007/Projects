/**
 * Gagan Practice King — Batch 4.
 * Ch.26–27 (Statistics + CHSL Mains 2022) finish the Practice King TOC,
 * plus Concept King ClassNotes Mains for NS → P&L (extra bank depth).
 */

import type { GaganSeedPack } from './gaganBatch1'
import {
  GAGAN_CHSL_MAINS_2022_PACK,
  GAGAN_CHSL_MAINS_2022_PACK_ID,
  GAGAN_CHSL_MAINS_2022_TOPIC_ID,
} from './gaganChslMains2022Pack'
import {
  GAGAN_LCM_HCF_MAINS_PACK,
  GAGAN_LCM_HCF_MAINS_PACK_ID,
  GAGAN_LCM_HCF_MAINS_TOPIC_ID,
} from './gaganLcmHcfMainsPack'
import {
  GAGAN_NUMBER_SYSTEM_MAINS_PACK,
  GAGAN_NUMBER_SYSTEM_MAINS_PACK_ID,
  GAGAN_NUMBER_SYSTEM_MAINS_TOPIC_ID,
} from './gaganNumberSystemMainsPack'
import { GAGAN_BATCH4_CHAPTERS } from './gaganPackShared'
import {
  GAGAN_PERCENTAGE_MAINS_PACK,
  GAGAN_PERCENTAGE_MAINS_PACK_ID,
  GAGAN_PERCENTAGE_MAINS_TOPIC_ID,
} from './gaganPercentageMainsPack'
import {
  GAGAN_PROFIT_LOSS_MAINS_PACK,
  GAGAN_PROFIT_LOSS_MAINS_PACK_ID,
  GAGAN_PROFIT_LOSS_MAINS_TOPIC_ID,
} from './gaganProfitLossMainsPack'
import {
  GAGAN_SIMPLIFICATION_MAINS_PACK,
  GAGAN_SIMPLIFICATION_MAINS_PACK_ID,
  GAGAN_SIMPLIFICATION_MAINS_TOPIC_ID,
} from './gaganSimplificationMainsPack'
import {
  GAGAN_STATISTICS_PACK,
  GAGAN_STATISTICS_PACK_ID,
  GAGAN_STATISTICS_TOPIC_ID,
} from './gaganStatisticsPack'

export const GAGAN_BATCH4_META = {
  book: 'CGL & CHSL Practice King + Concept King ClassNotes (Gagan / Champion)',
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
  {
    packId: GAGAN_NUMBER_SYSTEM_MAINS_PACK_ID,
    topicId: GAGAN_NUMBER_SYSTEM_MAINS_TOPIC_ID,
    promptPrefix: 'NS Mains Q',
    label: 'Number System (Mains)',
    items: GAGAN_NUMBER_SYSTEM_MAINS_PACK,
  },
  {
    packId: GAGAN_SIMPLIFICATION_MAINS_PACK_ID,
    topicId: GAGAN_SIMPLIFICATION_MAINS_TOPIC_ID,
    promptPrefix: 'Simp Mains Q',
    label: 'Simplification (Mains)',
    items: GAGAN_SIMPLIFICATION_MAINS_PACK,
  },
  {
    packId: GAGAN_LCM_HCF_MAINS_PACK_ID,
    topicId: GAGAN_LCM_HCF_MAINS_TOPIC_ID,
    promptPrefix: 'LCM Mains Q',
    label: 'LCM & HCF (Mains)',
    items: GAGAN_LCM_HCF_MAINS_PACK,
  },
  {
    packId: GAGAN_PERCENTAGE_MAINS_PACK_ID,
    topicId: GAGAN_PERCENTAGE_MAINS_TOPIC_ID,
    promptPrefix: 'Pct Mains Q',
    label: 'Percentage (Mains)',
    items: GAGAN_PERCENTAGE_MAINS_PACK,
  },
  {
    packId: GAGAN_PROFIT_LOSS_MAINS_PACK_ID,
    topicId: GAGAN_PROFIT_LOSS_MAINS_TOPIC_ID,
    promptPrefix: 'P&L Mains Q',
    label: 'Profit & Loss (Mains)',
    items: GAGAN_PROFIT_LOSS_MAINS_PACK,
  },
]

export const GAGAN_BATCH4_TOPIC_IDS = [
  ...new Set(GAGAN_BATCH4_PACKS.map((p) => p.topicId)),
]
