/**
 * Gagan Practice King — Batch 3 (Ch.16–25).
 * Batch 4 continues with Statistics + CHSL Mains + Concept King ClassNotes.
 */

import {
  GAGAN_ALGEBRA_PACK,
  GAGAN_ALGEBRA_PACK_ID,
  GAGAN_ALGEBRA_TOPIC_ID,
} from './gaganAlgebraPack'
import {
  GAGAN_BOAT_STREAM_PACK,
  GAGAN_BOAT_STREAM_PACK_ID,
  GAGAN_BOAT_STREAM_TOPIC_ID,
} from './gaganBoatStreamPack'
import {
  GAGAN_COORDINATE_GEOMETRY_PACK,
  GAGAN_COORDINATE_GEOMETRY_PACK_ID,
  GAGAN_COORDINATE_GEOMETRY_TOPIC_ID,
} from './gaganCoordinateGeometryPack'
import {
  GAGAN_DATA_INTERPRETATION_PACK,
  GAGAN_DATA_INTERPRETATION_PACK_ID,
  GAGAN_DATA_INTERPRETATION_TOPIC_ID,
} from './gaganDataInterpretationPack'
import {
  GAGAN_GEOMETRY_PACK,
  GAGAN_GEOMETRY_PACK_ID,
  GAGAN_GEOMETRY_TOPIC_ID,
} from './gaganGeometryPack'
import {
  GAGAN_HEIGHT_DISTANCE_PACK,
  GAGAN_HEIGHT_DISTANCE_PACK_ID,
  GAGAN_HEIGHT_DISTANCE_TOPIC_ID,
} from './gaganHeightDistancePack'
import {
  GAGAN_MENSURATION_PACK,
  GAGAN_MENSURATION_PACK_ID,
  GAGAN_MENSURATION_TOPIC_ID,
} from './gaganMensurationPack'
import {
  GAGAN_POLYGON_PACK,
  GAGAN_POLYGON_PACK_ID,
  GAGAN_POLYGON_TOPIC_ID,
} from './gaganPolygonPack'
import {
  GAGAN_PROBABILITY_PACK,
  GAGAN_PROBABILITY_PACK_ID,
  GAGAN_PROBABILITY_TOPIC_ID,
} from './gaganProbabilityPack'
import {
  GAGAN_TRIGONOMETRY_PACK,
  GAGAN_TRIGONOMETRY_PACK_ID,
  GAGAN_TRIGONOMETRY_TOPIC_ID,
} from './gaganTrigonometryPack'
import type { GaganSeedPack } from './gaganBatch1'
import { GAGAN_BATCH3_CHAPTERS } from './gaganPackShared'

export const GAGAN_BATCH3_META = {
  book: 'CGL & CHSL Practice King (Gagan Pratap / Champion)',
  batch: 3,
  chapters: GAGAN_BATCH3_CHAPTERS,
}

export const GAGAN_BATCH3_PACKS: GaganSeedPack[] = [
  {
    packId: GAGAN_BOAT_STREAM_PACK_ID,
    topicId: GAGAN_BOAT_STREAM_TOPIC_ID,
    promptPrefix: 'Boat Q',
    label: 'Boat & Stream',
    items: GAGAN_BOAT_STREAM_PACK,
  },
  {
    packId: GAGAN_ALGEBRA_PACK_ID,
    topicId: GAGAN_ALGEBRA_TOPIC_ID,
    promptPrefix: 'Alg Q',
    label: 'Algebra',
    items: GAGAN_ALGEBRA_PACK,
  },
  {
    packId: GAGAN_TRIGONOMETRY_PACK_ID,
    topicId: GAGAN_TRIGONOMETRY_TOPIC_ID,
    promptPrefix: 'Trig Q',
    label: 'Trigonometry',
    items: GAGAN_TRIGONOMETRY_PACK,
  },
  {
    packId: GAGAN_HEIGHT_DISTANCE_PACK_ID,
    topicId: GAGAN_HEIGHT_DISTANCE_TOPIC_ID,
    promptPrefix: 'H&D Q',
    label: 'Height & Distance',
    items: GAGAN_HEIGHT_DISTANCE_PACK,
  },
  {
    packId: GAGAN_GEOMETRY_PACK_ID,
    topicId: GAGAN_GEOMETRY_TOPIC_ID,
    promptPrefix: 'Geom Q',
    label: 'Geometry',
    items: GAGAN_GEOMETRY_PACK,
  },
  {
    packId: GAGAN_COORDINATE_GEOMETRY_PACK_ID,
    topicId: GAGAN_COORDINATE_GEOMETRY_TOPIC_ID,
    promptPrefix: 'Coord Q',
    label: 'Co-ordinate Geometry',
    items: GAGAN_COORDINATE_GEOMETRY_PACK,
  },
  {
    packId: GAGAN_POLYGON_PACK_ID,
    topicId: GAGAN_POLYGON_TOPIC_ID,
    promptPrefix: 'Poly Q',
    label: 'Polygon',
    items: GAGAN_POLYGON_PACK,
  },
  {
    packId: GAGAN_MENSURATION_PACK_ID,
    topicId: GAGAN_MENSURATION_TOPIC_ID,
    promptPrefix: 'Mens Q',
    label: 'Mensuration',
    items: GAGAN_MENSURATION_PACK,
  },
  {
    packId: GAGAN_DATA_INTERPRETATION_PACK_ID,
    topicId: GAGAN_DATA_INTERPRETATION_TOPIC_ID,
    promptPrefix: 'DI Q',
    label: 'Data Interpretation',
    items: GAGAN_DATA_INTERPRETATION_PACK,
  },
  {
    packId: GAGAN_PROBABILITY_PACK_ID,
    topicId: GAGAN_PROBABILITY_TOPIC_ID,
    promptPrefix: 'Prob Q',
    label: 'Probability',
    items: GAGAN_PROBABILITY_PACK,
  },
]

export const GAGAN_BATCH3_TOPIC_IDS = GAGAN_BATCH3_PACKS.map((p) => p.topicId)
