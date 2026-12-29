import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import ArtworkMedia from './ArtworkMedia'
import { getModalImageUrl, getWallThumbnailUrl, preloadImageUrl } from '../lib/imageUrl'
import { usePhotoWallLayout } from '../lib/usePhotoWallLayout'
import { useImageNaturalSizes } from '../lib/useImageNaturalSizes'
import FavoriteButton from './FavoriteButton'
import TrueScaleGallery from './TrueScaleGallery'
import { formatDimensionsCm } from '../lib/artworkMeta'
import { T } from '../lib/tokens'

const FALLBACK_SIZE = { width: 1000, height: 1000 }

function columnsForWidth(width, layout) {
  if (width < 640) return layout === 'grid' ? 2 : 3
  if (width < 1024) return layout === 'grid' ? 3 : 4
  return layout === 'grid' ? 4 : 6
}

export default function ExhibitionArtworkGallery({ artworks, onOpenArtwork, layout = 'grid', showCaptions = true }) {
  const wrapRef = useRef(null)
  const [containerWidth, setContainerWidth] = useState(0)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined
    const update = () => setContainerWidth(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [layout])

  const gap = containerWidth && containerWidth < 640 ? 10 : 18
  const columns = columnsForWidth(containerWidth || 1024, layout)
  const columnWidth = containerWidth > 0 ? (containerWidth - gap * (columns - 1)) / columns : 0
  const rowHeight = columnWidth > 0 ? columnWidth : 160

  const items = useMemo(() => artworks.filter((a) => a.image_url), [artworks])

  const sources = useMemo(
    () => items.map((a) => ({ id: String(a.id), url: getWallThumbnailUrl(a.image_url) })),
    [items],
  )
  const sizes = useImageNaturalSizes(sources)

  const photos = useMemo(
    () => items.map((a) => {
      const measured = sizes.get(String(a.id))
      return { id: String(a.id), width: measured?.width ?? FALLBACK_SIZE.width, height: measured?.height ?? FALLBACK_SIZE.height }
    }),
    [items, sizes],
  )

  const artworkById = useMemo(() => {
    const map = new Map()
    for (const a of items) map.set(String(a.id), a)
    return map
  }, [items])

  const { items: layoutItems } = usePhotoWallLayout(photos, columns)

  const [revealedId, setRevealedId] = useState(null)
  const longPressTimer = useRef(null)
  const suppressClickRef = useRef(false)
  const pointerStartRef = useRef(null)

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    pointerStartRef.current = null
  }

  const handlePointerDown = (e, id) => {
    if (e.target.closest('.ui-artwork-wall-fav')) return
    setRevealedId((cur) => (cur === id ? cur : null))
    cancelLongPress()
    pointerStartRef.current = { x: e.clientX, y: e.clientY }
    longPressTimer.current = setTimeout(() => {
      suppressClickRef.current = true
      setRevealedId(id)
    }, 450)
  }

  const handlePointerMove = (e) => {
    const start = pointerStartRef.current
    if (!start) return
    if (Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10) cancelLongPress()
  }

  const handleOpen = (artwork) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    setRevealedId(null)
    onOpenArtwork(artwork)
  }

  const renderTile = (artwork, index, spanStyle, fit = 'contain') => {
    const id = String(artwork.id)
    const label = artwork.title?.trim() || `作品 ${index + 1}`
    return (
      <div
        key={id}
        className={`ui-list-card ui-artwork-wall-card${revealedId === id ? ' is-revealed' : ''}`}
        style={{ ...spanStyle, minWidth: 0, minHeight: 0, borderRadius: 2 }}
        onPointerDown={(e) => handlePointerDown(e, id)}
        onPointerMove={handlePointerMove}
        onPointerUp={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button
          type="button"
          className="ui-artwork-wall-open"
          style={{ borderRadius: 2 }}
          onPointerEnter={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
          onFocus={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
          onClick={() => handleOpen(artwork)}
          aria-label={`${label}の詳細を見る`}
        >
          <ArtworkMedia
            src={getWallThumbnailUrl(artwork.image_url)}
            alt=""
            decorative
            loading="lazy"
            fillHeight
            fit={fit}
            wrapperStyle={{ borderRadius: 2, background: T.surfaceMuted, width: '100%', height: '100%' }}
            imageStyle={{ width: '100%', height: '100%', objectFit: fit, borderRadius: 2 }}
          />
        </button>
        <FavoriteButton
          targetType="artwork"
          targetId={artwork.id}
          kind="bookmark"
          appearance="icon"
          stopPropagation
          className="ui-artwork-wall-fav"
        />
      </div>
    )
  }

  if (items.length === 0) return null

  if (layout === 'scale') {
    return <TrueScaleGallery artworks={items} sizes={sizes} onOpenArtwork={onOpenArtwork} />
  }

  if (layout === 'grid') {
    return (
      <div ref={wrapRef} className="artoir-artwork-grid">
        {items.map((artwork, index) => {
          const id = String(artwork.id)
          const label = artwork.title?.trim() || `作品 ${index + 1}`
          const creatorNames = (artwork.creators || []).map((c) => c.profile?.display_name).filter(Boolean).join(' / ')
          const dimText = formatDimensionsCm(artwork)
          return (
            <div
              key={id}
              className={`artoir-artwork-card${revealedId === id ? ' is-revealed' : ''}`}
              onPointerDown={(e) => handlePointerDown(e, id)}
              onPointerMove={handlePointerMove}
              onPointerUp={cancelLongPress}
              onPointerCancel={cancelLongPress}
              onPointerLeave={cancelLongPress}
              onContextMenu={(e) => e.preventDefault()}
            >
              <div className="artoir-artwork-card-frame">
                <button
                  type="button"
                  className="artoir-artwork-card-open"
                  onPointerEnter={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
                  onFocus={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
                  onClick={() => handleOpen(artwork)}
                  aria-label={`${label}の詳細を見る`}
                >
                  <ArtworkMedia
                    src={getWallThumbnailUrl(artwork.image_url)}
                    alt=""
                    decorative
                    loading="lazy"
                    fillHeight
                    fit="contain"
                    wrapperStyle={{ borderRadius: 2, background: T.surfaceMuted, width: '100%', height: '100%' }}
                    imageStyle={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 2 }}
                  />
                </button>
                <FavoriteButton
                  targetType="artwork"
                  targetId={artwork.id}
                  kind="bookmark"
                  appearance="icon"
                  stopPropagation
                  className="ui-artwork-wall-fav"
                />
              </div>
              {showCaptions && (
                <div className="artoir-artwork-card-caption">
                  <div className="artoir-artwork-card-title">{label}</div>
                  {(creatorNames || dimText) && (
                    <div className="artoir-artwork-card-meta">
                      {[creatorNames, dimText].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      className="ui-photo-wall"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gridAutoRows: `${rowHeight}px`,
        gridAutoFlow: 'row dense',
        gap,
      }}
    >
      {layoutItems.map((item, index) => {
        const artwork = artworkById.get(item.id)
        if (!artwork) return null
        return renderTile(artwork, index, { gridColumn: `span ${item.spanX}`, gridRow: `span ${item.spanY}` })
      })}
    </div>
  )
}
