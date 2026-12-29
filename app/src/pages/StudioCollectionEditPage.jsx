import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Header from '../components/Header'
import BottomNav from '../components/BottomNav'
import { useAuth } from '../lib/auth'
import { deleteCuration, getCurationById, updateCuration } from '../lib/curations'
import { SPACE_THEME_LIST } from '../lib/artworkMeta'
import { getThumbnailUrl } from '../lib/imageUrl'
import { T } from '../lib/tokens'

export default function StudioCollectionEditPage() {
  const { collectionId } = useParams()
  const { session } = useAuth()
  const navigate = useNavigate()
  const [collection, setCollection] = useState(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [spaceTheme, setSpaceTheme] = useState('washi')
  const [isPublic, setIsPublic] = useState(true)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = '私設展を編集 | Artoir Studio'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    let cancelled = false
    getCurationById(collectionId)
      .then((data) => {
        if (cancelled) return
        setCollection(data)
        if (data) {
          setTitle(data.title || '')
          setDescription(data.description || '')
          setSpaceTheme(data.spaceTheme || 'washi')
          setIsPublic(data.isPublic !== false)
          setItems(data.items || [])
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [collectionId])

  function moveItem(index, delta) {
    const nextIdx = index + delta
    if (nextIdx < 0 || nextIdx >= items.length) return
    const copy = items.slice()
    const [moved] = copy.splice(index, 1)
    copy.splice(nextIdx, 0, moved)
    setItems(copy)
  }

  function updateItemNote(index, note) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, curatorNote: note } : it)))
  }

  function removeItem(index) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const updated = await updateCuration(collectionId, {
        title,
        description,
        spaceTheme,
        isPublic,
        items,
      })
      setCollection(updated)
      setMessage('私設展を保存しました')
    } catch (err) {
      setError(err?.message || '保存に失敗しました')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!window.confirm(`私設展「${title}」を削除しますか？`)) return
    await deleteCuration(collectionId)
    navigate('/studio', { replace: true })
  }

  if (loading) return <div className="ui-page-shell" />
  if (!collection) return (
    <div className="ui-page-shell" style={{ display: 'grid', placeItems: 'center' }}>
      <p style={{ color: T.inkMuted, fontSize: 13 }}>私設展が見つかりません</p>
    </div>
  )

  const forbidden = session?.user?.id && String(collection.curatorUserId) !== String(session.user.id)
  if (forbidden) return (
    <div className="ui-page-shell" style={{ display: 'grid', placeItems: 'center' }}>
      <p style={{ color: T.inkMuted, fontSize: 13 }}>この私設展は編集できません</p>
    </div>
  )

  return (
    <div className="ui-page-shell">
      <Header activeTab="studio" />
      <main className="ui-app-main" style={{ maxWidth: 820 }}>
        <div className="artoir-sim-header">
          <div>
            <Link to="/studio" className="ui-back-link">← Studioへ戻る</Link>
            <h1 className="artoir-sim-title">私設展を編集</h1>
          </div>
          <div className="artoir-sim-header-actions">
            <Link to={`/collections/${collection.id}`} className="ui-btn ui-btn--secondary">公開ページを見る</Link>
            <Link to={`/collections/${collection.id}/3d`} className="ui-btn ui-btn--primary">3D空間で確認</Link>
          </div>
        </div>

        {message && <div className="ui-alert ui-alert--success" style={{ marginBottom: 16 }}>{message}</div>}
        {error && <div className="ui-alert ui-alert--error" style={{ marginBottom: 16 }}>{error}</div>}

        <form onSubmit={handleSave} className="artoir-form-stack">
          <div className="ui-panel artoir-form-stack">
            <label className="artoir-field">
              <span>タイトル</span>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="artoir-field">
              <span>キュレーション文</span>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <div className="artoir-field">
              <span>3D展示空間テーマ</span>
              <div className="artoir-theme-pills">
                {SPACE_THEME_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`artoir-theme-pill ${spaceTheme === t.id ? 'is-active' : ''}`}
                    onClick={() => setSpaceTheme(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="artoir-checkbox-row">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
              <span>「私設展」一覧に公開する</span>
            </label>
          </div>

          <section className="ui-panel">
            <div className="ui-form-label" style={{ marginBottom: 12 }}>
              収録作品と展示順・学芸員メモ（{items.length}点）
            </div>
            {items.length === 0 ? (
              <p style={{ fontSize: 13, color: T.inkMuted }}>
                作品がまだありません。展覧会の作品詳細から「私設展に追加」で追加できます。
              </p>
            ) : (
              <div className="artoir-curation-edit-list">
                {items.map((item, idx) => (
                  <div key={item.id} className="artoir-curation-edit-row">
                    <img src={getThumbnailUrl(item.artwork?.image_url, 140)} alt="" className="artoir-curation-edit-thumb" />
                    <div className="artoir-curation-edit-body">
                      <div className="artoir-curation-edit-title">{item.artwork?.title?.trim() || `作品 ${idx + 1}`}</div>
                      <input
                        className="artoir-curation-edit-note"
                        value={item.curatorNote || ''}
                        onChange={(e) => updateItemNote(idx, e.target.value)}
                        placeholder="学芸員メモ（任意）"
                      />
                    </div>
                    <div className="artoir-curation-edit-actions">
                      <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0} aria-label="上へ">↑</button>
                      <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1} aria-label="下へ">↓</button>
                      <button type="button" onClick={() => removeItem(idx)} className="is-danger" aria-label="削除">×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" onClick={handleDelete} className="ui-btn ui-btn--danger">
              私設展を削除
            </button>
            <button type="submit" disabled={saving} className="ui-btn ui-btn--primary">
              {saving ? '保存中…' : '変更を保存'}
            </button>
          </div>
        </form>
      </main>
      <BottomNav active="studio" />
    </div>
  )
}
