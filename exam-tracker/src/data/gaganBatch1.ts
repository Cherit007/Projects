/**
 * Gagan Practice King — Batch 1 (first 5 chapters).
 * Signal before starting Batch 2 (Discount → …).
 */

import {
  GAGAN_LCM_HCF_PACK,
  GAGAN_LCM_HCF_PACK_ID,
  GAGAN_LCM_HCF_TOPIC_ID,
} from './gaganLcmHcfPack'
import {
  GAGAN_NUMBER_SYSTEM_PACK,
  GAGAN_NUMBER_SYSTEM_PACK_ID,
  GAGAN_NUMBER_SYSTEM_TOPIC_ID,
} from './gaganNumberSystemPack'
import {
  GAGAN_SIMPLIFICATION_PACK,
  GAGAN_SIMPLIFICATION_PACK_ID,
  GAGAN_SIMPLIFICATION_TOPIC_ID,
} from './gaganSimplificationPack'
import {
  PERCENTAGE_CHAMPION_PACK,
  PERCENTAGE_PACK_ID,
  PERCENTAGE_PACK_TOPIC_ID,
} from './percentageChampionPack'
import {
  PROFIT_LOSS_CHAMPION_PACK,
  PROFIT_LOSS_PACK_ID,
  PROFIT_LOSS_PACK_TOPIC_ID,
} from './profitLossChampionPack'
import type { GaganPackItem } from './gaganPackShared'

export type GaganSeedPack = {
  packId: string
  topicId: string
  promptPrefix: string
  label: string
  items: GaganPackItem[]
}

export const GAGAN_BATCH1_PACKS: GaganSeedPack[] = [
  {
    packId: GAGAN_NUMBER_SYSTEM_PACK_ID,
    topicId: GAGAN_NUMBER_SYSTEM_TOPIC_ID,
    promptPrefix: 'NS Q',
    label: 'Number System',
    items: GAGAN_NUMBER_SYSTEM_PACK,
  },
  {
    packId: GAGAN_SIMPLIFICATION_PACK_ID,
    topicId: GAGAN_SIMPLIFICATION_TOPIC_ID,
    promptPrefix: 'Simp Q',
    label: 'Simplification',
    items: GAGAN_SIMPLIFICATION_PACK,
  },
  {
    packId: GAGAN_LCM_HCF_PACK_ID,
    topicId: GAGAN_LCM_HCF_TOPIC_ID,
    promptPrefix: 'LCM Q',
    label: 'LCM & HCF',
    items: GAGAN_LCM_HCF_PACK,
  },
  {
    packId: PERCENTAGE_PACK_ID,
    topicId: PERCENTAGE_PACK_TOPIC_ID,
    promptPrefix: 'Pct Q',
    label: 'Percentage',
    items: PERCENTAGE_CHAMPION_PACK,
  },
  {
    packId: PROFIT_LOSS_PACK_ID,
    topicId: PROFIT_LOSS_PACK_TOPIC_ID,
    promptPrefix: 'P&L Q',
    label: 'Profit & Loss',
    items: PROFIT_LOSS_CHAMPION_PACK,
  },
]

export const GAGAN_BATCH1_TOPIC_IDS = GAGAN_BATCH1_PACKS.map((p) => p.topicId)

export {
  GAGAN_BATCH1_META,
  GAGAN_COMPLETE_QUANT,
  GAGAN_SECTIONAL_QUANT,
  GAGAN_TOPIC_TEST,
} from './gaganPackShared'
