import { useMemo, useState } from 'react'
import { getModalImageUrl, getWallThumbnailUrl, preloadImageUrl } from '../lib/imageUrl'
import { DEFAULT_EYE_HEIGHT_CM, formatDimensionsCm, getArtworkDimensionsCm } from '../lib/artworkMeta'
import FavoriteButton from './FavoriteButton'

const WALL_HEIGHT_CM = 280
const FLOOR_CM = 0

/**
 * 実寸比ビュー（True-Scale View）。
 * 全作品を共通係数 pxPerCm（デフォルト 1.8px/cm、スライダーで拡大縮小可）でレンダリングし、
 * 同一の水平中心線（目線高さ 150cm ライン）に揃えて並べる。
 * 寸法未登録の作品は標準サイズでフォールバック表示しつつ右下に「寸法未設定」ラベルを表示。
 */
export default function TrueScaleGallery({ artworks, sizes, onOpenArtwork }) {
  const [pxPerCm, setPxPerCm] = useState(1.8)
  const [showSilhouette, setShowSilhouette] = useState(true)

  const items = useMemo(() => {
    return artworks
      .filter((a) => a.image_url)
      .map((artwork) => {
        const measured = sizes?.get(String(artwork.id))
        const aspect = measured?.width && measured?.height
          ? measured.width / measured.height
          : (artwork.image_width && artwork.image_height ? artwork.image_width / artwork.image_height : 0.8)
        const dim = getArtworkDimensionsCm(artwork, aspect)
        return { artwork, dim }
      })
  }, [artworks, sizes])

  if (items.length === 0) return null

  const maxHeightCm = Math.max(
    WALL_HEIGHT_CM,
    ...items.map(({ dim }) => Math.ceil(DEFAULT_EYE_HEIGHT_CM + dim.heightCm / 2 + 30)),
  )
  const stageHeightPx = Math.round(maxHeightCm * pxPerCm)
  const eyeLineFromBottomPx = Math.round(DEFAULT_EYE_HEIGHT_CM * pxPerCm)
  const humanHeightPx = Math.round(170 * pxPerCm)

  return (
    <div className="artoir-truescale-wrap">
      <div className="artoir-truescale-toolbar">
        <div className="artoir-truescale-meta">
          <span>目線基準線 {DEFAULT_EYE_HEIGHT_CM} cm</span>
          <span aria-hidden="true">·</span>
          <span>1 cm = {pxPerCm.toFixed(1)} px</span>
        </div>
        <div className="artoir-truescale-controls">
          <label className="artoir-truescale-zoom">
            <span>縮尺</span>
            <input
              type="range"
              min="0.8"
              max="3.2"
              step="0.1"
              value={pxPerCm}
              onChange={(e) => setPxPerCm(Number(e.target.value))}
              aria-label="実寸比の縮尺"
            />
          </label>
          <button
            type="button"
            className={`artoir-chip-toggle ${showSilhouette ? 'is-active' : ''}`}
            onClick={() => setShowSilhouette((v) => !v)}
          >
            170cm 人影
          </button>
        </div>
      </div>

      <div className="artoir-truescale-scroller">
        <div className="artoir-truescale-wall" style={{ height: stageHeightPx }}>
          {/* 高さ目盛り */}
          <div className="artoir-truescale-ruler" aria-hidden="true">
            {[0, 100, 150, 200, 250].filter((cm) => cm <= maxHeightCm).map((cm) => (
              <span
                key={cm}
                className={`artoir-truescale-tick ${cm === DEFAULT_EYE_HEIGHT_CM ? 'is-eye' : ''}`}
                style={{ bottom: `${Math.round(cm * pxPerCm)}px` }}
              >
                {cm}cm
              </span>
            ))}
          </div>

          {/* 目線150cm水平ライン */}
          <div
            className="artoir-truescale-eyeline"
            style={{ bottom: `${eyeLineFromBottomPx}px` }}
            aria-hidden="true"
          />

          {/* 170cm 鑑賞者シルエット */}
          {showSilhouette && (
            <div
              className="artoir-truescale-human"
              style={{ height: `${humanHeightPx}px`, bottom: `${FLOOR_CM}px` }}
              aria-hidden="true"
              title="身長 170cm の目安"
            >
              <svg viewBox="0 0 64 170" preserveAspectRatio="xMidYMax meet">
                <circle cx="32" cy="14" r="11" />
                <path d="M18 33c0-5 6-8 14-8s14 3 14 8l4 42c0 4-3 6-6 6h-3l-2 82c0 4-3 7-7 7h-2c-3 0-5-2-6-6l-2-42-2 42c-1 4-3 6-6 6h-2c-4 0-7-3-7-7l-2-82h-3c-3 0-6-2-6-6l4-42Z" />
              </svg>
              <span>170cm</span>
            </div>
          )}

          {/* 作品群（すべて目線150cm中心揃え） */}
          <div className="artoir-truescale-row">
            {items.map(({ artwork, dim }, index) => {
              const wPx = Math.max(18, Math.round(dim.widthCm * pxPerCm))
              const hPx = Math.max(18, Math.round(dim.heightCm * pxPerCm))
              const bottomPx = Math.max(8, Math.round(eyeLineFromBottomPx - hPx / 2))
              const label = artwork.title?.trim() || `作品 ${index + 1}`
              const dimText = formatDimensionsCm(artwork)

              return (
                <div
                  key={artwork.id}
                  className="artoir-truescale-slot"
                  style={{ width: `${Math.max(wPx, 64)}px`, height: `${stageHeightPx}px` }}
                >
                  <div
                    className="artoir-truescale-frame"
                    style={{
                      width: `${wPx}px`,
                      height: `${hPx}px`,
                      bottom: `${bottomPx}px`,
                    }}
                  >
                    <button
                      type="button"
                      className="artoir-truescale-open"
                      onPointerEnter={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
                      onClick={() => onOpenArtwork(artwork)}
                      aria-label={`${label}の詳細を見る`}
                    >
                      <img
                        src={getWallThumbnailUrl(artwork.image_url)}
                        alt={label}
                        loading="lazy"
                        className="artoir-truescale-img"
                      />
                    </button>
                    {dim.isEstimated && (
                      <span className="artoir-truescale-unregistered">寸法未設定</span>
                    )}
                    <FavoriteButton
                      targetType="artwork"
                      targetId={artwork.id}
                      kind="bookmark"
                      appearance="icon"
                      stopPropagation
                      className="artoir-truescale-fav"
                    />
                  </div>
                  <div className="artoir-truescale-caption">
                    <div className="artoir-truescale-caption-title">{label}</div>
                    <div className="artoir-truescale-caption-dim">
                      {dimText || `約 ${dim.heightCm} × ${dim.widthCm} cm`}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* 巾木＋床ライン */}
          <div className="artoir-truescale-floor" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
