import { getOrientation, SIZE_PRESETS } from '../../lib/photoWall'
import { getArtworkDimensionsCm } from '../../lib/artworkMeta'

export const ROOM = {
  width: 12,
  depth: 12,
  height: 4.2,
  halfWidth: 6,
  halfDepth: 6,
  eyeHeight: 1.5,
  baseboardHeight: 0.08, // 巾木 8cm
}

export const WALL_ORDER = ['front', 'right', 'back', 'left']

const WALL_OFFSET = 0.02
const VIEW_DISTANCE = 2.4
const DEFAULT_ASPECT = 0.8
const FRAME_EXTRA = 0.06
const BASE_GAP = 0.45
const MIN_GAP = 0.22
const SPAN_REFERENCE_SIZE = 800

export const DEFAULT_FOV = 55
const DEFAULT_VIEWPORT_ASPECT = 1.6
const VIEW_MARGIN = 0.35
const MIN_VIEW_DISTANCE = 1.2
const MAX_VIEW_DISTANCE = 8.0
const VIEW_DISTANCE_SCALE = 1.28
const VIEW_ASPECT_MIN = 0.9
const VIEW_ASPECT_MAX = 2.4
const FLOOR_MARGIN = 0.22
const CEIL_MARGIN = 0.25
const HANG_CENTER_Y = 1.5 // 鑑賞者の目線高さ 150cm
const MAX_UPSCALE = 1.15

