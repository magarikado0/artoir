import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header'
import BottomNav from '../components/BottomNav'
import { listPublicCurations } from '../lib/curations'
import { SPACE_THEMES } from '../lib/artworkMeta'
import { getThumbnailUrl } from '../lib/imageUrl'
import { T } from '../lib/tokens'

export default function CollectionsListPage() {
  const [collections, setCollections] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    document.title = '私設展一覧 | Artoir'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    let cancelled = false
    listPublicCurations()
      .then((list) => { if (!cancelled) setCollections(list) })
      .catch(() => { if (!cancelled) setCollections([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  if (loading) return <div className="ui-page-shell" />

  return (
    <div className="ui-page-shell">
      <Header activeTab="collections" />
      <main className="ui-app-main">
        <div className="artoir-subbar">
          <div className="artoir-subbar-meta">
            <h1 className="artoir-subbar-title">私設展</h1>
            <span className="artoir-subbar-count">{collections.length}</span>
          </div>
          <p className="artoir-subbar-lead">
            複数の展覧会・作家の作品を横断して編まれたテーマ展示。すべて3D展示室として巡れます。
          </p>
        </div>

        {collections.length > 0 ? (
          <div className="artoir-catalog-grid">
            {collections.map((c) => {
              const previewImgs = c.items.slice(0, 3).map((it) => it.artwork?.image_url).filter(Boolean)
              const theme = SPACE_THEMES[c.spaceTheme] || SPACE_THEMES.washi
              return (
                <Link key={c.id} to={`/collections/${c.id}`} className="artoir-catalog-card">
                  <div className="artoir-catalog-card-media">
                    {previewImgs.length >= 2 ? (
                      <div className="artoir-curation-mosaic">
                        {previewImgs.map((url, idx) => (
                          <img
                            key={idx}
                            src={getThumbnailUrl(url, 480)}
                            alt=""
                            loading="lazy"
                            className="artoir-catalog-card-img"
                          />
                        ))}
                      </div>
                    ) : previewImgs[0] ? (
                      <img
                        src={getThumbnailUrl(previewImgs[0], 720)}
                        alt=""
                        loading="lazy"
                        className="artoir-catalog-card-img"
                      />
                    ) : (
                      <div className="artoir-catalog-card-placeholder">
                        <span style={{ fontFamily: T.serif, fontSize: 36, color: '#B5AEA3' }}>
                          {(c.title || '展').charAt(0)}
                        </span>
                      </div>
                    )}
                    <span className="artoir-curation-theme-tag">{theme.label}空間</span>
                  </div>

                  <div className="artoir-catalog-card-body">
                    <div className="artoir-catalog-card-title-row">
                      <h2 className="artoir-catalog-card-title">{c.title}</h2>
                    </div>
                    {c.description && (
                      <p className="artoir-curation-card-desc">{c.description}</p>
                    )}
                    <div className="artoir-catalog-card-foot">
                      <span className="artoir-catalog-card-status">
                        {c.curator?.display_name ? `Curated by ${c.curator.display_name}` : '私設キュレーション'}
                      </span>
                      <span className="artoir-catalog-card-works">{c.items.length} works</span>
                    </div>
                  </div>
                  <div className="artoir-card-accent-line" aria-hidden="true" />
                </Link>
              )
            })}
          </div>
        ) : (
          <div className="ui-panel" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <p style={{ fontFamily: T.serif, fontSize: 18, color: T.ink }}>公開中の私設展はまだありません</p>
            <p style={{ marginTop: 10, fontSize: 13, color: T.inkSoft, lineHeight: 1.7 }}>
              任意の展覧会から作品を開き、ビューア右上の「私設展に追加」から自分だけの仮想展示を編むことができます。
            </p>
            <div style={{ marginTop: 20 }}>
              <Link to="/exhibitions" className="ui-btn ui-btn--secondary">展覧会をめぐる</Link>
            </div>
          </div>
        )}
      </main>
      <BottomNav active="collections" />
    </div>
  )
}
