import { useState } from 'react'
import { getArtworkUploadConfigError, uploadArtworkImage } from '../lib/artworkUpload'
import { getModalImageUrl, getThumbnailUrl } from '../lib/imageUrl'

/**
 * Studio側（ArtworkEditModal内）の制作過程レイヤー追加・位置合わせUI。
 * 撮影角度や余白のズレを offsetX / offsetY / scale と透過プレビューで微調整できる。
 */
export default function ProcessLayerManager({ baseImageUrl, layers = [], onChange, disabled = false }) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [alignTargetId, setAlignTargetId] = useState(null)
  const [previewOpacity, setPreviewOpacity] = useState(55)

  async function handleFileSelect(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const configError = getArtworkUploadConfigError()
    if (configError) {
      setUploadError(configError)
      return
    }
    setUploading(true)
    setUploadError('')
    try {
      const uploaded = await uploadArtworkImage(file, `process-${Date.now()}-${file.name}`)
      const nextLayer = {
        id: `layer-${Date.now().toString(36)}`,
        label: layers.length === 0 ? '下絵' : `途中経過 ${layers.length + 1}`,
        imageUrl: uploaded.url,
        order: layers.length,
        alignment: { offsetX: 0, offsetY: 0, scale: 1 },
      }
      onChange([...layers, nextLayer])
      setAlignTargetId(nextLayer.id)
    } catch (err) {
      setUploadError(err?.message || 'レイヤー画像のアップロードに失敗しました')
    } finally {
      setUploading(false)
    }
  }

  function updateLayer(id, patch) {
    onChange(layers.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  function updateAlignment(id, key, value) {
    onChange(layers.map((l) => (
      l.id === id
        ? { ...l, alignment: { offsetX: 0, offsetY: 0, scale: 1, ...l.alignment, [key]: value } }
        : l
    )))
  }

  function removeLayer(id) {
    onChange(layers.filter((l) => l.id !== id).map((l, idx) => ({ ...l, order: idx })))
    if (alignTargetId === id) setAlignTargetId(null)
  }

  const alignTarget = layers.find((l) => l.id === alignTargetId) || null

  return (
    <div className="artoir-layer-mgr">
      <div className="artoir-layer-mgr-head">
        <div className="ui-form-label">制作過程レイヤー（下絵・臨書原本・途中経過）</div>
        <label className={`ui-btn ui-btn--secondary artoir-layer-add-btn ${disabled || uploading ? 'is-disabled' : ''}`}>
          <input
            type="file"
            accept="image/*"
            disabled={disabled || uploading}
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />
          <span>{uploading ? 'アップロード中…' : '+ レイヤーを追加'}</span>
        </label>
      </div>

      {uploadError && <div className="ui-alert ui-alert--error">{uploadError}</div>}

      {layers.length > 0 && (
        <div className="artoir-layer-list">
          {layers.map((layer) => (
            <div key={layer.id} className="artoir-layer-item">
              <img src={getThumbnailUrl(layer.imageUrl, 100)} alt="" className="artoir-layer-thumb" />
              <input
                className="artoir-layer-label-input"
                value={layer.label}
                disabled={disabled}
                onChange={(e) => updateLayer(layer.id, { label: e.target.value })}
                placeholder="例：下絵 / 臨書原本"
              />
              <button
                type="button"
                className={`artoir-chip-toggle ${alignTargetId === layer.id ? 'is-active' : ''}`}
                disabled={disabled}
                onClick={() => setAlignTargetId((cur) => (cur === layer.id ? null : layer.id))}
              >
                位置合わせ
              </button>
              <button
                type="button"
                className="artoir-layer-del"
                disabled={disabled}
                onClick={() => removeLayer(layer.id)}
                aria-label="レイヤーを削除"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {alignTarget && baseImageUrl && (
        <div className="artoir-layer-align-box">
          <div className="artoir-layer-align-preview">
            <img src={getModalImageUrl(baseImageUrl)} alt="完成作" className="artoir-layer-align-img" />
            <img
              src={getModalImageUrl(alignTarget.imageUrl)}
              alt={alignTarget.label}
              className="artoir-layer-align-img is-overlay"
              style={{
                opacity: previewOpacity / 100,
                transform: `translate(${(alignTarget.alignment?.offsetX || 0) * 100}%, ${(alignTarget.alignment?.offsetY || 0) * 100}%) scale(${alignTarget.alignment?.scale || 1})`,
              }}
            />
          </div>
          <div className="artoir-layer-align-sliders">
            <label>
              <span>透過プレビュー ({previewOpacity}%)</span>
              <input type="range" min="0" max="100" value={previewOpacity} onChange={(e) => setPreviewOpacity(Number(e.target.value))} />
            </label>
            <label>
              <span>拡大縮小 ({(alignTarget.alignment?.scale || 1).toFixed(2)}x)</span>
              <input
                type="range"
                min="0.6"
                max="1.5"
                step="0.01"
                value={alignTarget.alignment?.scale || 1}
                onChange={(e) => updateAlignment(alignTarget.id, 'scale', Number(e.target.value))}
              />
            </label>
            <label>
              <span>水平微調整 X ({Math.round((alignTarget.alignment?.offsetX || 0) * 100)}%)</span>
              <input
                type="range"
                min="-0.3"
                max="0.3"
                step="0.005"
                value={alignTarget.alignment?.offsetX || 0}
                onChange={(e) => updateAlignment(alignTarget.id, 'offsetX', Number(e.target.value))}
              />
            </label>
            <label>
              <span>垂直微調整 Y ({Math.round((alignTarget.alignment?.offsetY || 0) * 100)}%)</span>
              <input
                type="range"
                min="-0.3"
                max="0.3"
                step="0.005"
                value={alignTarget.alignment?.offsetY || 0}
                onChange={(e) => updateAlignment(alignTarget.id, 'offsetY', Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
