import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ArtworkMedia from './ArtworkMedia'
import FavoriteButton from './FavoriteButton'
import ProcessLayerSlider from './ProcessLayerSlider'
import GazeHeatmapOverlay from './GazeHeatmapOverlay'
import AddToCurationModal from './AddToCurationModal'
import { getArtworkHighResolutionUrl, getGalleryThumbnailUrl, getModalImageUrl, preloadImageUrl } from '../lib/imageUrl'
import { profileExhibitionPath, profilePath } from '../lib/profileRoutes'
import { useHorizontalSwipe } from '../lib/useHorizontalSwipe'
import {
  canCurateArtwork,
  formatDimensionsCm,
  getArtworkDimensionsCm,
  normalizeProcessLayers,
  normalizeWallBackdrop,
  WALL_BACKDROP_LIST,
  WALL_BACKDROPS,
} from '../lib/artworkMeta'
import { fetchArtworkAttentionGrid, recordArtworkAttentionBatch } from '../lib/attention'

const DRAG_PX_PER_ITEM = 150
const MAX_DRAG_SENSITIVITY = 0.34
const FRICTION = 0.92
const SNAP_EASE = 0.14
const MIN_VEL = 0.06
const DEFAULT_AR = 0.8
const MIN_ZOOM = 1
const MAX_ZOOM = 4
const DOUBLE_TAP_MS = 280
const RENDER_WINDOW = 5
const WHEEL_STREAM_GAP_MS = 50
const WHEEL_STEP_COOLDOWN_MS = 200
const GAZE_MIN_ZOOM = 1.4
const GAZE_DWELL_MS = 1500
const TOOLBAR_IDLE_MS = 3800

function fitCardToBox(ar, maxW, maxH) {
  const safeAr = ar > 0 ? ar : DEFAULT_AR
  if (safeAr >= maxW / maxH) {
    const w = maxW
    const h = maxW / safeAr
    return { w, h }
  }
  const h = maxH
  const w = maxH * safeAr
  return { w, h }
}

function ViewerNavIcon({ direction }) {
  const s = { stroke: 'currentColor', strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden="true">
      {direction === 'prev' ? (
        <path d="M14 6l-6 6 6 6" {...s} />
      ) : (
        <path d="M10 6l6 6-6 6" {...s} />
      )}
    </svg>
  )
}

function DetailToggleIcon({ open }) {
  const s = { stroke: 'currentColor', strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" {...s} />
      <path d="M12 10.5v5.5" {...s} />
      <path d="M12 7.5v.1" {...s} />
      {open && <path d="M15.5 13.5 12 17l-3.5-3.5" {...s} />}
    </svg>
  )
}

function padNum(n) {
  return String(n).padStart(2, '0')
}

function computeSize(detailOpen) {
  if (typeof window === 'undefined') return { maxW: 480, maxH: 520 }
  const w = window.innerWidth
  const h = window.innerHeight
  const maxW = Math.max(240, Math.min(w - 56, 1080))
  const factor = detailOpen ? 0.62 : 0.72
  const maxH = Math.max(280, Math.min(h * factor, 780))
  return { maxW, maxH }
}

function norm180(deg) {
  let d = deg % 360
  if (d > 180) d -= 360
  else if (d < -180) d += 360
  return d
}

function cardPresentation(a, th, windowed) {
  let op = 1
  if (a > 8) op = Math.max(0.12, 1 - ((a - 8) / 92) * 0.88)
  if (a > 105) op = 0
  if (windowed) {
    const edge = RENDER_WINDOW * th
    if (a > edge - th) op *= Math.max(0, Math.min(1, (edge - a) / th))
  }
  return {
    opacity: op,
    pointerEvents: a < 55 ? 'auto' : 'none',
    zIndex: Math.round(1000 - a),
  }
}

function circularDistance(i, j, n) {
  const d = Math.abs(i - j)
  return Math.min(d, n - d)
}

function dragSensitivity(theta) {
  return Math.min(MAX_DRAG_SENSITIVITY, theta / DRAG_PX_PER_ITEM)
}

function maxFlingVelocity(theta) {
  return Math.max(0.7, Math.min(7, theta * 0.28))
}

function clampZoom(value) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value))
}

