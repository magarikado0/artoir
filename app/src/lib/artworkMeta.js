/**
 * 作品の実寸・メタデータ・制作過程レイヤー・3D空間レイアウト用ヘルパー。
 * DBカラム未適用時でも壊れないよう、ローカルフォールバックとフィールド抽出を提供する。
 */

export const SPACE_THEMES = {
  washi: {
    id: 'washi',
    label: '和紙',
    description: '生成り漆喰壁＋淡い檜床',
    wallColor: '#F3EFE6',
    wallEmissive: '#E6DFD2',
    floorBase: '#D5BFA0',
    floorGrain: 'rgba(116, 86, 56, 0.08)',
    baseboardColor: '#C5B8A5',
    bgColor: '#EFEAE0',
    ambientIntensity: 0.88,
    spotColor: '#FFF5E4',
    spotIntensity: 0.55,
    frameBorder: '#A99F90',
  },
  white_cube: {
    id: 'white_cube',
    label: '白壁',
    description: '純白壁＋ライトグレー床',
    wallColor: '#FAF9F6',
    wallEmissive: '#F2F1EE',
    floorBase: '#DCDBD8',
    floorGrain: 'rgba(80, 78, 74, 0.04)',
    baseboardColor: '#CECDC9',
    bgColor: '#F4F4F2',
    ambientIntensity: 0.96,
    spotColor: '#FFFFFF',
    spotIntensity: 0.45,
    frameBorder: '#C7C3BC',
  },
  dark_gallery: {
    id: 'dark_gallery',
    label: 'ダーク',
    description: 'チャコール壁＋スポット強調',
    wallColor: '#23211E',
    wallEmissive: '#181614',
    floorBase: '#191816',
    floorGrain: 'rgba(255, 255, 255, 0.03)',
    baseboardColor: '#121110',
    bgColor: '#141311',
    ambientIntensity: 0.42,
    spotColor: '#FFF4E0',
    spotIntensity: 1.15,
    frameBorder: '#4A453E',
  },
}

export const SPACE_THEME_LIST = Object.values(SPACE_THEMES)

export const WALL_BACKDROPS = {
  washi: { id: 'washi', label: '和紙', bg: '#F5F2EB', surface: '#FAF8F4', ink: '#1C1917', dark: false },
  white: { id: 'white', label: '白壁', bg: '#FFFFFF', surface: '#F8F8F7', ink: '#1C1917', dark: false },
  dark: { id: 'dark', label: 'ダーク', bg: '#161513', surface: '#22201D', ink: '#F5F2EB', dark: true },
}

export const WALL_BACKDROP_LIST = Object.values(WALL_BACKDROPS)

export const DEFAULT_EYE_HEIGHT_CM = 150
export const DEFAULT_FALLBACK_HEIGHT_CM = 60

export const DEFAULT_GALLERY_WALLS = [
  { id: 'wall-north', name: '北壁面', widthCm: 700, heightCm: 300, order: 0 },
  { id: 'wall-east', name: '東壁面', widthCm: 700, heightCm: 300, order: 1 },
  { id: 'wall-south', name: '南壁面', widthCm: 700, heightCm: 300, order: 2 },
  { id: 'wall-west', name: '西壁面', widthCm: 700, heightCm: 300, order: 3 },
]

export function normalizeSpaceTheme(theme) {
  return SPACE_THEMES[theme] ? theme : 'washi'
}

export function normalizeWallBackdrop(backdrop) {
  return WALL_BACKDROPS[backdrop] ? backdrop : 'washi'
}

function toPositiveNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 作品の実寸 (cm) を返す。未登録時はアスペクト比から仮サイズを算出して isEstimated: true を返す。
 */
export function getArtworkDimensionsCm(artwork, naturalAspect = null) {
  const widthCm = toPositiveNumber(artwork?.width_cm ?? artwork?.dimensions?.widthCm)
  const heightCm = toPositiveNumber(artwork?.height_cm ?? artwork?.dimensions?.heightCm)
  const depthCm = toPositiveNumber(artwork?.depth_cm ?? artwork?.dimensions?.depthCm) ?? 2.4

  if (widthCm && heightCm) {
    return { widthCm, heightCm, depthCm, isEstimated: false }
  }

  const imgW = toPositiveNumber(artwork?.image_width)
  const imgH = toPositiveNumber(artwork?.image_height)
  const aspect = (naturalAspect && naturalAspect > 0)
    ? naturalAspect
    : (imgW && imgH ? imgW / imgH : 0.8)

  if (widthCm && !heightCm) {
    return { widthCm, heightCm: Math.round((widthCm / aspect) * 10) / 10, depthCm, isEstimated: false }
  }
  if (heightCm && !widthCm) {
    return { widthCm: Math.round((heightCm * aspect) * 10) / 10, heightCm, depthCm, isEstimated: false }
  }

  const fallbackH = DEFAULT_FALLBACK_HEIGHT_CM
  const fallbackW = Math.max(18, Math.min(140, Math.round(fallbackH * aspect)))
  return { widthCm: fallbackW, heightCm: fallbackH, depthCm, isEstimated: true }
}

