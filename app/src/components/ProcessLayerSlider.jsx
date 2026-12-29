import { useCallback, useRef, useState } from 'react'
import { getModalImageUrl } from '../lib/imageUrl'

/**
 * 制作過程スライダー（ProcessLayerSlider）。
 * 完成作と下絵・途中経過・臨書原本などを同位置で比較する。
 * - 透過フェードモード（opacity）: 下部スライダー 0%〜100% で滑らかに重ね合わせ
 * - カーテン分割モード（wipe）: 縦のドラッグハンドルでビフォー／アフター比較
 * - 複数レイヤー時はタイムラインドットでステップ切替
 */
export default function ProcessLayerSlider({ artwork, layers, width, height, dark = false }) {
  const [compareMode, setCompareMode] = useState('wipe') // 'wipe' | 'opacity'
  const [layerIdx, setLayerIdx] = useState(0)
  const [blend, setBlend] = useState(50) // 0..100
  const stageRef = useRef(null)
  const draggingRef = useRef(false)

  const activeLayer = layers[Math.min(layerIdx, Math.max(0, layers.length - 1))] || layers[0]

  const updateWipeFromClientX = useCallback((clientX) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const ratio = ((clientX - rect.left) / rect.width) * 100
    setBlend(Math.max(0, Math.min(100, Math.round(ratio * 10) / 10)))
  }, [])

  if (!activeLayer) return null

  const align = activeLayer.alignment || { offsetX: 0, offsetY: 0, scale: 1 }
  const layerTransform = `translate(${align.offsetX * 100}%, ${align.offsetY * 100}%) scale(${align.scale})`
  const baseSrc = getModalImageUrl(artwork.image_url)
  const layerSrc = getModalImageUrl(activeLayer.imageUrl)

  return (
    <div
      className={`artoir-process-wrap ${dark ? 'is-dark' : ''}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        ref={stageRef}
        className={`artoir-process-stage ${compareMode === 'wipe' ? 'is-wipe' : ''}`}
        style={{ width, height }}
        onPointerDown={(e) => {
          if (compareMode !== 'wipe') return
          e.stopPropagation()
          draggingRef.current = true
          e.currentTarget.setPointerCapture?.(e.pointerId)
          updateWipeFromClientX(e.clientX)
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || compareMode !== 'wipe') return
          e.stopPropagation()
          updateWipeFromClientX(e.clientX)
        }}
        onPointerUp={() => { draggingRef.current = false }}
        onPointerCancel={() => { draggingRef.current = false }}
      >
        {/* 下層: 完成作 */}
        <img
          src={baseSrc}
          alt={artwork.title || '完成作'}
          draggable={false}
          className="artoir-process-img artoir-process-img--base"
        />

        {/* 上層: 比較レイヤー */}
        <div
          className="artoir-process-overlay"
          style={
            compareMode === 'wipe'
              ? { clipPath: `inset(0 ${100 - blend}% 0 0)` }
              : { opacity: blend / 100 }
          }
        >
          <img
            src={layerSrc}
            alt={activeLayer.label}
            draggable={false}
            className="artoir-process-img"
            style={{ transform: layerTransform }}
          />
        </div>

        {/* カーテン分割ハンドル */}
        {compareMode === 'wipe' && (
          <div className="artoir-process-divider" style={{ left: `${blend}%` }} aria-hidden="true">
            <div className="artoir-process-handle">
              <span />
              <span />
            </div>
          </div>
        )}

        <div className="artoir-process-badge artoir-process-badge--left">{activeLayer.label}</div>
        <div className="artoir-process-badge artoir-process-badge--right">完成</div>
      </div>

      {/* コントロールバー */}
      <div className="artoir-process-controls">
        <div className="artoir-process-mode-pills" role="group" aria-label="比較モード">
          <button
            type="button"
            className={`artoir-process-mode-btn ${compareMode === 'wipe' ? 'is-active' : ''}`}
            onClick={() => setCompareMode('wipe')}
          >
            カーテン分割
          </button>
          <button
            type="button"
            className={`artoir-process-mode-btn ${compareMode === 'opacity' ? 'is-active' : ''}`}
            onClick={() => setCompareMode('opacity')}
          >
            透過フェード
          </button>
        </div>

        <label className="artoir-process-slider-row">
          <span className="artoir-process-slider-label">
            {compareMode === 'wipe' ? '分割位置' : '比較レイヤー透過'}
          </span>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={Math.round(blend)}
            onChange={(e) => setBlend(Number(e.target.value))}
            aria-label={compareMode === 'wipe' ? 'カーテン分割位置' : '透過度'}
          />
          <span className="artoir-process-slider-val">{Math.round(blend)}%</span>
        </label>

        {layers.length > 1 && (
          <div className="artoir-process-timeline" role="tablist" aria-label="制作ステップ">
            {layers.map((layer, idx) => (
              <button
                key={layer.id}
                type="button"
                role="tab"
                aria-selected={idx === layerIdx}
                className={`artoir-process-dot ${idx === layerIdx ? 'is-active' : ''}`}
                onClick={() => setLayerIdx(idx)}
              >
                <span className="artoir-process-dot-bullet" aria-hidden="true" />
                <span>{layer.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
