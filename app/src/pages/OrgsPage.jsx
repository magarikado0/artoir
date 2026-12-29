import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Header from '../components/Header'
import BottomNav from '../components/BottomNav'
import PortfolioStripCard from '../components/PortfolioStripCard'
import { sortArtworksByOrder } from '../lib/exhibition'
import { T } from '../lib/tokens'

export default function OrgsPage() {
  const [orgs, setOrgs] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')

  useEffect(() => {
    document.title = '団体一覧 | Artoir'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    async function load() {
      if (!supabase) return setLoading(false)
      try {
        const { data } = await supabase
          .from('organizations')
          .select('id, name, slug, description, exhibitions(id, visibility, start_date, thumbnail_url, artworks!artworks_exhibition_id_fkey(image_url, order))')
          .order('name')

        const mapped = (data || []).map((org) => {
          const publicExhs = (org.exhibitions || [])
            .filter((e) => !e.visibility || e.visibility === 'public')
            .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')))

          const previewImages = []
          let artworkCount = 0

          for (const exh of publicExhs) {
            const works = sortArtworksByOrder(exh.artworks || [])
            artworkCount += works.length
            for (const w of works) {
              if (w.image_url && previewImages.length < 3 && !previewImages.includes(w.image_url)) {
                previewImages.push(w.image_url)
              }
            }
            if (exh.thumbnail_url && previewImages.length < 3 && !previewImages.includes(exh.thumbnail_url)) {
              previewImages.push(exh.thumbnail_url)
            }
          }

          return {
            ...org,
            exhCount: publicExhs.length,
            artworkCount,
            previewImages,
          }
        })

        // 作品がある団体・展示数が多い団体を上位へ自然に並べる
        mapped.sort((a, b) => (b.artworkCount - a.artworkCount) || (b.exhCount - a.exhCount) || a.name.localeCompare(b.name, 'ja'))
        setOrgs(mapped)
      } catch {
        /* unavailable */
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return orgs
    return orgs.filter((o) => [o.name, o.description, o.slug].filter(Boolean).join(' ').toLowerCase().includes(q))
  }, [orgs, query])

  if (loading) return <div className="ui-page-shell" />

  return (
    <div className="ui-page-shell">
      <Header activeTab="orgs" />
      <main className="ui-app-main">
        <div className="artoir-subbar">
          <div className="artoir-subbar-meta">
            <h1 className="artoir-subbar-title">団体</h1>
            <span className="artoir-subbar-count">{filtered.length}</span>
          </div>
          <input
            type="search"
            className="artoir-inline-filter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="団体を絞り込む"
            aria-label="団体を絞り込む"
          />
        </div>

        <div className="artoir-strip-grid">
          {filtered.map((o) => (
            <PortfolioStripCard
              key={o.id}
              to={`/${o.slug}`}
              name={o.name}
              bio={o.description}
              previewImages={o.previewImages}
              stats={[
                `${o.exhCount} exhibitions`,
                `${o.artworkCount} works`,
              ]}
              favoriteTargetType="organization"
              favoriteTargetId={o.id}
            />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="ui-panel" style={{ textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
            団体が見つかりません
          </div>
        )}
      </main>
      <BottomNav active="orgs" />
    </div>
  )
}