export function formatDimensionsCm(artwork) {
  const w = toPositiveNumber(artwork?.width_cm ?? artwork?.dimensions?.widthCm)
  const h = toPositiveNumber(artwork?.height_cm ?? artwork?.dimensions?.heightCm)
  const d = toPositiveNumber(artwork?.depth_cm ?? artwork?.dimensions?.depthCm)
  if (!w && !h) return ''
  const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10))
  if (h && w && d) return `${fmt(h)} × ${fmt(w)} × ${fmt(d)} cm`
  if (h && w) return `${fmt(h)} × ${fmt(w)} cm`
  if (h) return `H ${fmt(h)} cm`
  return `W ${fmt(w)} cm`
}

export function normalizeProcessLayers(artwork) {
  const raw = artwork?.process_layers ?? artwork?.processLayers
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item && typeof item.imageUrl === 'string' && item.imageUrl.trim())
    .map((item, idx) => ({
      id: String(item.id || `layer-${idx}`),
      label: String(item.label || `ステップ ${idx + 1}`),
      imageUrl: item.imageUrl.trim(),
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
      alignment: {
        offsetX: Number.isFinite(Number(item.alignment?.offsetX)) ? Number(item.alignment.offsetX) : 0,
        offsetY: Number.isFinite(Number(item.alignment?.offsetY)) ? Number(item.alignment.offsetY) : 0,
        scale: Number.isFinite(Number(item.alignment?.scale)) && Number(item.alignment.scale) > 0
          ? Number(item.alignment.scale)
          : 1,
      },
    }))
    .sort((a, b) => a.order - b.order)
}

export function canCurateArtwork(artwork) {
  if (artwork?.allow_curation === false || artwork?.allowCuration === false) return false
  return true
}

export function isExtendedColumnError(error) {
  if (!error) return false
  const code = error.code || ''
  const message = String(error.message || '')
  return (code === 'PGRST204' || code === '42703')
    && /(width_cm|height_cm|depth_cm|year|medium|transcription|default_backdrop|process_layers|allow_curation|show_public_attention|space_theme|gallery_walls|artwork_placements)/.test(message)
}

const EXTENDED_ARTWORK_KEYS = [
  'width_cm',
  'height_cm',
  'depth_cm',
  'year',
  'medium',
  'transcription',
  'default_backdrop',
  'process_layers',
  'allow_curation',
  'show_public_attention',
]

export function omitExtendedArtworkFields(payload) {
  const next = { ...payload }
  for (const key of EXTENDED_ARTWORK_KEYS) delete next[key]
  return next
}

const LAYOUT_STORAGE_PREFIX = 'artoir:exhibitionLayout:'

export function readLocalExhibitionLayout(exhibitionId) {
  if (!exhibitionId || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`${LAYOUT_STORAGE_PREFIX}${exhibitionId}`)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function writeLocalExhibitionLayout(exhibitionId, layoutData) {
  if (!exhibitionId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${LAYOUT_STORAGE_PREFIX}${exhibitionId}`, JSON.stringify(layoutData))
  } catch {
    /* ignore storage quota / privacy errors */
  }
}

export function getExhibitionLayoutConfig(exhibition) {
  const local = exhibition?.id ? readLocalExhibitionLayout(exhibition.id) : null
  const dbWalls = Array.isArray(exhibition?.gallery_walls) && exhibition.gallery_walls.length > 0
    ? exhibition.gallery_walls
    : null
  const dbPlacements = Array.isArray(exhibition?.artwork_placements) && exhibition.artwork_placements.length > 0
    ? exhibition.artwork_placements
    : null
  const dbTheme = exhibition?.space_theme && SPACE_THEMES[exhibition.space_theme]
    ? exhibition.space_theme
    : null

  return {
    spaceTheme: normalizeSpaceTheme(dbTheme || local?.spaceTheme || 'washi'),
    walls: dbWalls || local?.walls || DEFAULT_GALLERY_WALLS,
    placements: dbPlacements || local?.placements || [],
    hasCustomLayout: Boolean((dbPlacements && dbPlacements.length > 0) || (local?.placements && local.placements.length > 0)),
  }
}

export async function saveExhibitionLayoutConfig(supabase, exhibitionId, { spaceTheme, walls, placements }) {
  const normalized = {
    spaceTheme: normalizeSpaceTheme(spaceTheme),
    walls: Array.isArray(walls) && walls.length > 0 ? walls : DEFAULT_GALLERY_WALLS,
    placements: Array.isArray(placements) ? placements : [],
  }
  writeLocalExhibitionLayout(exhibitionId, normalized)

  if (!supabase || !exhibitionId) {
    return { persisted: 'local', warning: '' }
  }

  const { error } = await supabase
    .from('exhibitions')
    .update({
      space_theme: normalized.spaceTheme,
      gallery_walls: normalized.walls,
      artwork_placements: normalized.placements,
    })
    .eq('id', exhibitionId)

  if (error) {
    if (isExtendedColumnError(error)) {
      return {
        persisted: 'local',
        warning: 'DBのレイアウト用カラムが未適用のため、このブラウザに保存しました（docs/sql/add-ui-refresh-and-features.sql を適用すると全ユーザーへ公開されます）。',
      }
    }
    throw error
  }
  return { persisted: 'supabase', warning: '' }
}
