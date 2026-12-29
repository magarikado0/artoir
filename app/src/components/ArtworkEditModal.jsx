import { useEffect, useState } from 'react'
import ArtworkImageAdjuster from './ArtworkImageAdjuster'
import ArtworkMedia from './ArtworkMedia'
import ProcessLayerManager from './ProcessLayerManager'
import GazeHeatmapOverlay from './GazeHeatmapOverlay'
import { T } from '../lib/tokens'
import { normalizeProcessLayers, normalizeWallBackdrop, WALL_BACKDROP_LIST } from '../lib/artworkMeta'
import { fetchArtworkAttentionGrid } from '../lib/attention'

export default function ArtworkEditModal(props) {
  if (!props.artwork) return null
  return <ArtworkEditModalInner key={props.artwork.id} {...props} />
}

function ArtworkEditModalInner({
  artwork,
  title,
  description,
  saving,
  deleting = false,
  error,
  children,
  onTitleChange,
  onDescriptionChange,
  onSave,
  onDelete,
  onClose,
}) {
  const [adjusting, setAdjusting] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [pendingImageBlob, setPendingImageBlob] = useState(null)
  const [pendingImagePreviewUrl, setPendingImagePreviewUrl] = useState('')

  // 拡張メタデータ（実寸cm・制作年・技法・釈文・壁色・制作過程レイヤー・公開設定）
  const [widthCm, setWidthCm] = useState(() => artwork?.width_cm ?? '')
  const [heightCm, setHeightCm] = useState(() => artwork?.height_cm ?? '')
  const [depthCm, setDepthCm] = useState(() => artwork?.depth_cm ?? '')
  const [year, setYear] = useState(() => artwork?.year ?? '')
  const [medium, setMedium] = useState(() => artwork?.medium ?? '')
  const [transcription, setTranscription] = useState(() => artwork?.transcription ?? '')
  const [defaultBackdrop, setDefaultBackdrop] = useState(() => normalizeWallBackdrop(artwork?.default_backdrop || 'washi'))
  const [allowCuration, setAllowCuration] = useState(() => artwork?.allow_curation !== false)
  const [showPublicAttention, setShowPublicAttention] = useState(() => Boolean(artwork?.show_public_attention))
  const [processLayers, setProcessLayers] = useState(() => normalizeProcessLayers(artwork))
  const [showStudioAttention, setShowStudioAttention] = useState(false)
  const [attentionGrid, setAttentionGrid] = useState(null)

  useEffect(() => {
    if (!showStudioAttention || !artwork?.id) return undefined
    let cancelled = false
    fetchArtworkAttentionGrid(artwork.id).then((grid) => {
      if (!cancelled) setAttentionGrid(grid)
    })
    return () => { cancelled = true }
  }, [showStudioAttention, artwork?.id])

  useEffect(() => {
    if (!pendingImagePreviewUrl) return undefined
    return () => URL.revokeObjectURL(pendingImagePreviewUrl)
  }, [pendingImagePreviewUrl])

  if (!artwork) return null

  const disabled = saving || deleting || imageBusy
  const previewUrl = pendingImagePreviewUrl || artwork.image_url

  function buildMetaUpdates() {
    const numOrNull = (val) => {
      if (val === '' || val == null) return null
      const n = Number(val)
      return Number.isFinite(n) && n > 0 ? n : null
    }
    return {
      width_cm: numOrNull(widthCm),
      height_cm: numOrNull(heightCm),
      depth_cm: numOrNull(depthCm),
      year: String(year || '').trim() || null,
      medium: String(medium || '').trim() || null,
      transcription: String(transcription || '').trim() || null,
      default_backdrop: defaultBackdrop,
      allow_curation: Boolean(allowCuration),
      show_public_attention: Boolean(showPublicAttention),
      process_layers: processLayers,
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="artwork-edit-title" className="ui-artwork-create-modal">
      <div className="ui-app-card ui-artwork-edit-card">
        <div style={{ padding: '18px 20px 16px', borderBottom: `1px solid ${T.lineSoft}`, display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <div>
            <div id="artwork-edit-title" className="ui-screen-title" style={{ fontSize: 22, marginTop: 4 }}>作品を編集</div>
          </div>
          <button onClick={onClose} disabled={disabled} className="ui-modal-close" type="button">
            ×
          </button>
        </div>

        <div className={`ui-artwork-create-layout ${adjusting ? 'is-crop-step' : ''}`}>
          {adjusting ? (
            <ArtworkImageAdjuster
              sourceUrl={previewUrl}
              sourceType="image/jpeg"
              disabled={saving || deleting}
              confirmLabel="画像を反映"
              confirmingLabel="反映中…"
              onBusyChange={setImageBusy}
              onConfirm={(croppedBlob) => {
                setPendingImageBlob(croppedBlob)
                setPendingImagePreviewUrl(URL.createObjectURL(croppedBlob))
                setAdjusting(false)
              }}
              secondaryAction={
                <button type="button" onClick={() => setAdjusting(false)} disabled={disabled} className="ui-btn ui-btn--ghost">
                  戻る
                </button>
              }
            />
          ) : (
            <>
              <div style={{ minWidth: 0 }}>
                <div className="ui-artwork-confirmed-preview" style={{ position: 'relative' }}>
                  <ArtworkMedia
                    src={previewUrl}
                    alt=""
                    decorative
                    loading="eager"
                    fit="contain"
                    fillHeight
                    wrapperStyle={{ width: '100%', height: '100%', borderRadius: 4, background: 'transparent' }}
                    imageStyle={{ borderRadius: 4, objectFit: 'contain' }}
                  />
                  <GazeHeatmapOverlay
                    grid={attentionGrid}
                    width={320}
                    height={320}
                    visible={showStudioAttention}
                  />
                </div>
                {pendingImageBlob && (
                  <div className="ui-field-help" style={{ marginTop: 8 }}>
                    調整後の画像です。保存するとこの画像に更新されます。
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ui-artwork-adjust-button"
                    style={{ marginTop: 0, flex: 1 }}
                    disabled={disabled}
                    onClick={() => setAdjusting(true)}
                  >
                    画像を調整
                  </button>
                  <button
                    type="button"
                    className={`artoir-chip-toggle ${showStudioAttention ? 'is-active' : ''}`}
                    disabled={disabled}
                    onClick={() => setShowStudioAttention((v) => !v)}
                  >
                    視線の余韻を確認
                  </button>
                </div>
                {showStudioAttention && (
                  <div className="ui-field-help" style={{ marginTop: 6 }}>
                    {attentionGrid?.totalSessions > 0
                      ? `集計済み: ${attentionGrid.totalSessions}回の拡大鑑賞`
                      : 'まだ視線データはありません'}
                  </div>
                )}
              </div>

              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="ui-input-wrap">
                  <input value={title} onChange={(e) => onTitleChange(e.target.value)} placeholder="作品名を入力" />
                </div>
                <div className="ui-input-wrap" data-multiline="true">
                  <textarea value={description} onChange={(e) => onDescriptionChange(e.target.value)} rows={3} placeholder="作家コメント・説明文" />
                </div>

                {/* 実寸寸法 (cm) */}
                <div className="artoir-meta-grid-3">
                  <label className="artoir-field">
                    <span>高さ H (cm)</span>
                    <input type="number" min="1" step="0.5" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="例: 135" />
                  </label>
                  <label className="artoir-field">
                    <span>幅 W (cm)</span>
                    <input type="number" min="1" step="0.5" value={widthCm} onChange={(e) => setWidthCm(e.target.value)} placeholder="例: 70" />
                  </label>
                  <label className="artoir-field">
                    <span>厚み D (cm)</span>
                    <input type="number" min="0.5" step="0.5" value={depthCm} onChange={(e) => setDepthCm(e.target.value)} placeholder="2.4" />
                  </label>
                </div>

                {/* 制作年・技法 */}
                <div className="artoir-meta-grid-2">
                  <label className="artoir-field">
                    <span>制作年</span>
                    <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="例: 2026" />
                  </label>
                  <label className="artoir-field">
                    <span>技法・素材</span>
                    <input value={medium} onChange={(e) => setMedium(e.target.value)} placeholder="例: 紙本墨書 / 油彩・キャンバス" />
                  </label>
                </div>

                {/* 釈文・解説（書道向け等） */}
                <label className="artoir-field">
                  <span>釈文・詳細解説（任意・折りたたみ表示）</span>
                  <textarea rows={2} value={transcription} onChange={(e) => setTranscription(e.target.value)} placeholder="書作品の釈文・現代語訳など" />
                </label>

                {/* デフォルト背景壁色 */}
                <div className="artoir-field">
                  <span>既定の鑑賞背景（壁色）</span>
                  <div className="artoir-theme-pills">
                    {WALL_BACKDROP_LIST.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`artoir-theme-pill ${defaultBackdrop === b.id ? 'is-active' : ''}`}
                        onClick={() => setDefaultBackdrop(b.id)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 制作過程レイヤー */}
                <ProcessLayerManager
                  baseImageUrl={previewUrl}
                  layers={processLayers}
                  onChange={setProcessLayers}
                  disabled={disabled}
                />

                {/* 権利・公開オプション */}
                <div className="artoir-toggle-stack">
                  <label className="artoir-checkbox-row">
                    <input type="checkbox" checked={allowCuration} onChange={(e) => setAllowCuration(e.target.checked)} />
                    <span>私設展（キュレーション）への引用を許可する</span>
                  </label>
                  <label className="artoir-checkbox-row">
                    <input type="checkbox" checked={showPublicAttention} onChange={(e) => setShowPublicAttention(e.target.checked)} />
                    <span>「視線の余韻」ヒートマップを公開ビューアで閲覧可能にする</span>
                  </label>
                </div>

                {children}
                {error && <div className="ui-alert ui-alert--error">{error}</div>}
                <div className="ui-btn-row ui-artwork-create-actions" style={{ marginTop: 'auto' }}>
                  <button type="button" onClick={onClose} disabled={disabled} className="ui-btn ui-btn--ghost">閉じる</button>
                  <button type="button" onClick={() => onSave(pendingImageBlob, buildMetaUpdates())} disabled={disabled} className="ui-btn ui-btn--primary">
                    {saving ? '保存中…' : '保存する'}
                  </button>
                </div>
                {onDelete && (
                  <button type="button" onClick={onDelete} disabled={disabled} className="ui-btn ui-btn--danger ui-btn-block">
                    {deleting ? '削除中…' : '作品を削除'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