function clampPan(value, zoom, size) {
  if (zoom <= 1) return 0
  const limit = size * (zoom - 1) * 0.5
  return Math.max(-limit, Math.min(limit, value))
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function center(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * 作品詳細ビューア（ArtworkViewerModal）。
 * - 上部ツールバー（操作時以外は静かにフェードアウト）:
 *   左: 戻る・作品番号 / 中央: 鑑賞・制作過程・視線の余韻 / 右: 壁色切替・実寸比較シルエット・私設展に追加・閉じる
 * - 下部情報ドロワー（iボタンで展開）: タイトル・作家・制作年・技法・実寸cm・解説・釈文（折りたたみ可）
 */
export default function ArtworkViewer({
  artworks,
  initialArtwork = null,
  onArtworkChange,
  onClose,
  showCreators = true,
  backLabel = '展覧会へ戻る',
  forceAllowAttention = false,
}) {
  const items = useMemo(() => artworks.filter((a) => a.image_url), [artworks])
  const N = items.length

  const [initialIndex] = useState(() => {
    if (!initialArtwork) return 0
    const idx = artworks
      .filter((a) => a.image_url)
      .findIndex((a) => String(a.id) === String(initialArtwork.id))
    return idx >= 0 ? idx : 0
  })

  const [reducedMotion, setReducedMotion] = useState(() => (
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  ))
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq?.addEventListener) return undefined
    const onChange = () => setReducedMotion(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const [detailOpen, setDetailOpen] = useState(false)
  const [transcriptionOpen, setTranscriptionOpen] = useState(false)
  const [viewerMode, setViewerMode] = useState('view') // 'view' | 'process'
  const [showAttention, setShowAttention] = useState(false)
  const [attentionGrid, setAttentionGrid] = useState(null)
  const [backdrop, setBackdrop] = useState(() => normalizeWallBackdrop(items[initialIndex]?.default_backdrop || 'washi'))
  const [silhouette, setSilhouette] = useState('off') // 'off' | 'human' | 'postcard'
  const [curationModalOpen, setCurationModalOpen] = useState(false)
  const [toolbarVisible, setToolbarVisible] = useState(true)
  const [size, setSize] = useState(() => computeSize(false))
  const [aspects, setAspects] = useState({})

  useEffect(() => {
    const onResize = () => setSize(computeSize(detailOpen))
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [detailOpen])

  useEffect(() => {
    let cancelled = false
    items.forEach((artwork) => {
      const url = getGalleryThumbnailUrl(artwork.image_url)
      const img = new Image()
      img.onload = () => {
        if (cancelled) return
        if (!img.naturalWidth || !img.naturalHeight) return
        const ar = img.naturalWidth / img.naturalHeight
        setAspects((prev) => (prev[artwork.id] ? prev : { ...prev, [artwork.id]: ar }))
      }
      img.src = url
    })
    return () => { cancelled = true }
  }, [items])

  const theta = N > 1 ? 360 / N : 360
  const radius = useMemo(() => {
    if (N <= 1) return Math.max(size.maxW, 320)
    const half = Math.min(89.5, theta / 2)
    const r = (size.maxW / 2) / Math.tan((half * Math.PI) / 180)
    return Math.max(r, size.maxW * 0.8)
  }, [N, theta, size.maxW])

  const overlayRef = useRef(null)
  const stageRef = useRef(null)
  const cylinderRef = useRef(null)
  const itemRefs = useRef([])
  const rotationRef = useRef(initialIndex * theta)
  const velRef = useRef(0)
  const targetRef = useRef(initialIndex * theta)
  const modeRef = useRef('idle')
  const draggingRef = useRef(false)
  const movedRef = useRef(false)
  const lastXRef = useRef(0)
  const lastTRef = useRef(0)
  const rafRef = useRef(0)
  const focusedRef = useRef(initialIndex)
  const windowCenterRef = useRef(initialIndex)
  const thetaRef = useRef(theta)
  const radiusRef = useRef(radius)
  const pointersRef = useRef(new Map())
  const gestureRef = useRef(null)
  const lastTapRef = useRef({ time: 0, index: -1 })
  const zoomRef = useRef(MIN_ZOOM)
  const panRef = useRef({ x: 0, y: 0 })
  const lastWheelTimeRef = useRef(0)
  const lastWheelStepRef = useRef(0)
  const idleTimerRef = useRef(null)
  const gazeBufferRef = useRef([])
  const gazeArtworkIdRef = useRef(items[initialIndex]?.id || null)

  useEffect(() => {
    thetaRef.current = theta
    radiusRef.current = radius
  }, [theta, radius])

  const [focused, setFocused] = useState(initialIndex)
  const [windowCenter, setWindowCenter] = useState(initialIndex)
  const [dragging, setDragging] = useState(false)
  const [zoomView, setZoomView] = useState({ zoom: MIN_ZOOM, x: 0, y: 0 })

  useEffect(() => {
    focusedRef.current = focused
  }, [focused])

  // ツールバーの自動フェードアウト（操作時に即表示）
  const bumpToolbar = useCallback(() => {
    setToolbarVisible(true)
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current)
    idleTimerRef.current = window.setTimeout(() => {
      setToolbarVisible(false)
    }, TOOLBAR_IDLE_MS)
  }, [])

  useEffect(() => {
    bumpToolbar()
    return () => { if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current) }
  }, [bumpToolbar])

  // 視線の余韻: 匿名バッチ送信（作品切替時またはアンマウント時に1回だけ送信）
  const flushGazeBuffer = useCallback(() => {
    const id = gazeArtworkIdRef.current
    const points = gazeBufferRef.current
    if (id && points.length > 0) {
      gazeBufferRef.current = []
      recordArtworkAttentionBatch(id, points)
    }
  }, [])

  useEffect(() => () => {
    flushGazeBuffer()
  }, [flushGazeBuffer])

  const current = items[focused] || items[0]
  const currentId = current?.id

  // 作品切替時に前回の視線バッファを送信し、モード・釈文・背景をリセット
  useEffect(() => {
    if (gazeArtworkIdRef.current && gazeArtworkIdRef.current !== currentId) {
      flushGazeBuffer()
    }
    gazeArtworkIdRef.current = currentId || null
    setViewerMode('view')
    setShowAttention(false)
    setAttentionGrid(null)
    setTranscriptionOpen(false)
    if (current?.default_backdrop) {
      setBackdrop(normalizeWallBackdrop(current.default_backdrop))
    }
  }, [currentId, current?.default_backdrop, flushGazeBuffer])

  // 視線の余韻: zoom >= 1.4 で 1.5秒以上静止したらビューポート中心をバッファに積む
  const currentAr = aspects[currentId] ?? DEFAULT_AR
  const currentBox = fitCardToBox(currentAr, size.maxW, size.maxH)

  useEffect(() => {
    if (!currentId || zoomView.zoom < GAZE_MIN_ZOOM || viewerMode !== 'view') return undefined
    const timer = window.setTimeout(() => {
      const boxW = Math.max(1, currentBox.w)
      const boxH = Math.max(1, currentBox.h)
      const nx = Math.max(0, Math.min(1, 0.5 - zoomView.x / (boxW * zoomView.zoom)))
      const ny = Math.max(0, Math.min(1, 0.5 - zoomView.y / (boxH * zoomView.zoom)))
      const weight = Math.min(3, 1 + (zoomView.zoom - GAZE_MIN_ZOOM) * 0.5)
      if (gazeBufferRef.current.length < 48) {
        gazeBufferRef.current.push({ nx, ny, weight })
      }
    }, GAZE_DWELL_MS)
    return () => window.clearTimeout(timer)
  }, [currentId, zoomView.zoom, zoomView.x, zoomView.y, currentBox.w, currentBox.h, viewerMode])

  // 視線の余韻ON時に集計データをロード
  useEffect(() => {
    if (!showAttention || !currentId) return undefined
    let cancelled = false
    fetchArtworkAttentionGrid(currentId).then((grid) => {
      if (!cancelled) setAttentionGrid(grid)
    })
    return () => { cancelled = true }
  }, [showAttention, currentId])

  const onArtworkChangeRef = useRef(onArtworkChange)
  useEffect(() => {
    onArtworkChangeRef.current = onArtworkChange
  })
  const lastNotifiedRef = useRef(initialIndex)
  useEffect(() => {
    if (focused === lastNotifiedRef.current) return
    lastNotifiedRef.current = focused
    const item = items[focused]
    if (item) onArtworkChangeRef.current?.(item)
  }, [focused, items])

  const setZoomPan = useCallback((nextZoom, nextX = panRef.current.x, nextY = panRef.current.y) => {
    const zoom = clampZoom(nextZoom)
    const x = clampPan(nextX, zoom, size.maxW)
    const y = clampPan(nextY, zoom, size.maxH)
    zoomRef.current = zoom
    panRef.current = { x, y }
    setZoomView({ zoom, x, y })
  }, [size.maxH, size.maxW])

  useEffect(() => {
    setZoomPan(MIN_ZOOM, 0, 0)
  }, [focused, setZoomPan])

  const windowed = N > RENDER_WINDOW * 2 + 1

  const apply = useCallback(() => {
    const rot = rotationRef.current
    const cyl = cylinderRef.current
    if (cyl) {
      cyl.style.transform = `translateZ(${-radiusRef.current}px) rotateY(${-rot}deg)`
    }
    const th = thetaRef.current
    const nodes = itemRefs.current
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i]
      if (!node) continue
      const a = Math.abs(norm180(i * th - rot))
      const p = cardPresentation(a, th, windowed)
      node.style.opacity = String(p.opacity)
      node.style.pointerEvents = p.pointerEvents
      node.style.zIndex = String(p.zIndex)
    }
    const f = ((Math.round(rot / th) % N) + N) % N
    if (f !== windowCenterRef.current) {
      windowCenterRef.current = f
      setWindowCenter(f)
    }
    const settled = !draggingRef.current
      && modeRef.current === 'idle'
      && Math.abs(targetRef.current - rot) < 0.8
    if (settled && f !== focusedRef.current) {
      focusedRef.current = f
      setFocused(f)
    }
  }, [N, windowed])

  const applyRef = useRef(apply)
  useEffect(() => {
    applyRef.current = apply
  })

  useEffect(() => {
    if (reducedMotion || viewerMode === 'process') return undefined
    rotationRef.current = focusedRef.current * thetaRef.current
    targetRef.current = rotationRef.current
    const tick = () => {
      const th = thetaRef.current
      if (!draggingRef.current) {
        if (modeRef.current === 'inertia' && Math.abs(velRef.current) > MIN_VEL) {
          rotationRef.current += velRef.current
          velRef.current *= FRICTION
          targetRef.current = Math.round(rotationRef.current / th) * th
        } else {
          modeRef.current = 'idle'
          const diff = targetRef.current - rotationRef.current
          if (Math.abs(diff) < 0.25) {
            rotationRef.current = targetRef.current
            velRef.current = 0
          } else {
            rotationRef.current += diff * SNAP_EASE
          }
        }
      }
      applyRef.current()
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [reducedMotion, viewerMode])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const goTo = useCallback((delta) => {
    if (N <= 1) return
    bumpToolbar()
    if (reducedMotion || viewerMode === 'process') {
      const next = (((focusedRef.current + delta) % N) + N) % N
      focusedRef.current = next
      windowCenterRef.current = next
      setFocused(next)
      setWindowCenter(next)
      return
    }
    modeRef.current = 'idle'
    velRef.current = 0
    const th = thetaRef.current
    const currentIdx = Math.round(rotationRef.current / th)
    targetRef.current = (currentIdx + delta) * th
  }, [N, reducedMotion, viewerMode, bumpToolbar])

  useEffect(() => {
    const handler = (e) => {
      if (curationModalOpen) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goTo(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goTo(1)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose, goTo, curationModalOpen])

  useEffect(() => {
    if (N === 0) return
    const f = focused
    const preloadIdx = [f, (f + 1) % N, (f - 1 + N) % N, (f + 2) % N, (f - 2 + N) % N]
    preloadIdx.forEach((idx) => {
      const it = items[idx]
      if (it) preloadImageUrl(getModalImageUrl(it.image_url))
    })
  }, [focused, items, N])

  const onPointerDown = useCallback((e) => {
    bumpToolbar()
    if (viewerMode === 'process' || curationModalOpen) return
    const card = e.target.closest?.('.ui-artwork-viewer-card')
    const isCard = Boolean(card)
    const isControl = Boolean(e.target.closest?.('button, a, input, select')) && !isCard
    const inStage = Boolean(stageRef.current?.contains(e.target))

    if (isControl) return

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (e.pointerType === 'touch' && pointersRef.current.size >= 2) {
      const points = Array.from(pointersRef.current.values()).slice(-2)
      draggingRef.current = false
      movedRef.current = true
      setDragging(false)
      gestureRef.current = {
        type: 'pinch',
        distance: Math.max(1, distance(points[0], points[1])),
        center: center(points[0], points[1]),
        zoom: zoomRef.current,
        pan: { ...panRef.current },
      }
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
      return
    }

    if (zoomRef.current > MIN_ZOOM) {
      movedRef.current = false
      gestureRef.current = {
        type: 'pan',
        start: { x: e.clientX, y: e.clientY },
        pan: { ...panRef.current },
      }
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
      return
    }

    if (!inStage || N <= 1 || reducedMotion) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    draggingRef.current = true
    movedRef.current = false
    modeRef.current = 'idle'
    velRef.current = 0
    targetRef.current = rotationRef.current
    lastXRef.current = e.clientX
    lastTRef.current = performance.now()
    setDragging(true)
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
  }, [N, reducedMotion, viewerMode, curationModalOpen, bumpToolbar])

  const onPointerMove = useCallback((e) => {
    if (e.pointerType === 'mouse') bumpToolbar()
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    const gesture = gestureRef.current
    if (gesture?.type === 'pinch' && pointersRef.current.size >= 2) {
      const points = Array.from(pointersRef.current.values()).slice(-2)
      const nextCenter = center(points[0], points[1])
      const ratio = distance(points[0], points[1]) / gesture.distance
      setZoomPan(
        gesture.zoom * ratio,
        gesture.pan.x + nextCenter.x - gesture.center.x,
        gesture.pan.y + nextCenter.y - gesture.center.y,
      )
      return
    }

    if (gesture?.type === 'pan') {
      const dx = e.clientX - gesture.start.x
      const dy = e.clientY - gesture.start.y
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movedRef.current = true
      setZoomPan(zoomRef.current, gesture.pan.x + dx, gesture.pan.y + dy)
      return
    }

    if (!draggingRef.current) return
    const dx = e.clientX - lastXRef.current
    if (Math.abs(dx) > 3) movedRef.current = true
    lastXRef.current = e.clientX
    const now = performance.now()
    const dt = Math.max(1, now - lastTRef.current)
    lastTRef.current = now
    const th = thetaRef.current
    const delta = -dx * dragSensitivity(th)
    rotationRef.current += delta
    const v = (delta / dt) * 16
    const maxVel = maxFlingVelocity(th)
    velRef.current = Math.max(-maxVel, Math.min(maxVel, v))
  }, [setZoomPan, bumpToolbar])

  const endDrag = useCallback((e) => {
    if (e?.pointerId != null) pointersRef.current.delete(e.pointerId)
    if (gestureRef.current) {
      gestureRef.current = null
      return
    }
    if (!draggingRef.current) return
    draggingRef.current = false
    setDragging(false)
    if (Math.abs(velRef.current) > MIN_VEL * 4) {
      modeRef.current = 'inertia'
    } else {
      modeRef.current = 'idle'
      const th = thetaRef.current
      targetRef.current = Math.round(rotationRef.current / th) * th
    }
  }, [])

  const onWheel = useCallback((e) => {
    if (viewerMode === 'process' || curationModalOpen) return
    if (e.ctrlKey || zoomRef.current > MIN_ZOOM) {
      const nextZoom = zoomRef.current * Math.exp(-e.deltaY * 0.002)
      if (Math.abs(nextZoom - zoomRef.current) < 0.001) return
      e.preventDefault()
      setZoomPan(nextZoom)
      return
    }

    const d = e.deltaX || e.deltaY
    if (Math.abs(d) < 2) return
    e.preventDefault()

    const now = performance.now()
    const sinceLastEvent = now - lastWheelTimeRef.current
    lastWheelTimeRef.current = now
    if (sinceLastEvent < WHEEL_STREAM_GAP_MS && now - lastWheelStepRef.current < WHEEL_STEP_COOLDOWN_MS) {
      return
    }
    lastWheelStepRef.current = now

    goTo(Math.sign(d))
  }, [setZoomPan, goTo, viewerMode, curationModalOpen])

  useEffect(() => {
    const el = overlayRef.current
    if (!el) return
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [onWheel])

  const onCardClick = useCallback((i) => {
    if (movedRef.current) return
    const now = performance.now()
    if (i === focusedRef.current && now - lastTapRef.current.time < DOUBLE_TAP_MS && lastTapRef.current.index === i) {
      setZoomPan(zoomRef.current > MIN_ZOOM ? MIN_ZOOM : 2.4, 0, 0)
      lastTapRef.current = { time: 0, index: -1 }
      return
    }
    lastTapRef.current = { time: now, index: i }
    if (reducedMotion) return
    const th = thetaRef.current
    targetRef.current = i * th
    modeRef.current = 'idle'
    velRef.current = 0
  }, [setZoomPan, reducedMotion])

  const swipePrev = useCallback(() => {
    if (zoomRef.current > MIN_ZOOM || viewerMode === 'process') return
    goTo(-1)
  }, [goTo, viewerMode])
  const swipeNext = useCallback(() => {
    if (zoomRef.current > MIN_ZOOM || viewerMode === 'process') return
    goTo(1)
  }, [goTo, viewerMode])
  useHorizontalSwipe(stageRef, {
    onPrev: swipePrev,
    onNext: swipeNext,
    enabled: reducedMotion && N > 1 && viewerMode === 'view',
  })

  const closeIfCurrentPath = useCallback((to) => {
    if (typeof window === 'undefined') return
    if (window.location.pathname === to) onClose?.()
  }, [onClose])

  if (N === 0) return null

  const wallStyle = WALL_BACKDROPS[backdrop] || WALL_BACKDROPS.washi
  const isDarkWall = wallStyle.dark
  const title = current.title?.trim() ?? ''
  const description = current.description?.trim() ?? current.statement?.trim() ?? ''
  const transcription = current.transcription?.trim() ?? ''
  const year = current.year?.trim() ?? ''
  const medium = (current.medium || current.material || '').trim()
  const dimText = formatDimensionsCm(current)
  const dimInfo = getArtworkDimensionsCm(current, currentAr)
  const processLayers = normalizeProcessLayers(current)
  const hasProcessLayers = processLayers.length > 0
  const canShowAttention = Boolean(forceAllowAttention || current.show_public_attention)
  const curatable = canCurateArtwork(current)

  const visibleCreators = showCreators
    ? (current.creators || []).filter((c) => c.profile?.display_name)
    : []
  const positionLabel = N > 1 ? `${padNum(focused + 1)} / ${padNum(N)}` : null

  const exhibition = current.exhibitions
  const ownerOrg = exhibition?.organizations
  const ownerProfile = exhibition?.profiles
  const exhibitionHref = exhibition?.slug
    ? ownerOrg?.slug
      ? `/${ownerOrg.slug}/exhibition/${exhibition.slug}`
      : ownerProfile?.slug
        ? profileExhibitionPath(ownerProfile.slug, exhibition.slug)
        : ''
    : ''
  const exhibitionTitle = exhibition?.title?.trim() || '展覧会を見る'
  const ownerHref = ownerProfile?.slug ? profilePath(ownerProfile.slug) : ownerOrg?.slug ? `/${ownerOrg.slug}` : ''
  const ownerName = ownerOrg?.name || ownerProfile?.display_name || ''
  const ownerLabel = ownerOrg ? '団体ページ' : 'プロフィール'
  const hasExhibitionLink = Boolean(exhibitionHref)
  const hasOwnerLink = Boolean(ownerHref)

  const metaParts = [year, medium, dimText].filter(Boolean)
  const hasDetailBody = Boolean(
    visibleCreators.length || description || transcription || metaParts.length || hasExhibitionLink || hasOwnerLink || current.id,
  )

  const { maxW, maxH } = size
  const isZoomed = zoomView.zoom > MIN_ZOOM

  // 実寸比較シルエットの描画サイズ計算（作品の現在の表示px高さ ÷ 作品のcm高さ = px/cm）
  const pxPerCmCurrent = currentBox.h / Math.max(1, dimInfo.heightCm)
  const humanSilhouettePx = Math.max(44, Math.min(currentBox.h * 1.18, Math.round(170 * pxPerCmCurrent)))
  const postcardW = Math.max(12, Math.min(currentBox.w * 0.9, Math.round(10 * pxPerCmCurrent)))
  const postcardH = Math.max(18, Math.min(currentBox.h * 0.9, Math.round(14.8 * pxPerCmCurrent)))

  const cycleSilhouette = () => {
    setSilhouette((prev) => (prev === 'off' ? 'human' : prev === 'human' ? 'postcard' : 'off'))
  }

  const renderCreators = (className) => (
    <div className={className}>
      {visibleCreators.map((creator) => {
        const creatorSlug = creator.profile?.slug
        const creatorName = creator.profile.display_name
        const key = creator.profile_id || creator.profile.id
        if (!creatorSlug) return <span key={key}>{creatorName}</span>
        const creatorHref = profilePath(creatorSlug)
        return (
          <Link key={key} to={creatorHref} onClick={() => closeIfCurrentPath(creatorHref)}>
            {creatorName}
          </Link>
        )
      })}
    </div>
  )

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'artwork-viewer-title' : undefined}
      aria-label={title ? undefined : '作品詳細'}
      className={`ui-artwork-viewer-overlay artoir-viewer ${isDarkWall ? 'is-dark-wall' : ''}`}
      style={{ backgroundColor: wallStyle.bg, color: wallStyle.ink }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* 上部ツールバー（操作時以外は静かにフェード） */}
      <div
        className={`artoir-viewer-toolbar ${toolbarVisible || detailOpen || viewerMode === 'process' ? 'is-visible' : 'is-dimmed'}`}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseEnter={bumpToolbar}
      >
        <div className="artoir-viewer-toolbar-left">
          <button type="button" onClick={onClose} className="artoir-viewer-back-btn">
            <span aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </button>
          {positionLabel && (
            <span className="artoir-viewer-counter" aria-live="polite">{positionLabel}</span>
          )}
        </div>

        <div className="artoir-viewer-toolbar-center">
          {(hasProcessLayers || canShowAttention) && (
            <div className="artoir-viewer-mode-pill" role="group" aria-label="鑑賞モード">
              <button
                type="button"
                className={`artoir-viewer-pill-btn ${viewerMode === 'view' && !showAttention ? 'is-active' : ''}`}
                onClick={() => { setViewerMode('view'); setShowAttention(false) }}
              >
                鑑賞
              </button>
              {hasProcessLayers && (
                <button
                  type="button"
                  className={`artoir-viewer-pill-btn ${viewerMode === 'process' ? 'is-active' : ''}`}
                  onClick={() => { setViewerMode('process'); setShowAttention(false) }}
                >
                  制作過程
                </button>
              )}
              {canShowAttention && (
                <button
                  type="button"
                  className={`artoir-viewer-pill-btn ${showAttention ? 'is-active' : ''}`}
                  onClick={() => { setViewerMode('view'); setShowAttention((v) => !v) }}
                >
                  視線の余韻
                </button>
              )}
            </div>
          )}
        </div>

        <div className="artoir-viewer-toolbar-right">
          {/* 壁色切替 */}
          <div className="artoir-wall-swatches" role="group" aria-label="背景の壁色">
            {WALL_BACKDROP_LIST.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`artoir-wall-swatch ${backdrop === w.id ? 'is-active' : ''}`}
                onClick={() => setBackdrop(w.id)}
                title={`壁色: ${w.label}`}
                aria-label={`壁色を${w.label}に変更`}
                aria-pressed={backdrop === w.id}
              >
                <span style={{ background: w.bg }} />
              </button>
            ))}
          </div>

          {/* 実寸比較シルエットトグル */}
          <button
            type="button"
            className={`artoir-viewer-tool-btn ${silhouette !== 'off' ? 'is-active' : ''}`}
            onClick={cycleSilhouette}
            title="実寸比較シルエット切替（OFF / 170cm人影 / ハガキ）"
          >
            {silhouette === 'human' ? '170cm人影' : silhouette === 'postcard' ? 'ハガキ比' : '実寸比'}
          </button>

          {/* 私設展に追加 */}
          {curatable && (
            <button
              type="button"
              className="artoir-viewer-tool-btn"
              onClick={() => setCurationModalOpen(true)}
            >
              私設展に追加
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ui-artwork-viewer-close"
            aria-label="作品詳細を閉じる"
          >
            ×
          </button>
        </div>
      </div>

      {/* メイン鑑賞ステージ */}
      <div
        ref={stageRef}
        className={[
          'ui-artwork-viewer-stage',
          dragging && 'is-dragging',
          isZoomed && 'is-zoomed',
          (reducedMotion || viewerMode === 'process') && 'is-flat',
        ].filter(Boolean).join(' ')}
      >
        {viewerMode === 'process' && hasProcessLayers ? (
          <ProcessLayerSlider
            artwork={current}
            layers={processLayers}
            width={currentBox.w}
            height={currentBox.h}
            dark={isDarkWall}
          />
        ) : reducedMotion ? (
          <button
            key={current.id}
            type="button"
            className="ui-artwork-viewer-card ui-artwork-viewer-card--flat"
            style={{ width: currentBox.w, height: currentBox.h }}
            onClick={() => onCardClick(focused)}
            aria-label={title || `作品 ${focused + 1}`}
          >
            <div
              className="ui-artwork-viewer-card-zoom"
              style={{ transform: `translate3d(${zoomView.x}px, ${zoomView.y}px, 0) scale(${zoomView.zoom})` }}
            >
              <ArtworkMedia
                className="ui-artwork-viewer-card-media"
                src={getModalImageUrl(current.image_url)}
                finalSrc={getArtworkHighResolutionUrl(current.image_url)}
                placeholderSrc={getGalleryThumbnailUrl(current.image_url)}
                alt={current.title || '作品画像'}
                label={current.title}
                loading="eager"
                fit="contain"
                fillHeight
                background="transparent"
                imageStyle={{ borderRadius: 2 }}
              />
              <GazeHeatmapOverlay
                grid={attentionGrid}
                width={currentBox.w}
                height={currentBox.h}
                visible={showAttention}
              />
            </div>
          </button>
        ) : (
          <div
            ref={cylinderRef}
            className="ui-artwork-viewer-cylinder"
            style={{ transform: `translateZ(${-radius}px) rotateY(${-rotationRef.current}deg)` }}
          >
            {items.map((artwork, i) => {
              if (windowed && circularDistance(i, windowCenter, N) > RENDER_WINDOW) return null
              const isFocused = i === focused
              const src = getModalImageUrl(artwork.image_url)
              const label = artwork.title?.trim() || `作品 ${i + 1}`
              const ar = aspects[artwork.id] ?? DEFAULT_AR
              const { w, h } = fitCardToBox(ar, maxW, maxH)
              const a = Math.abs(norm180(i * theta - rotationRef.current))
              const presentation = cardPresentation(a, theta, windowed)
              return (
                <button
                  key={artwork.id}
                  type="button"
                  ref={(el) => { itemRefs.current[i] = el }}
                  className="ui-artwork-viewer-card"
                  data-index={i}
                  style={{
                    width: w,
                    height: h,
                    marginLeft: -w / 2,
                    marginTop: -h / 2,
                    transform: `rotateY(${i * theta}deg) translateZ(${radius}px)`,
                    opacity: presentation.opacity,
                    pointerEvents: presentation.pointerEvents,
                    zIndex: presentation.zIndex,
                  }}
                  onClick={() => onCardClick(i)}
                  aria-label={`${label}を中央に表示`}
                  tabIndex={-1}
                >
                  <div
                    className="ui-artwork-viewer-card-zoom"
                    style={isFocused ? {
                      transform: `translate3d(${zoomView.x}px, ${zoomView.y}px, 0) scale(${zoomView.zoom})`,
                    } : undefined}
                  >
                    <ArtworkMedia
                      className="ui-artwork-viewer-card-media"
                      src={src}
                      finalSrc={isFocused ? getArtworkHighResolutionUrl(artwork.image_url) : undefined}
                      placeholderSrc={getGalleryThumbnailUrl(artwork.image_url)}
                      alt={artwork.title || '作品画像'}
                      label={artwork.title}
                      loading={isFocused ? 'eager' : 'lazy'}
                      fit="contain"
                      fillHeight
                      background="transparent"
                      imageStyle={{ borderRadius: 2 }}
                    />
                    {isFocused && (
                      <GazeHeatmapOverlay
                        grid={attentionGrid}
                        width={w}
                        height={h}
                        visible={showAttention}
                      />
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* 実寸比較シルエットオーバーレイ */}
        {silhouette !== 'off' && viewerMode === 'view' && (
          <div className="artoir-silhouette-overlay" aria-live="polite">
            {silhouette === 'human' ? (
              <div className="artoir-silhouette-figure" style={{ height: humanSilhouettePx }}>
                <svg viewBox="0 0 64 170" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
                  <circle cx="32" cy="14" r="11" />
                  <path d="M18 33c0-5 6-8 14-8s14 3 14 8l4 42c0 4-3 6-6 6h-3l-2 82c0 4-3 7-7 7h-2c-3 0-5-2-6-6l-2-42-2 42c-1 4-3 6-6 6h-2c-4 0-7-3-7-7l-2-82h-3c-3 0-6-2-6-6l4-42Z" />
                </svg>
                <span className="artoir-silhouette-label">
                  170cm{dimInfo.isEstimated ? '（仮寸法比）' : ` / 作品 ${dimInfo.heightCm}×${dimInfo.widthCm}cm`}
                </span>
              </div>
            ) : (
              <div className="artoir-silhouette-postcard-wrap">
                <div className="artoir-silhouette-postcard" style={{ width: postcardW, height: postcardH }} />
                <span className="artoir-silhouette-label">
                  ハガキ 14.8×10cm{dimInfo.isEstimated ? '（仮寸法比）' : ` / 作品 ${dimInfo.heightCm}×${dimInfo.widthCm}cm`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 視線の余韻の集計ステータス */}
        {showAttention && viewerMode === 'view' && (
          <div className="artoir-gaze-legend">
            {attentionGrid?.totalSessions > 0
              ? `視線の余韻（${attentionGrid.totalSessions}回の拡大鑑賞を匿名集計）`
              : '視線の余韻データはまだありません（1.4倍以上に拡大して鑑賞すると匿名集計されます）'}
          </div>
        )}

        {N > 1 && viewerMode === 'view' && (
          <>
            <button
              type="button"
              className="ui-artwork-viewer-nav ui-artwork-viewer-nav--prev"
              onClick={(e) => { e.stopPropagation(); goTo(-1) }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="前の作品"
            >
              <ViewerNavIcon direction="prev" />
            </button>
            <button
              type="button"
              className="ui-artwork-viewer-nav ui-artwork-viewer-nav--next"
              onClick={(e) => { e.stopPropagation(); goTo(1) }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="次の作品"
            >
              <ViewerNavIcon direction="next" />
            </button>
          </>
        )}
      </div>

      {/* 下部情報ドロワー */}
      <div className="ui-artwork-viewer-caption" onPointerDown={(e) => e.stopPropagation()}>
        <div className="ui-artwork-viewer-caption-summary">
          {title && <h2 id="artwork-viewer-title" className="ui-artwork-viewer-title">{title}</h2>}
          {dimText && !detailOpen && (
            <span className="artoir-viewer-dim-inline">{dimText}</span>
          )}
          {hasDetailBody && (
            <button
              type="button"
              className="ui-artwork-viewer-detail-toggle"
              aria-expanded={detailOpen}
              aria-controls="artwork-viewer-detail"
              aria-label={detailOpen ? '作品情報を閉じる' : '作品情報を開く'}
              onClick={() => setDetailOpen((v) => !v)}
            >
              <DetailToggleIcon open={detailOpen} />
            </button>
          )}
        </div>

        {hasDetailBody && detailOpen && (
          <div id="artwork-viewer-detail" className="ui-artwork-viewer-detail">
            <div className="ui-artwork-viewer-info-row">
              {(visibleCreators.length > 0 || metaParts.length > 0) && (
                <div className="ui-artwork-viewer-byline">
                  {visibleCreators.length > 0 && renderCreators('ui-artwork-viewer-creators')}
                  {metaParts.length > 0 && (
                    <div className="ui-artwork-viewer-meta">{metaParts.join('　·　')}</div>
                  )}
                </div>
              )}
              <div className="ui-artwork-viewer-detail-actions">
                {hasExhibitionLink && (
                  <Link
                    to={exhibitionHref}
                    onClick={() => closeIfCurrentPath(exhibitionHref)}
                    className="ui-artwork-viewer-exhibition-link"
                  >
                    <span>{exhibitionTitle}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
                {hasOwnerLink && (
                  <Link
                    to={ownerHref}
                    onClick={() => closeIfCurrentPath(ownerHref)}
                    className="ui-artwork-viewer-owner-link"
                  >
                    <span>{ownerName || ownerLabel}</span>
                    <span>{ownerLabel}</span>
                  </Link>
                )}
                <FavoriteButton
                  targetType="artwork"
                  targetId={current.id}
                  kind="bookmark"
                  appearance="icon"
                  className="ui-artwork-viewer-fav"
                />
              </div>
            </div>

            {description && (
              <p className="ui-artwork-viewer-description">{description}</p>
            )}

            {transcription && (
              <div className="artoir-viewer-transcription">
                <button
                  type="button"
                  className="artoir-viewer-transcription-toggle"
                  aria-expanded={transcriptionOpen}
                  onClick={() => setTranscriptionOpen((v) => !v)}
                >
                  <span>釈文・解説を{transcriptionOpen ? '閉じる' : '開く'}</span>
                  <span aria-hidden="true">{transcriptionOpen ? '▲' : '▼'}</span>
                </button>
                {transcriptionOpen && (
                  <p className="artoir-viewer-transcription-body">{transcription}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <AddToCurationModal
        open={curationModalOpen}
        artwork={current}
        onClose={() => setCurationModalOpen(false)}
      />
    </div>
  )
}
