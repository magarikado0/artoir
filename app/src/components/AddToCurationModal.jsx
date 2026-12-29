import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { addArtworkToCuration, createCuration, listUserCurations } from '../lib/curations'
import { canCurateArtwork, SPACE_THEME_LIST } from '../lib/artworkMeta'
import { getThumbnailUrl } from '../lib/imageUrl'

export default function AddToCurationModal({ open, artwork, onClose }) {
  const { session } = useAuth()
  const [collections, setCollections] = useState([])
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState('pick') // 'pick' | 'create'
  const [selectedId, setSelectedId] = useState('')
  const [note, setNote] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newTheme, setNewTheme] = useState('washi')
  const [isPublic, setIsPublic] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [doneCollection, setDoneCollection] = useState(null)

  useEffect(() => {
    if (!open) return undefined
    setError('')
    setDoneCollection(null)
    setNote('')
    setNewTitle('')
    setNewDesc('')
    setNewTheme('washi')
    setIsPublic(true)
    if (!session?.user?.id) return undefined

    let cancelled = false
    setLoading(true)
    listUserCurations(session.user.id)
      .then((list) => {
        if (cancelled) return
        setCollections(list)
        if (list.length > 0) {
          setMode('pick')
          setSelectedId(list[0].id)
        } else {
          setMode('create')
        }
      })
      .catch(() => {
        if (!cancelled) setMode('create')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [open, session?.user?.id])

  if (!open || !artwork) return null

  const allowed = canCurateArtwork(artwork)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!session?.user?.id || !allowed) return
    setSaving(true)
    setError('')
    try {
      if (mode === 'create') {
        const created = await createCuration({
          curatorUserId: session.user.id,
          title: newTitle,
          description: newDesc,
          spaceTheme: newTheme,
          isPublic,
          initialArtwork: artwork,
          curatorNote: note,
        })
        setDoneCollection(created)
      } else {
        await addArtworkToCuration({
          collectionId: selectedId,
          artwork,
          curatorNote: note,
        })
        const picked = collections.find((c) => String(c.id) === String(selectedId))
        setDoneCollection(picked || { id: selectedId, title: '私設展' })
      }
    } catch (err) {
      setError(err?.message || '追加に失敗しました')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="artoir-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="私設展に追加"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="artoir-modal-card">
        <div className="artoir-modal-head">
          <div>
            <div className="artoir-modal-kicker">CURATION</div>
            <h2 className="artoir-modal-title">私設展に追加</h2>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="閉じる">×</button>
        </div>

        <div className="artoir-curation-preview-row">
          <img
            src={getThumbnailUrl(artwork.image_url, 160)}
            alt=""
            className="artoir-curation-preview-thumb"
          />
          <div className="artoir-curation-preview-info">
            <div className="artoir-curation-preview-title">{artwork.title?.trim() || '無題の作品'}</div>
            <div className="artoir-curation-preview-sub">
              私設展では元作家名と元の展覧会リンクが必ずクレジット表示されます。
            </div>
          </div>
        </div>

        {!allowed ? (
          <div className="artoir-modal-body">
            <p className="ui-alert">この作品は作家の設定により、私設展への引用がオフになっています。</p>
          </div>
        ) : !session ? (
          <div className="artoir-modal-body">
            <p className="artoir-modal-copy">私設展を作成・編集するにはログインが必要です。</p>
            <div className="artoir-modal-actions">
              <button type="button" onClick={onClose} className="ui-btn ui-btn--ghost">閉じる</button>
              <Link to="/login" state={{ from: window.location.pathname }} className="ui-btn ui-btn--primary" onClick={onClose}>
                ログインへ
              </Link>
            </div>
          </div>
        ) : doneCollection ? (
          <div className="artoir-modal-body">
            <div className="ui-alert ui-alert--success">
              「{doneCollection.title}」へ追加しました。そのまま3D展示室でも巡れます。
            </div>
            <div className="artoir-modal-actions">
              <button type="button" onClick={onClose} className="ui-btn ui-btn--ghost">鑑賞を続ける</button>
              <Link to={`/collections/${doneCollection.id}`} className="ui-btn ui-btn--secondary" onClick={onClose}>
                私設展を見る
              </Link>
              <Link to={`/collections/${doneCollection.id}/3d`} className="ui-btn ui-btn--primary" onClick={onClose}>
                3D空間で巡る
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="artoir-modal-body">
            {collections.length > 0 && (
              <div className="artoir-segment-control" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'pick'}
                  className={`artoir-segment-btn ${mode === 'pick' ? 'is-active' : ''}`}
                  onClick={() => setMode('pick')}
                >
                  既存の私設展
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  className={`artoir-segment-btn ${mode === 'create' ? 'is-active' : ''}`}
                  onClick={() => setMode('create')}
                >
                  新しく編む
                </button>
              </div>
            )}

            {loading ? (
              <div className="artoir-modal-copy">読み込み中…</div>
            ) : mode === 'pick' ? (
              <div className="artoir-curation-pick-list">
                {collections.map((c) => (
                  <label key={c.id} className={`artoir-curation-pick-item ${selectedId === c.id ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="curationId"
                      value={c.id}
                      checked={selectedId === c.id}
                      onChange={() => setSelectedId(c.id)}
                    />
                    <div className="artoir-curation-pick-meta">
                      <span className="artoir-curation-pick-title">{c.title}</span>
                      <span className="artoir-curation-pick-count">{c.items.length} works</span>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="artoir-form-stack">
                <label className="artoir-field">
                  <span>私設展のタイトル</span>
                  <input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="例：墨の余白と静寂をめぐる小企画"
                  />
                </label>
                <label className="artoir-field">
                  <span>キュレーション文（任意）</span>
                  <textarea
                    rows={3}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="テーマや選んだ理由を添える…"
                  />
                </label>
                <div className="artoir-field">
                  <span>3D展示空間テーマ</span>
                  <div className="artoir-theme-pills">
                    {SPACE_THEME_LIST.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        className={`artoir-theme-pill ${newTheme === theme.id ? 'is-active' : ''}`}
                        onClick={() => setNewTheme(theme.id)}
                      >
                        {theme.label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="artoir-checkbox-row">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                  <span>「私設展」一覧に公開する</span>
                </label>
              </div>
            )}

            <label className="artoir-field">
              <span>学芸員メモ（この作品へのコメント・任意）</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例：筆致の緩急が次の作品と響き合う"
              />
            </label>

            {error && <div className="ui-alert ui-alert--error">{error}</div>}

            <div className="artoir-modal-actions">
              <button type="button" onClick={onClose} disabled={saving} className="ui-btn ui-btn--ghost">
                キャンセル
              </button>
              <button type="submit" disabled={saving} className="ui-btn ui-btn--primary">
                {saving ? '保存中…' : mode === 'create' ? '私設展を作成して追加' : '追加する'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
