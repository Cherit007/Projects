/**
 * Thin Gagan Practice King catalog metadata for the Practice UI.
 * Question stems live in Firestore (`catalog/gaganQbank/questions`);
 * pack TS files are authoring input for `npm run seed:qbank` only.
 */

export type GaganCatalogTopic = {
  packId: string
  topicId: string
  promptPrefix: string
  label: string
  batch: 1 | 2 | 3 | 4
}

export const GAGAN_CATALOG_TOPICS: GaganCatalogTopic[] = [
  // Batch 1
  {
    packId: 'gagan-number-system-batch1',
    topicId: 'qa-number-system',
    promptPrefix: 'NS Q',
    label: 'Number System',
    batch: 1,
  },
  {
    packId: 'gagan-simplification-1-6',
    topicId: 'qa-simplification',
    promptPrefix: 'Simp Q',
    label: 'Simplification',
    batch: 1,
  },
  {
    packId: 'gagan-lcm-hcf-1-9',
    topicId: 'qa-lcm-hcf',
    promptPrefix: 'LCM Q',
    label: 'LCM & HCF',
    batch: 1,
  },
  {
    packId: 'pct-champion-ssc-1-53',
    topicId: 'qa-percentage',
    promptPrefix: 'Pct Q',
    label: 'Percentage',
    batch: 1,
  },
  {
    packId: 'pl-champion-ssc-1-73',
    topicId: 'qa-profit-loss',
    promptPrefix: 'P&L Q',
    label: 'Profit & Loss',
    batch: 1,
  },
  // Batch 2
  {
    packId: 'gagan-discount-batch2',
    topicId: 'qa-discount',
    promptPrefix: 'Disc Q',
    label: 'Discount',
    batch: 2,
  },
  {
    packId: 'gagan-si-batch2',
    topicId: 'qa-simple-interest',
    promptPrefix: 'SI Q',
    label: 'Simple Interest',
    batch: 2,
  },
  {
    packId: 'gagan-ci-batch2',
    topicId: 'qa-compound-interest',
    promptPrefix: 'CI Q',
    label: 'Compound Interest',
    batch: 2,
  },
  {
    packId: 'gagan-ratio-batch2',
    topicId: 'qa-ratio-proportion',
    promptPrefix: 'Ratio Q',
    label: 'Ratio & Proportion',
    batch: 2,
  },
  {
    packId: 'gagan-mixture-batch2',
    topicId: 'qa-mixture-alligation',
    promptPrefix: 'Mix Q',
    label: 'Mixture & Alligation',
    batch: 2,
  },
  {
    packId: 'gagan-partnership-batch2',
    topicId: 'qa-partnership',
    promptPrefix: 'Part Q',
    label: 'Partnership',
    batch: 2,
  },
  {
    packId: 'gagan-average-batch2',
    topicId: 'qa-average',
    promptPrefix: 'Avg Q',
    label: 'Average',
    batch: 2,
  },
  {
    packId: 'gagan-time-work-batch2',
    topicId: 'qa-time-work',
    promptPrefix: 'TW Q',
    label: 'Time & Work',
    batch: 2,
  },
  {
    packId: 'gagan-pipe-cistern-batch2',
    topicId: 'qa-pipe-cistern',
    promptPrefix: 'Pipe Q',
    label: 'Pipe & Cistern',
    batch: 2,
  },
  {
    packId: 'gagan-speed-batch2',
    topicId: 'qa-speed',
    promptPrefix: 'Speed Q',
    label: 'Time, Speed & Distance',
    batch: 2,
  },
  // Batch 3
  {
    packId: 'gagan-boat-stream-batch3',
    topicId: 'qa-boat-stream',
    promptPrefix: 'Boat Q',
    label: 'Boat & Stream',
    batch: 3,
  },
  {
    packId: 'gagan-algebra-batch3',
    topicId: 'qa-algebra',
    promptPrefix: 'Alg Q',
    label: 'Algebra',
    batch: 3,
  },
  {
    packId: 'gagan-trigonometry-batch3',
    topicId: 'qa-trigonometry',
    promptPrefix: 'Trig Q',
    label: 'Trigonometry',
    batch: 3,
  },
  {
    packId: 'gagan-height-distance-batch3',
    topicId: 'qa-height-distance',
    promptPrefix: 'H&D Q',
    label: 'Height & Distance',
    batch: 3,
  },
  {
    packId: 'gagan-geometry-batch3',
    topicId: 'qa-geometry',
    promptPrefix: 'Geom Q',
    label: 'Geometry',
    batch: 3,
  },
  {
    packId: 'gagan-coordinate-geometry-batch3',
    topicId: 'qa-coordinate-geometry',
    promptPrefix: 'Coord Q',
    label: 'Co-ordinate Geometry',
    batch: 3,
  },
  {
    packId: 'gagan-polygon-batch3',
    topicId: 'qa-polygon',
    promptPrefix: 'Poly Q',
    label: 'Polygon',
    batch: 3,
  },
  {
    packId: 'gagan-mensuration-batch3',
    topicId: 'qa-mensuration',
    promptPrefix: 'Mens Q',
    label: 'Mensuration',
    batch: 3,
  },
  {
    packId: 'gagan-di-batch3',
    topicId: 'qa-di',
    promptPrefix: 'DI Q',
    label: 'Data Interpretation',
    batch: 3,
  },
  {
    packId: 'gagan-probability-batch3',
    topicId: 'qa-probability',
    promptPrefix: 'Prob Q',
    label: 'Probability',
    batch: 3,
  },
  // Batch 4 — Practice King remainder + Concept King Mains
  {
    packId: 'gagan-statistics-batch4',
    topicId: 'qa-statistics',
    promptPrefix: 'Stat Q',
    label: 'Statistics',
    batch: 4,
  },
  {
    packId: 'gagan-chsl-mains-2022-batch4',
    topicId: 'qa-ssc-mixed',
    promptPrefix: 'CHSL Q',
    label: 'CHSL Mains 2022',
    batch: 4,
  },
  {
    packId: 'gagan-number-system-mains-batch4',
    topicId: 'qa-number-system',
    promptPrefix: 'NS Mains Q',
    label: 'Number System (Mains)',
    batch: 4,
  },
  {
    packId: 'gagan-simplification-mains-batch4',
    topicId: 'qa-simplification',
    promptPrefix: 'Simp Mains Q',
    label: 'Simplification (Mains)',
    batch: 4,
  },
  {
    packId: 'gagan-lcm-hcf-mains-batch4',
    topicId: 'qa-lcm-hcf',
    promptPrefix: 'LCM Mains Q',
    label: 'LCM & HCF (Mains)',
    batch: 4,
  },
  {
    packId: 'gagan-percentage-mains-batch4',
    topicId: 'qa-percentage',
    promptPrefix: 'Pct Mains Q',
    label: 'Percentage (Mains)',
    batch: 4,
  },
  {
    packId: 'gagan-profit-loss-mains-batch4',
    topicId: 'qa-profit-loss',
    promptPrefix: 'P&L Mains Q',
    label: 'Profit & Loss (Mains)',
    batch: 4,
  },
]

export const GAGAN_CATALOG_TOPIC_IDS = GAGAN_CATALOG_TOPICS.map((t) => t.topicId)

/** Prefer the earliest batch label when multiple packs share a topicId. */
export const GAGAN_TOPIC_META = new Map<
  string,
  { batch: 1 | 2 | 3 | 4; label: string }
>()
for (const t of GAGAN_CATALOG_TOPICS) {
  if (!GAGAN_TOPIC_META.has(t.topicId)) {
    GAGAN_TOPIC_META.set(t.topicId, { batch: t.batch, label: t.label })
  }
}

/** Firestore path constants shared by seed script + client. */
export const GAGAN_CATALOG_ROOT = 'catalog'
export const GAGAN_CATALOG_DOC = 'gaganQbank'
export const GAGAN_CATALOG_QUESTIONS = 'questions'
