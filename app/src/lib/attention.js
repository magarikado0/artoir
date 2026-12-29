import { supabase } from './supabase'

export const ATTENTION_GRID_WIDTH = 32
export const ATTENTION_GRID_HEIGHT = 32
const GRID_LEN = ATTENTION_GRID_WIDTH * ATTENTION_GRID_HEIGHT
const LOCAL_PREFIX = 'artoir:attentionGrid:'

function clamp01(value) {
  return Math.max(0, Math.min(0.9999, Number(value) || 0))
}

function readLocalRawGrid(artworkId) {
  if (!artworkId || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${artworkId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed?.cells) || parsed.cells.length !== GRID_LEN) return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalRawGrid(artworkId, points) {
  if (!artworkId || !points?.length || typeof window === 'undefined') return
  try {
    const prev = readLocalRawGrid(artworkId)
    const cells = prev ? prev.cells.slice() : new Array(GRID_LEN).fill(0)
    for (const p of points) {
      const gx = Math.floor(clamp01(p.nx) * ATTENTION_GRID_WIDTH)
      const gy = Math.floor(clamp01(p.ny) * ATTENTION_GRID_HEIGHT)
      const idx = gy * ATTENTION_GRID_WIDTH + gx
      if (idx >= 0 && idx < GRID_LEN) {
        cells[idx] += Math.max(0.1, Math.min(5, Number(p.weight) || 1))
      }
    }
    const next = {
      gridWidth: ATTENTION_GRID_WIDTH,
      gridHeight: ATTENTION_GRID_HEIGHT,
      cells,
      totalSessions: (prev?.totalSessions || 0) + 1,
    }
    window.localStorage.setItem(`${LOCAL_PREFIX}${artworkId}`, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

function normalizeGridRecord(artworkId, record) {
  if (!record || !Array.isArray(record.cells) || record.cells.length === 0) {
    return {
      artworkId: String(artworkId),
      gridWidth: ATTENTION_GRID_WIDTH,
      gridHeight: ATTENTION_GRID_HEIGHT,
      cells: new Array(GRID_LEN).fill(0),
      totalSessions: 0,
    }
  }
  const nums = record.cells.map((v) => Math.max(0, Number(v) || 0))
  const maxVal = Math.max(...nums, 0)
  const normalized = maxVal > 0 ? nums.map((v) => v / maxVal) : nums
  return {
    artworkId: String(artworkId),
    gridWidth: Number(record.grid_width || record.gridWidth || ATTENTION_GRID_WIDTH),
    gridHeight: Number(record.grid_height || record.gridHeight || ATTENTION_GRID_HEIGHT),
    cells: normalized,
    totalSessions: Number(record.total_sessions || record.totalSessions || 0),
  }
}

/**
 * ズーム滞在座標のバッチを匿名送信する（個人識別子は送信しない）。
 */
export async function recordArtworkAttentionBatch(artworkId, points) {
  if (!artworkId || !Array.isArray(points) || points.length === 0) return
  const cleanPoints = points.slice(0, 64).map((p) => ({
    nx: Math.round(clamp01(p.nx) * 1000) / 1000,
    ny: Math.round(clamp01(p.ny) * 1000) / 1000,
    weight: Math.round(Math.max(0.1, Math.min(5, Number(p.weight) || 1)) * 100) / 100,
  }))

  writeLocalRawGrid(artworkId, cleanPoints)

  if (!supabase) return
  try {
    await supabase.rpc('record_artwork_attention', {
      p_artwork_id: artworkId,
      p_points: cleanPoints,
    })
  } catch {
    /* RPC 未適用時はローカル集計のみ */
  }
}

/**
 * 作品の視線の余韻グリッドを取得する。
 */
export async function fetchArtworkAttentionGrid(artworkId) {
  if (!artworkId) return null

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('artwork_attention_grids')
        .select('artwork_id, grid_width, grid_height, cells, total_sessions')
        .eq('artwork_id', artworkId)
        .maybeSingle()
      if (!error && data && Array.isArray(data.cells) && data.cells.length > 0) {
        return normalizeGridRecord(artworkId, data)
      }
    } catch {
      /* fallback to local */
    }
  }

  const local = readLocalRawGrid(artworkId)
  return normalizeGridRecord(artworkId, local)
}
