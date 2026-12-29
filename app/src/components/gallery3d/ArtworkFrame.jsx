import { useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture } from 'three'
import { useCursor } from '@react-three/drei'
import { getWallTextureHighResolutionUrl, getWallTextureUrl } from '../../lib/imageUrl'

let sharedShadowTexture = null
let sharedSpotWashTexture = null

function getSoftShadowTexture() {
  if (sharedShadowTexture) return sharedShadowTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(128, 134, 48, 128, 134, 124)
  grad.addColorStop(0, 'rgba(18, 15, 12, 0.34)')
  grad.addColorStop(0.65, 'rgba(18, 15, 12, 0.14)')
  grad.addColorStop(1, 'rgba(18, 15, 12, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)
  const tex = new CanvasTexture(canvas)
  tex.needsUpdate = true
  sharedShadowTexture = tex
  return tex
}

function getSpotWashTexture() {
  if (sharedSpotWashTexture) return sharedSpotWashTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 384
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(128, 86, 12, 128, 175, 165)
  grad.addColorStop(0, 'rgba(255, 248, 234, 0.42)')
  grad.addColorStop(0.48, 'rgba(255, 246, 228, 0.15)')
  grad.addColorStop(1, 'rgba(255, 246, 228, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 384)
  const tex = new CanvasTexture(canvas)
  tex.needsUpdate = true
  sharedSpotWashTexture = tex
  return tex
}

export default function ArtworkFrame({
  frame,
  highQuality,
  theme,
  onOpenArtwork,
  onAspectLoaded,
  onTextureError,
  onTextureReady,
  ignoreNextClickRef,
}) {
  const { artwork, imageWidth, imageHeight, depth = 0.024, position, rotation } = frame
  const [texture, setTexture] = useState(null)
  const [hovered, setHovered] = useState(false)
  const imageMaterialRef = useRef(null)
  const currentTextureRef = useRef(null)
  const retiredTexturesRef = useRef(new Set())
  useCursor(hovered)

  const shadowTex = useMemo(() => getSoftShadowTexture(), [])
  const spotWashTex = useMemo(() => getSpotWashTexture(), [])

  useEffect(() => {
    let cancelled = false
    const url = highQuality
      ? getWallTextureHighResolutionUrl(artwork.image_url)
      : getWallTextureUrl(artwork.image_url)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.src = url
    img
      .decode()
      .then(() => {
        if (cancelled) return
        if (img.naturalWidth && img.naturalHeight) {
          onAspectLoaded?.(artwork.id, img.naturalWidth, img.naturalHeight)
        }
        const nextTexture = new Texture(img)
        nextTexture.colorSpace = SRGBColorSpace
        nextTexture.anisotropy = 16
        nextTexture.generateMipmaps = true
        nextTexture.minFilter = LinearMipmapLinearFilter
        nextTexture.magFilter = LinearFilter

        const previousTexture = currentTextureRef.current
        if (previousTexture) retiredTexturesRef.current.add(previousTexture)

        nextTexture.onUpdate = () => {
          nextTexture.onUpdate = null
          retiredTexturesRef.current.forEach((retiredTexture) => retiredTexture.dispose())
          retiredTexturesRef.current.clear()
        }
        nextTexture.needsUpdate = true
        currentTextureRef.current = nextTexture
        setTexture(nextTexture)
        onTextureReady?.(artwork.id, { highQuality })
      })
      .catch(() => {
        if (cancelled) return
        console.warn(`3D gallery: artwork texture failed to decode: ${url}`)
        if (!currentTextureRef.current) {
          setTexture(null)
          onTextureError?.(artwork.id)
        }
      })

    return () => {
      cancelled = true
      img.src = ''
    }
  }, [artwork.id, artwork.image_url, highQuality, onAspectLoaded, onTextureError, onTextureReady])

  useEffect(() => () => {
    currentTextureRef.current?.dispose()
    currentTextureRef.current = null
    retiredTexturesRef.current.forEach((retiredTexture) => retiredTexture.dispose())
    retiredTexturesRef.current.clear()
  }, [])

  useEffect(() => {
    const material = imageMaterialRef.current
    if (!material) return
    material.needsUpdate = true
  }, [texture])

  const frameDepth = Math.max(0.016, Math.min(0.05, depth))
  const frameBorderColor = theme?.frameBorder || '#A99F90'
  const spotOpacity = theme?.id === 'dark_gallery' ? 0.65 : theme?.id === 'white_cube' ? 0.25 : 0.36
  const shadowOpacity = theme?.id === 'dark_gallery' ? 0.58 : 0.42

  return (
    <group
      position={position}
      rotation={rotation}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(e) => {
        e.stopPropagation()
        if (ignoreNextClickRef?.current) return
        onOpenArtwork?.(artwork)
      }}
    >
      {/* 天井からの柔らかなスポットライト光輪（壁面ウォッシュ） */}
      <mesh position={[0, imageHeight * 0.28, -0.008]}>
        <planeGeometry args={[imageWidth * 1.95, imageHeight * 2.15]} />
        <meshBasicMaterial
          map={spotWashTex}
          transparent
          opacity={spotOpacity}
          depthWrite={false}
        />
      </mesh>

      {/* 壁面へ落ちる微細なドロップシャドウ（壁からの浮き 1.5〜3cm の陰影） */}
      <mesh position={[0.012, -0.022, -0.004]}>
        <planeGeometry args={[imageWidth + 0.14, imageHeight + 0.14]} />
        <meshBasicMaterial
          map={shadowTex}
          transparent
          opacity={shadowOpacity}
          depthWrite={false}
        />
      </mesh>

      {/* 額装・キャンバス側面（厚み表現） */}
      <mesh position={[0, 0, frameDepth / 2]}>
        <boxGeometry args={[imageWidth + 0.018, imageHeight + 0.018, frameDepth]} />
        <meshStandardMaterial color={frameBorderColor} roughness={0.85} metalness={0.04} />
      </mesh>

      {/* 作品本体 */}
      <mesh position={[0, 0, frameDepth + 0.002]}>
        <planeGeometry args={[imageWidth, imageHeight]} />
        <meshBasicMaterial
          ref={imageMaterialRef}
          map={texture || null}
          color={texture ? '#ffffff' : '#efe9df'}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