function createWallDefs(room) {
  return {
    front: {
      normal: [0, 0, 1],
      rotationY: 0,
      yaw: 0,
      span: room.width - 1.2,
      toPosition: (u, y = room.eyeHeight) => [u, y, -room.halfDepth + WALL_OFFSET],
      toViewPosition: (u, y = room.eyeHeight, distance = VIEW_DISTANCE) => [u, y, -room.halfDepth + distance],
    },
    right: {
      normal: [-1, 0, 0],
      rotationY: -Math.PI / 2,
      yaw: -Math.PI / 2,
      span: room.depth - 1.2,
      toPosition: (u, y = room.eyeHeight) => [room.halfWidth - WALL_OFFSET, y, u],
      toViewPosition: (u, y = room.eyeHeight, distance = VIEW_DISTANCE) => [room.halfWidth - distance, y, u],
    },
    back: {
      normal: [0, 0, -1],
      rotationY: Math.PI,
      yaw: Math.PI,
      span: room.width - 1.2,
      toPosition: (u, y = room.eyeHeight) => [-u, y, room.halfDepth - WALL_OFFSET],
      toViewPosition: (u, y = room.eyeHeight, distance = VIEW_DISTANCE) => [-u, y, room.halfDepth - distance],
    },
    left: {
      normal: [1, 0, 0],
      rotationY: Math.PI / 2,
      yaw: Math.PI / 2,
      span: room.depth - 1.2,
      toPosition: (u, y = room.eyeHeight) => [-room.halfWidth + WALL_OFFSET, y, -u],
      toViewPosition: (u, y = room.eyeHeight, distance = VIEW_DISTANCE) => [-room.halfWidth + distance, y, -u],
    },
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function imageSizeFor(artwork, imageSizeMap = {}) {
  const measured = imageSizeMap[artwork.id]
  if (measured?.width > 0 && measured?.height > 0) return measured
  if (artwork?.image_width > 0 && artwork?.image_height > 0) {
    return { width: artwork.image_width, height: artwork.image_height }
  }
  return { width: SPAN_REFERENCE_SIZE * DEFAULT_ASPECT, height: SPAN_REFERENCE_SIZE }
}

function spanForImageSize(imageSize) {
  const orientation = getOrientation({ id: '', width: imageSize.width, height: imageSize.height })
  const [, large] = SIZE_PRESETS[orientation]
  return { ...large }
}

function frameSizeForArtwork(artwork, aspect, span, hasAnyRegisteredDimensions) {
  const dim = getArtworkDimensionsCm(artwork, aspect)
  const depthM = clamp((dim.depthCm || 2.4) * 0.01, 0.015, 0.05)

  // 実寸（width_cm / height_cm）が登録されているか、展示内に実寸登録作品が混在する場合は
  // 1cm = 0.01m の実寸スケールを厳密に採用する（2m大作とハガキ大の対比を正確に再現）。
  if (!dim.isEstimated || hasAnyRegisteredDimensions) {
    const imageWidth = clamp(dim.widthCm * 0.01, 0.08, 4.5)
    const imageHeight = clamp(dim.heightCm * 0.01, 0.08, 3.6)
    const border = Math.min(FRAME_EXTRA, Math.min(imageWidth, imageHeight) * 0.14)
    return {
      imageWidth,
      imageHeight,
      outerWidth: imageWidth + border,
      outerHeight: imageHeight + border,
      depth: depthM,
      spanX: span.spanX,
      spanY: span.spanY,
      isRealScale: !dim.isEstimated,
    }
  }

  // 全作品が寸法未登録のときは従来の見やすいギャラリー比率
  const isLarge = span.spanX === 3 || span.spanY === 3 || (span.spanX === 2 && span.spanY === 2)
  const isWide = span.spanX > span.spanY
  const isTall = span.spanY > span.spanX
  const maxW = isWide ? (isLarge ? 2.4 : 1.7) : (isLarge ? 1.8 : 1.35)
  const maxH = isTall ? (isLarge ? 2.1 : 1.6) : (isLarge ? 1.8 : 1.35)
  let imageWidth = maxW
  let imageHeight = imageWidth / aspect
  if (imageHeight > maxH) {
    imageHeight = maxH
    imageWidth = imageHeight * aspect
  }
  return {
    imageWidth: Math.max(0.2, imageWidth),
    imageHeight: Math.max(0.2, imageHeight),
    outerWidth: imageWidth + FRAME_EXTRA,
    outerHeight: imageHeight + FRAME_EXTRA,
    depth: depthM,
    spanX: span.spanX,
    spanY: span.spanY,
    isRealScale: false,
  }
}

function wallCountForItems(count) {
  if (count <= 2) return 1
  if (count <= 4) return 2
  if (count <= 8) return 3
  return WALL_ORDER.length
}

function distributeToWalls(items) {
  const wallCount = wallCountForItems(items.length)
  const targetWalls = WALL_ORDER.slice(0, wallCount)
  const base = Math.floor(items.length / wallCount)
  const remainder = items.length % wallCount
  let cursor = 0
  return targetWalls.map((wall, wallIndex) => {
    const count = base + (wallIndex < remainder ? 1 : 0)
    const slice = items.slice(cursor, cursor + count)
    cursor += count
    return { wall, items: slice }
  })
}

function fitWallItems(rawItems, wallSpan, roomHeight, preserveRealScale) {
  if (!rawItems.length) return { gap: BASE_GAP, scale: 1, items: [] }

  const totalWidth = rawItems.reduce((sum, item) => sum + item.outerWidth, 0)
  const baseGaps = BASE_GAP * Math.max(0, rawItems.length - 1)
  const minGaps = MIN_GAP * Math.max(0, rawItems.length - 1)
  const naturalWidth = totalWidth + baseGaps
  const gap = naturalWidth <= wallSpan ? BASE_GAP : MIN_GAP
  const availableForFrames = Math.max(0.1, wallSpan - (naturalWidth <= wallSpan ? baseGaps : minGaps))
  const tallest = Math.max(...rawItems.map((item) => item.outerHeight))
  const ceilingScale = (roomHeight - FLOOR_MARGIN - CEIL_MARGIN) / Math.max(0.1, tallest)
  const upperScale = preserveRealScale ? 1 : MAX_UPSCALE
  const scale = Math.min(availableForFrames / Math.max(0.1, totalWidth), upperScale, ceilingScale)
  const fittedWidth = totalWidth * scale + gap * Math.max(0, rawItems.length - 1)
  let cursor = -fittedWidth / 2

  const items = rawItems.map((item) => {
    const outerWidth = item.outerWidth * scale
    const outerHeight = item.outerHeight * scale
    const imageWidth = item.imageWidth * scale
    const imageHeight = item.imageHeight * scale
    const u = cursor + outerWidth / 2
    cursor += outerWidth + gap
    return {
      ...item,
      u,
      outerWidth,
      outerHeight,
      imageWidth,
      imageHeight,
      scale,
    }
  })

  return { gap, scale, items }
}

function viewDistanceForFrame(item, fov, aspect, maxRoomDist) {
  const halfTan = Math.tan((fov * Math.PI) / 180 / 2)
  const effAspect = clamp(aspect, VIEW_ASPECT_MIN, VIEW_ASPECT_MAX)
  const distV = (item.outerHeight / 2 + VIEW_MARGIN) / halfTan
  const distH = (item.outerWidth / 2 + VIEW_MARGIN) / (halfTan * effAspect)
  const distance = Math.max(distV, distH) * VIEW_DISTANCE_SCALE
  return clamp(distance, MIN_VIEW_DISTANCE, Math.min(MAX_VIEW_DISTANCE, maxRoomDist))
}

function buildViewpoints(wall, wallItems, wallDefs, room, fov, aspect) {
  const wallDef = wallDefs[wall]
  const maxRoomDist = (wall === 'front' || wall === 'back' ? room.depth : room.width) - 1.2
  return wallItems.map((item, index) => {
    const u = item.u
    const distance = viewDistanceForFrame(item, fov, aspect, Math.max(MIN_VIEW_DISTANCE, maxRoomDist))
    const viewY = room.eyeHeight
    const pitch = clamp(Math.atan2(item.centerY - viewY, distance), -0.35, 0.35)
    return {
      id: `${wall}-${index}`,
      wall,
      artworkIds: [String(item.id)],
      position: wallDef.toViewPosition(u, viewY, distance),
      yaw: wallDef.yaw,
      pitch,
      targetU: u,
    }
  })
}

const REEL_DEFAULTS = {
  distance: 2.7,
  wallReach: 3.0,
  centerHeight: 1.55,
  wallHeight: 1.55,
  lookUp: 0.08,
  centerPitch: 0.02,
  lookAhead: 0.5,
}

export function createReelPath(layout, options = {}) {
  const cfg = { ...REEL_DEFAULTS, ...options }
  const { distance, wallReach, centerHeight, wallHeight, lookUp, centerPitch, lookAhead } = cfg
  const HALF_TURN = Math.PI / 2
  const room = layout?.room || ROOM
  const wallDefs = createWallDefs(room)
  const wallsWithFrames = WALL_ORDER.filter((w) => layout?.walls?.[w]?.frames?.length)
  const center = [0, centerHeight, 0]
  const waypoints = []
  const safeReachX = Math.min(wallReach, room.halfWidth - 1.5)
  const safeReachZ = Math.min(wallReach, room.halfDepth - 1.5)

  for (let k = 0; k <= 4; k += 1) {
    waypoints.push({ position: center, yaw: -k * HALF_TURN, pitch: centerPitch })
  }

  wallsWithFrames.forEach((wall) => {
    const wallDef = wallDefs[wall]
    const reach = wall === 'front' || wall === 'back' ? safeReachX : safeReachZ
    const wallBaseYaw = -2 * Math.PI - WALL_ORDER.indexOf(wall) * HALF_TURN
    const yaw = wallBaseYaw - lookAhead
    ;[-reach, 0, reach].forEach((u) => {
      waypoints.push({ position: wallDef.toViewPosition(u, wallHeight, distance), yaw, pitch: lookUp })
    })
  })

  const lastYaw = waypoints[waypoints.length - 1].yaw
  const finalYaw = Math.floor(lastYaw / (2 * Math.PI)) * (2 * Math.PI)
  waypoints.push({ position: center, yaw: finalYaw, pitch: centerPitch })

  return { loop: true, waypoints }
}

/**
 * Studio の搬入レイアウト（customWalls / customPlacements）が設定されている場合、
 * その壁面寸法（cm）と作品配置座標（centerXCm, centerYCm）をそのまま 3D 空間（1cm = 0.01m）へ反映する。
 */
function createCustomLayout(items, imageSizeMap, customWalls, customPlacements, fov, aspect) {
  const sortedWalls = customWalls.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const northW = (sortedWalls[0]?.widthCm || 700) * 0.01
  const eastW = (sortedWalls[1]?.widthCm || sortedWalls[0]?.widthCm || 700) * 0.01
  const southW = (sortedWalls[2]?.widthCm || sortedWalls[0]?.widthCm || 700) * 0.01
  const westW = (sortedWalls[3]?.widthCm || sortedWalls[1]?.widthCm || 700) * 0.01
  const maxHeightM = Math.max(2.6, ...sortedWalls.map((w) => (w.heightCm || 300) * 0.01))

  const roomWidth = clamp(Math.max(northW, southW), 4.5, 18)
  const roomDepth = clamp(Math.max(eastW, westW), 4.5, 18)
  const room = {
    width: roomWidth,
    depth: roomDepth,
    height: clamp(maxHeightM, 2.6, 5.5),
    halfWidth: roomWidth / 2,
    halfDepth: roomDepth / 2,
    eyeHeight: ROOM.eyeHeight,
    baseboardHeight: ROOM.baseboardHeight,
  }

  const wallDefs = createWallDefs(room)
  const wallSlotById = new Map()
  sortedWalls.forEach((w, idx) => {
    const slot = WALL_ORDER[idx % WALL_ORDER.length]
    wallSlotById.set(String(w.id), { slot, wall: w })
  })

  const artworkById = new Map(items.map((a) => [String(a.id), a]))
  const framesBySlot = { front: [], right: [], back: [], left: [] }

  for (const placement of customPlacements) {
    const artwork = artworkById.get(String(placement.artworkId))
    const wallEntry = wallSlotById.get(String(placement.wallId))
    if (!artwork || !wallEntry) continue

    const imageSize = imageSizeFor(artwork, imageSizeMap)
    const ar = imageSize.width / imageSize.height
    const dim = getArtworkDimensionsCm(artwork, ar)
    const imageWidth = clamp(dim.widthCm * 0.01, 0.08, 4.5)
    const imageHeight = clamp(dim.heightCm * 0.01, 0.08, room.height - 0.3)
    const border = Math.min(FRAME_EXTRA, Math.min(imageWidth, imageHeight) * 0.14)
    const outerWidth = imageWidth + border
    const outerHeight = imageHeight + border
    const depth = clamp((dim.depthCm || 2.4) * 0.01, 0.015, 0.05)

    const wallWidthCm = wallEntry.wall.widthCm || 700
    const u = ((Number(placement.centerXCm) || wallWidthCm / 2) - wallWidthCm / 2) * 0.01
    const rawCenterY = (Number(placement.centerYCm) || 150) * 0.01
    const minCenterY = outerHeight / 2 + 0.12
    const maxCenterY = room.height - 0.15 - outerHeight / 2
    const centerY = clamp(rawCenterY, minCenterY, Math.max(minCenterY, maxCenterY))
    const wallDef = wallDefs[wallEntry.slot]

    framesBySlot[wallEntry.slot].push({
      id: String(artwork.id),
      artwork,
      wall: wallEntry.slot,
      aspect: ar,
      imageWidth,
      imageHeight,
      outerWidth,
      outerHeight,
      depth,
      u,
      centerY,
      position: wallDef.toPosition(u, centerY),
      rotation: [0, wallDef.rotationY, 0],
      normal: wallDef.normal,
      isRealScale: !dim.isEstimated,
    })
  }

  const walls = {}
  const frames = []
  const viewpoints = []

  WALL_ORDER.forEach((slot) => {
    const slotFrames = framesBySlot[slot].sort((a, b) => a.u - b.u)
    if (!slotFrames.length) return
    walls[slot] = { wall: slot, frames: slotFrames }
    frames.push(...slotFrames)
    viewpoints.push(...buildViewpoints(slot, slotFrames, wallDefs, room, fov, aspect))
  })

  if (!frames.length) return null

  return {
    room,
    walls,
    frames,
    viewpoints,
    initialViewpoint: viewpoints[0],
  }
}

export function createGalleryLayout(artworks = [], imageSizeMap = {}, options = {}) {
  const items = artworks.filter((artwork) => artwork?.image_url)
  const fov = options.fov ?? DEFAULT_FOV
  const aspect = options.aspect ?? DEFAULT_VIEWPORT_ASPECT

  if (Array.isArray(options.customWalls) && options.customWalls.length > 0 && Array.isArray(options.customPlacements) && options.customPlacements.length > 0) {
    const custom = createCustomLayout(items, imageSizeMap, options.customWalls, options.customPlacements, fov, aspect)
    if (custom) return custom
  }

  const hasAnyRegisteredDimensions = items.some((a) => Number(a.width_cm) > 0 || Number(a.height_cm) > 0)
  const room = { ...ROOM }
  const wallDefs = createWallDefs(room)
  const walls = {}
  const frames = []
  const viewpoints = []

  distributeToWalls(items).forEach(({ wall, items: wallArtworks }) => {
    const rawItems = wallArtworks.map((artwork, wallIndex) => {
      const imageSize = imageSizeFor(artwork, imageSizeMap)
      const ar = imageSize.width / imageSize.height
      const span = spanForImageSize(imageSize)
      return {
        id: String(artwork.id),
        artwork,
        wall,
        wallIndex,
        aspect: ar,
        ...frameSizeForArtwork(artwork, ar, span, hasAnyRegisteredDimensions),
      }
    })
    const wallDef = wallDefs[wall]
    const fitted = fitWallItems(rawItems, wallDef.span, room.height, hasAnyRegisteredDimensions)
    const wallFrames = fitted.items.map((item) => {
      const minCenterY = item.outerHeight / 2 + FLOOR_MARGIN
      const maxCenterY = room.height - CEIL_MARGIN - item.outerHeight / 2
      const centerY = clamp(HANG_CENTER_Y, minCenterY, Math.max(minCenterY, maxCenterY))
      return {
        ...item,
        centerY,
        position: wallDef.toPosition(item.u, centerY),
        rotation: [0, wallDef.rotationY, 0],
        normal: wallDef.normal,
      }
    })
    walls[wall] = {
      wall,
      span: wallDef.span,
      gap: fitted.gap,
      scale: fitted.scale,
      frames: wallFrames,
    }
    frames.push(...wallFrames)
    viewpoints.push(...buildViewpoints(wall, wallFrames, wallDefs, room, fov, aspect))
  })

  const safeViewpoints = viewpoints.length
    ? viewpoints
    : [{ id: 'center', wall: 'center', position: [0, room.eyeHeight, 0], yaw: 0, pitch: 0, targetU: 0 }]

  return {
    room,
    walls,
    frames,
    viewpoints: safeViewpoints,
    initialViewpoint: safeViewpoints[0],
  }
}
