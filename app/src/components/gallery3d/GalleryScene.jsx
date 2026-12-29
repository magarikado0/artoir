import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CanvasTexture, MathUtils, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import ArtworkFrame from './ArtworkFrame'
import { DEFAULT_FOV, createGalleryLayout, createReelPath } from './layout'
import { normalizeSpaceTheme, SPACE_THEMES } from '../../lib/artworkMeta'

const PITCH_LIMIT = MathUtils.degToRad(40)
const LOOK_SENSITIVITY = 0.005
const DRAG_THRESHOLD = 6
const MIN_FOV = 24
const MAX_FOV = 60
const WHEEL_ZOOM_SENSITIVITY = 0.025
const REEL_DEFAULT_FPS = 30
const REEL_DEFAULT_BITRATE = 45_000_000
const ROOM_EDGE_SIZE = 0.016

function makeFloorTexture(theme) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')

  if (theme.id === 'washi') {
    // 淡い檜の木目フロア
    const plankWidth = 64
    const plankColors = ['#D8C3A5', '#D2BC9D', '#DCC8AB', '#CFB898']
    for (let plank = 0; plank < canvas.width / plankWidth; plank += 1) {
      const x = plank * plankWidth
      ctx.fillStyle = plankColors[plank % plankColors.length]
      ctx.fillRect(x, 0, plankWidth, canvas.height)
      for (let grain = 0; grain < 10; grain += 1) {
        const grainX = x + 6 + ((grain * 17 + plank * 7) % (plankWidth - 12))
        const drift = ((grain + plank) % 3) - 1
        ctx.beginPath()
        ctx.moveTo(grainX, 0)
        ctx.bezierCurveTo(grainX + drift * 2, 160, grainX - drift * 2, 340, grainX + drift, canvas.height)
        ctx.strokeStyle = `rgba(116, 86, 56, ${0.04 + (grain % 3) * 0.015})`
        ctx.lineWidth = grain % 4 === 0 ? 1.2 : 0.7
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(102, 76, 50, 0.16)'
      ctx.fillRect(x, 0, 1.2, canvas.height)
    }
  } else {
    // マットなモルタル / スレート床
    ctx.fillStyle = theme.floorBase
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < 600; i += 1) {
      const x = (i * 97) % canvas.width
      const y = (i * 151) % canvas.height
      const r = 12 + (i % 6) * 8
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, theme.floorGrain)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.strokeStyle = theme.id === 'dark_gallery' ? 'rgba(255,255,255,0.035)' : 'rgba(28,25,23,0.045)'
    ctx.lineWidth = 1
    ctx.strokeRect(0.5, 0.5, 255, 255)
    ctx.strokeRect(256.5, 256.5, 255, 255)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(4, 4)
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

function makeWallTexture(theme) {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 384
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = theme.wallColor
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const patchAlpha = theme.id === 'dark_gallery' ? 0.04 : 0.025
  for (let patch = 0; patch < 64; patch += 1) {
    const x = (patch * 83) % canvas.width
    const y = (patch * 149) % canvas.height
    const radius = 14 + (patch % 7) * 5
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(
      0,
      patch % 2
        ? `rgba(118, 109, 96, ${patchAlpha})`
        : `rgba(255, 255, 255, ${theme.id === 'dark_gallery' ? 0.02 : 0.1})`,
    )
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }

  if (theme.id === 'washi') {
    for (let fiber = 0; fiber < 160; fiber += 1) {
      const x = (fiber * 73) % canvas.width
      const y = (fiber * 137) % canvas.height
      const length = 3 + (fiber % 9)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + length, y + ((fiber % 3) - 1))
      ctx.strokeStyle = fiber % 2 ? 'rgba(126, 119, 108, 0.032)' : 'rgba(255, 255, 255, 0.12)'
      ctx.lineWidth = 0.7
      ctx.stroke()
    }
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(2, 1)
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

function shortestYawDelta(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function catmullRomComponent(p0, p1, p2, p3, t) {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

function sampleCatmull(out, p0, p1, p2, p3, t) {
  out.x = catmullRomComponent(p0.x, p1.x, p2.x, p3.x, t)
  out.y = catmullRomComponent(p0.y, p1.y, p2.y, p3.y, t)
  out.z = catmullRomComponent(p0.z, p1.z, p2.z, p3.z, t)
}

function pickReelMimeType() {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) return mime
  }
  return ''
}

function buildReelSpline(layout) {
  const reelPath = createReelPath(layout)
  return {
    pts: reelPath.waypoints.map((w) => new Vector3(...w.position)),
    yaws: reelPath.waypoints.map((w) => w.yaw),
    pitches: reelPath.waypoints.map((w) => w.pitch),
    n: reelPath.waypoints.length,
  }
}

function sampleReelPose(spline, progress, state) {
  const { pts, yaws, pitches, n } = spline
  if (n < 2) {
    state.position.copy(pts[0])
    state.yaw = yaws[0]
    state.pitch = pitches[0]
    return
  }
  const clamped = Math.min(1, Math.max(0, progress))
  const fseg = clamped * (n - 1)
  const seg = Math.min(n - 2, Math.floor(fseg))
  const t = fseg - seg
  sampleCatmull(
    state.position,
    pts[Math.max(0, seg - 1)],
    pts[seg],
    pts[seg + 1],
    pts[Math.min(n - 1, seg + 2)],
    t,
  )
  state.yaw = lerp(yaws[seg], yaws[seg + 1], t)
  state.pitch = lerp(pitches[seg], pitches[seg + 1], t)
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function RoomShell({ room, theme }) {
  const baseboardH = room.baseboardHeight || 0.08
  const baseboardD = 0.022
  const edgeX = room.halfWidth - ROOM_EDGE_SIZE / 2
  const edgeZ = room.halfDepth - ROOM_EDGE_SIZE / 2
  const floorTexture = useMemo(() => makeFloorTexture(theme), [theme])
  const wallTexture = useMemo(() => makeWallTexture(theme), [theme])
  useEffect(() => () => floorTexture.dispose(), [floorTexture])
  useEffect(() => () => wallTexture.dispose(), [wallTexture])

  const wallMatProps = {
    map: wallTexture,
    bumpMap: wallTexture,
    bumpScale: theme.id === 'washi' ? 0.015 : 0.006,
    color: '#ffffff',
    emissive: theme.wallEmissive,
    emissiveIntensity: theme.id === 'dark_gallery' ? 0.35 : 0.52,
    roughness: 0.95,
    metalness: 0,
  }

  return (
    <group>
      {/* 床面 */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[room.width, room.depth]} />
        <meshStandardMaterial map={floorTexture} color="#ffffff" roughness={0.86} metalness={0} />
      </mesh>

      {/* 天井 */}
      <mesh position={[0, room.height, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[room.width, room.depth]} />
        <meshStandardMaterial
          color={theme.id === 'dark_gallery' ? '#181715' : '#EFECE6'}
          roughness={0.98}
        />
      </mesh>

      {/* 4壁面 */}
      <mesh position={[0, room.height / 2, -room.halfDepth]}>
        <planeGeometry args={[room.width, room.height]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[room.halfWidth, room.height / 2, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[room.depth, room.height]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[0, room.height / 2, room.halfDepth]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[room.width, room.height]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[-room.halfWidth, room.height / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[room.depth, room.height]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>

      {/* 巾木（幅木：高さ 8cm）— 接地感と遠近法を明確化 */}
      <mesh position={[0, baseboardH / 2, -room.halfDepth + baseboardD / 2]}>
        <boxGeometry args={[room.width, baseboardH, baseboardD]} />
        <meshStandardMaterial color={theme.baseboardColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, baseboardH / 2, room.halfDepth - baseboardD / 2]}>
        <boxGeometry args={[room.width, baseboardH, baseboardD]} />
        <meshStandardMaterial color={theme.baseboardColor} roughness={0.8} />
      </mesh>
      <mesh position={[-room.halfWidth + baseboardD / 2, baseboardH / 2, 0]}>
        <boxGeometry args={[baseboardD, baseboardH, room.depth]} />
        <meshStandardMaterial color={theme.baseboardColor} roughness={0.8} />
      </mesh>
      <mesh position={[room.halfWidth - baseboardD / 2, baseboardH / 2, 0]}>
        <boxGeometry args={[baseboardD, baseboardH, room.depth]} />
        <meshStandardMaterial color={theme.baseboardColor} roughness={0.8} />
      </mesh>

      {/* 壁同士の入隅ライン */}
      {[
        [-edgeX, -edgeZ],
        [edgeX, -edgeZ],
        [-edgeX, edgeZ],
        [edgeX, edgeZ],
      ].map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, room.height / 2, z]}>
          <boxGeometry args={[ROOM_EDGE_SIZE, room.height, ROOM_EDGE_SIZE]} />
          <meshBasicMaterial color={theme.baseboardColor} />
        </mesh>
      ))}
    </group>
  )
}

const _camDir = new Vector3()
const _toFrame = new Vector3()
const _framePos = new Vector3()

const GalleryScene = forwardRef(function GalleryScene({
  artworks,
  spaceTheme = 'washi',
  customWalls = null,
  customPlacements = null,
  onOpenArtwork,
  onFailedCountChange,
  onGazeArtworkChange,
  onInteract,
  reelMode = false,
}, ref) {
  const { camera, gl, size } = useThree()
  const theme = SPACE_THEMES[normalizeSpaceTheme(spaceTheme)] || SPACE_THEMES.washi
  const [imageSizeMap, setImageSizeMap] = useState({})
  const [failedIds, setFailedIds] = useState(() => new Set())
  const visibleArtworks = useMemo(
    () => artworks.filter((artwork) => !failedIds.has(String(artwork.id))),
    [artworks, failedIds],
  )

  useEffect(() => {
    onFailedCountChange?.(failedIds.size)
  }, [failedIds, onFailedCountChange])

  const layout = useMemo(
    () => createGalleryLayout(visibleArtworks, imageSizeMap, {
      fov: DEFAULT_FOV,
      aspect: size.height > 0 ? size.width / size.height : undefined,
      customWalls,
      customPlacements,
    }),
    [visibleArtworks, imageSizeMap, size.width, size.height, customWalls, customPlacements],
  )

  const [activeViewpointId, setActiveViewpointId] = useState(layout.initialViewpoint.id)
  const [, setIsTeleporting] = useState(false)
  const cameraStateRef = useRef({
    position: new Vector3(...layout.initialViewpoint.position),
    targetPosition: new Vector3(...layout.initialViewpoint.position),
    yaw: layout.initialViewpoint.yaw,
    targetYaw: layout.initialViewpoint.yaw,
    pitch: layout.initialViewpoint.pitch ?? 0,
    targetPitch: layout.initialViewpoint.pitch ?? 0,
    fov: camera.fov,
    targetFov: camera.fov,
  })
  const pointerRef = useRef(null)
  const touchPointersRef = useRef(new Map())
  const pinchRef = useRef(null)
  const teleportRef = useRef(null)
  const reelRef = useRef(null)
  const reelTextureReadyIdsRef = useRef(new Set())
  const ignoreNextClickRef = useRef(false)
  const lastGazeIdRef = useRef(null)
  const gazeFrameCounterRef = useRef(0)

  const renderedActiveViewpointId = layout.viewpoints.some((viewpoint) => viewpoint.id === activeViewpointId)
    ? activeViewpointId
    : layout.initialViewpoint.id
  const activeViewpoint = layout.viewpoints.find(
    (viewpoint) => viewpoint.id === renderedActiveViewpointId,
  ) || layout.initialViewpoint
  const [activeViewX, activeViewY, activeViewZ] = activeViewpoint.position
  const activeViewPitch = activeViewpoint.pitch ?? 0

  const highQualityArtworkIds = useMemo(() => {
    if (reelMode) return new Set(layout.frames.map((frame) => frame.id))
    return new Set(activeViewpoint.artworkIds || [])
  }, [activeViewpoint, layout.frames, reelMode])

  useEffect(() => {
    if (teleportRef.current) return
    cameraStateRef.current.targetPosition.set(activeViewX, activeViewY, activeViewZ)
    cameraStateRef.current.targetPitch = activeViewPitch
  }, [activeViewX, activeViewY, activeViewZ, activeViewPitch])

  useEffect(() => {
    if (!reelMode) return
    const frameIds = new Set(layout.frames.map((frame) => frame.id))
    reelTextureReadyIdsRef.current = new Set(
      [...reelTextureReadyIdsRef.current].filter((id) => frameIds.has(id)),
    )
  }, [layout.frames, reelMode])

  const handleAspectLoaded = useCallback((id, width, height) => {
    setImageSizeMap((prev) => {
      const current = prev[id]
      const currentAspect = current ? current.width / current.height : 0
      const nextAspect = width / height
      if (Math.abs(currentAspect - nextAspect) < 0.001) return prev
      return { ...prev, [id]: { width, height } }
    })
  }, [])

  const handleTextureError = useCallback((id) => {
    setFailedIds((prev) => {
      const key = String(id)
      if (prev.has(key)) return prev
      const next = new Set(prev)
      next.add(key)
      return next
    })
  }, [])

  const handleTextureReady = useCallback((id, { highQuality } = {}) => {
    if (!highQuality) return
    reelTextureReadyIdsRef.current.add(String(id))
  }, [])

  const teleportTo = useCallback((viewpoint) => {
    if (teleportRef.current) return
    onInteract?.()
    const state = cameraStateRef.current
    teleportRef.current = {
      elapsed: 0,
      duration: 0.85,
      fromPosition: state.position.clone(),
      toPosition: new Vector3(...viewpoint.position),
      fromYaw: state.yaw,
      yawDelta: shortestYawDelta(state.yaw, viewpoint.yaw),
      fromPitch: state.pitch,
      pitchDelta: (viewpoint.pitch ?? 0) - state.pitch,
    }
    setIsTeleporting(true)
    setActiveViewpointId(viewpoint.id)
  }, [onInteract])

  const handleArtworkSelect = useCallback((artwork) => {
    if (teleportRef.current) return
    onInteract?.()
    const artworkId = String(artwork.id)
    const targetViewpoint = layout.viewpoints.find(
      (viewpoint) => viewpoint.artworkIds?.includes(artworkId),
    )

    if (targetViewpoint && targetViewpoint.id !== renderedActiveViewpointId) {
      teleportTo(targetViewpoint)
      return
    }

    onOpenArtwork?.(artwork)
  }, [layout.viewpoints, onOpenArtwork, renderedActiveViewpointId, teleportTo, onInteract])

  const navigateBy = useCallback((offset) => {
    if (teleportRef.current || !layout.viewpoints.length) return
    const currentIndex = layout.viewpoints.findIndex((viewpoint) => viewpoint.id === renderedActiveViewpointId)
    const startIndex = currentIndex >= 0 ? currentIndex : 0
    const nextIndex = (startIndex + offset + layout.viewpoints.length) % layout.viewpoints.length
    teleportTo(layout.viewpoints[nextIndex])
  }, [layout.viewpoints, renderedActiveViewpointId, teleportTo])

  const waitForReelTextures = useCallback((timeoutMs = 8000) => new Promise((resolve) => {
    if (!reelMode) {
      resolve({ ready: true })
      return
    }
    const startedAt = Date.now()
    const check = () => {
      const frameIds = layout.frames.map((frame) => frame.id)
      const readyCount = frameIds.filter((id) => reelTextureReadyIdsRef.current.has(id)).length
      if (readyCount >= frameIds.length || Date.now() - startedAt >= timeoutMs) {
        resolve({ ready: readyCount >= frameIds.length, readyCount, total: frameIds.length })
        return
      }
      window.setTimeout(check, 100)
    }
    check()
  }), [layout.frames, reelMode])

  const startReel = useCallback(({
    seconds = 14,
    fps = REEL_DEFAULT_FPS,
    videoBitsPerSecond = REEL_DEFAULT_BITRATE,
    textureTimeoutMs = 8000,
  } = {}) => new Promise((resolve) => {
    teleportRef.current = null
    const spline = buildReelSpline(layout)
    if (!spline.n) {
      resolve({ ok: false, reason: 'empty-path' })
      return
    }

    waitForReelTextures(textureTimeoutMs).then((textureWait) => {
      let recorder = null
      const chunks = []
      try {
        const stream = gl.domElement.captureStream(fps)
        recorder = new MediaRecorder(stream, {
          mimeType: pickReelMimeType(),
          videoBitsPerSecond,
        })
        recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: chunks[0]?.type || 'video/webm' })
          downloadBlob(blob, `artoir-reel-${Date.now()}.webm`)
          resolve({ ok: true, bytes: blob.size, textureWait })
        }
        recorder.start()
      } catch (err) {
        console.error('[reel] recording unavailable:', err)
        recorder = null
      }

      reelRef.current = {
        mode: 'realtime',
        elapsed: 0,
        duration: Math.max(1, seconds),
        fps,
        spline,
        recorder,
        resolve,
        textureWait,
      }
    })
  }), [layout, gl, waitForReelTextures])

  const beginReelCapture = useCallback(() => {
    teleportRef.current = null
    const spline = buildReelSpline(layout)
    if (!spline.n) return { ok: false, reason: 'empty-path' }
    reelRef.current = { mode: 'seek', spline, progress: 0 }
    return { ok: true, segments: spline.n }
  }, [layout])

  const seekReel = useCallback((progress) => {
    if (reelRef.current?.mode === 'seek') reelRef.current.progress = progress
  }, [])

  const endReelCapture = useCallback(() => { reelRef.current = null }, [])

  useImperativeHandle(ref, () => ({
    previous: () => navigateBy(-1),
    next: () => navigateBy(1),
    startReel,
    beginReelCapture,
    seekReel,
    endReelCapture,
    reelSupported: typeof MediaRecorder !== 'undefined',
  }), [navigateBy, startReel, beginReelCapture, seekReel, endReelCapture])

  useEffect(() => {
    const dom = gl.domElement
    const touchPointers = touchPointersRef.current

    const onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      onInteract?.()

      if (e.pointerType === 'touch') {
        touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
        dom.setPointerCapture?.(e.pointerId)
        if (touchPointers.size >= 2) {
          const [first, second] = [...touchPointers.values()]
          pinchRef.current = {
            distance: Math.hypot(second.x - first.x, second.y - first.y),
            fov: cameraStateRef.current.targetFov,
          }
          pointerRef.current = null
          return
        }
      }

      if (!e.isPrimary) return
      pointerRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
      }
      dom.setPointerCapture?.(e.pointerId)
    }

    const onPointerMove = (e) => {
      if (e.pointerType === 'touch' && touchPointers.has(e.pointerId)) {
        touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (pinchRef.current && touchPointers.size >= 2) {
          e.preventDefault()
          const [first, second] = [...touchPointers.values()]
          const distance = Math.hypot(second.x - first.x, second.y - first.y)
          const ratio = distance / Math.max(1, pinchRef.current.distance)
          cameraStateRef.current.targetFov = MathUtils.clamp(
            pinchRef.current.fov / Math.max(0.1, ratio),
            MIN_FOV,
            MAX_FOV,
          )
          return
        }
      }

      const pointer = pointerRef.current
      if (!pointer || pointer.id !== e.pointerId) return
      const dx = e.clientX - pointer.lastX
      const dy = e.clientY - pointer.lastY
      const total = Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY)
      if (total > DRAG_THRESHOLD) pointer.moved = true
      pointer.lastX = e.clientX
      pointer.lastY = e.clientY
      const state = cameraStateRef.current
      state.targetYaw += dx * LOOK_SENSITIVITY
      state.targetPitch = MathUtils.clamp(state.targetPitch + dy * LOOK_SENSITIVITY, -PITCH_LIMIT, PITCH_LIMIT)
    }

    const onPointerUp = (e) => {
      if (e.pointerType === 'touch') {
        touchPointers.delete(e.pointerId)
        if (pinchRef.current) {
          pinchRef.current = null
          pointerRef.current = null
          ignoreNextClickRef.current = true
          window.setTimeout(() => { ignoreNextClickRef.current = false }, 0)
          return
        }
      }

      const pointer = pointerRef.current
      if (!pointer || pointer.id !== e.pointerId) return
      if (pointer.moved) {
        ignoreNextClickRef.current = true
        window.setTimeout(() => { ignoreNextClickRef.current = false }, 0)
      }
      pointerRef.current = null
    }

    const onWheel = (e) => {
      e.preventDefault()
      onInteract?.()
      const state = cameraStateRef.current
      const sensitivity = e.ctrlKey ? 0.12 : WHEEL_ZOOM_SENSITIVITY
      state.targetFov = MathUtils.clamp(
        state.targetFov + e.deltaY * sensitivity,
        MIN_FOV,
        MAX_FOV,
      )
    }

    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointercancel', onPointerUp)
    dom.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerup', onPointerUp)
      dom.removeEventListener('pointercancel', onPointerUp)
      dom.removeEventListener('wheel', onWheel)
      touchPointers.clear()
      pinchRef.current = null
    }
  }, [gl, onInteract])

  useFrame((_, delta) => {
    const state = cameraStateRef.current
    const reel = reelRef.current
    if (reel) {
      if (reel.mode === 'seek') {
        sampleReelPose(reel.spline, reel.progress, state)
      } else {
        reel.elapsed += delta
        const progress = Math.min(1, reel.elapsed / reel.duration)
        sampleReelPose(reel.spline, progress, state)
        if (progress >= 1) {
          reelRef.current = null
          if (reel.recorder && reel.recorder.state !== 'inactive') {
            reel.recorder.stop()
          } else {
            reel.resolve?.({ ok: false, reason: 'no-recorder' })
          }
        }
      }
      state.targetPosition.copy(state.position)
      state.targetYaw = state.yaw
      state.targetPitch = state.pitch
      camera.position.copy(state.position)
      camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ')
      return
    }

    const teleport = teleportRef.current
    if (teleport) {
      teleport.elapsed += delta
      const t = Math.min(1, teleport.elapsed / teleport.duration)
      const eased = easeOutCubic(t)
      state.position.lerpVectors(teleport.fromPosition, teleport.toPosition, eased)
      state.targetPosition.copy(state.position)
      state.yaw = teleport.fromYaw + teleport.yawDelta * eased
      state.targetYaw = state.yaw
      state.pitch = teleport.fromPitch + teleport.pitchDelta * eased
      state.targetPitch = state.pitch
      if (t >= 1) {
        teleportRef.current = null
        setIsTeleporting(false)
      }
    } else {
      state.position.lerp(state.targetPosition, 1 - Math.exp(-10 * delta))
      state.yaw += shortestYawDelta(state.yaw, state.targetYaw) * (1 - Math.exp(-12 * delta))
      state.pitch += (state.targetPitch - state.pitch) * (1 - Math.exp(-12 * delta))
    }

    state.fov += (state.targetFov - state.fov) * (1 - Math.exp(-12 * delta))
    camera.position.copy(state.position)
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ')
    if (Math.abs(camera.fov - state.fov) > 0.001) {
      const focalLength = (0.5 * camera.getFilmHeight())
        / Math.tan(MathUtils.degToRad(state.fov * 0.5))
      camera.setFocalLength(focalLength)
    }

    // 視線中央に最も近い作品を判定し、キャプションプレートへ通知（8フレームごとに間引き）
    if (!reelMode && onGazeArtworkChange && layout.frames.length > 0) {
      gazeFrameCounterRef.current += 1
      if (gazeFrameCounterRef.current % 8 === 0) {
        camera.getWorldDirection(_camDir)
        let bestFrame = null
        let bestScore = 0.72
        for (const frame of layout.frames) {
          _framePos.set(frame.position[0], frame.position[1], frame.position[2])
          _toFrame.subVectors(_framePos, camera.position)
          const dist = _toFrame.length()
          if (dist < 0.2) continue
          _toFrame.divideScalar(dist)
          const dot = _camDir.dot(_toFrame)
          // 正面一致度と近さでスコアリング
          const score = dot - dist * 0.015
          if (dot > 0.78 && score > bestScore) {
            bestScore = score
            bestFrame = frame
          }
        }
        const nextId = bestFrame ? String(bestFrame.artwork.id) : null
        if (nextId !== lastGazeIdRef.current) {
          lastGazeIdRef.current = nextId
          onGazeArtworkChange(bestFrame ? bestFrame.artwork : null)
        }
      }
    }
  })

  return (
    <>
      <color attach="background" args={[theme.bgColor]} />
      <ambientLight intensity={theme.ambientIntensity} />
      <directionalLight position={[0, layout.room.height, 2]} intensity={theme.spotIntensity} color={theme.spotColor} />
      <directionalLight position={[0, layout.room.height - 0.5, -2]} intensity={theme.spotIntensity * 0.55} color={theme.spotColor} />
      <RoomShell room={layout.room} theme={theme} />
      {layout.frames.map((frame) => (
        <ArtworkFrame
          key={frame.id}
          frame={frame}
          theme={theme}
          highQuality={highQualityArtworkIds.has(frame.id)}
          onOpenArtwork={handleArtworkSelect}
          onAspectLoaded={handleAspectLoaded}
          onTextureError={handleTextureError}
          onTextureReady={handleTextureReady}
          ignoreNextClickRef={ignoreNextClickRef}
        />
      ))}
    </>
  )
})

export default GalleryScene
