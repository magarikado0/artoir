import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Header from '../components/Header'
import BottomNav from '../components/BottomNav'
import PortfolioStripCard from '../components/PortfolioStripCard'
import { useAuth } from '../lib/auth'
import { profilePath } from '../lib/profileRoutes'
import { T } from '../lib/tokens'

export default function CreatorsPage() {
  const { session } = useAuth()
  const [creators, setCreators] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')

  useEffect(() => {
    document.title = '作家一覧 | Artoir'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    async function load() {
      if (!supabase) return setLoading(false)
      try {
        const [
          { data: profileRows },
          { data: directWorks },
          { data: linkedWorks },
          { data: personalExhs },
        ] = await Promise.all([
          supabase.from('profiles').select('id, slug, display_name, bio').order('display_name'),
          supabase.from('artworks').select('profile_id, image_url, order').not('profile_id', 'is', null).order('order'),
          supabase.from('artwork_creators').select('profile_id, artworks(image_url, order)'),
          supabase.from('exhibitions').select('profile_id, id').not('profile_id', 'is', null).eq('visibility', 'public'),
        ])

        const worksByProfile = new Map()
        const pushWork = (profileId, url) => {
          if (!profileId || !url) return
          const list = worksByProfile.get(profileId) || []
          if (!list.includes(url)) list.push(url)
          worksByProfile.set(profileId, list)
        }

        for (const w of directWorks || []) pushWork(w.profile_id, w.image_url)
        for (const link of linkedWorks || []) pushWork(link.profile_id, link.artworks?.image_url)

        const exhCountByProfile = new Map()
        for (const e of personalExhs || []) {
          if (!e.profile_id) continue
          exhCountByProfile.set(e.profile_id, (exhCountByProfile.get(e.profile_id) || 0) + 1)
        }

        const mapped = (profileRows || [])
          .filter((p) => p.slug)
          .map((p) => {
            const urls = worksByProfile.get(p.id) || []
            return {
              ...p,
              previewImages: urls.slice(0, 3),
              artworkCount: urls.length,
              exhCount: exhCountByProfile.get(p.id) || 0,
            }
          })

        // 作品がある活動作家を優先表示
        mapped.sort((a, b) => (b.artworkCount - a.artworkCount) || (b.exhCount - a.exhCount) || String(a.display_name || a.slug).localeCompare(String(b.display_name || b.slug), 'ja'))
        setCreators(mapped)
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
    if (!q) return creators
    return creators.filter((c) =>
      [c.display_name, c.slug, c.bio].filter(Boolean).join(' ').toLowerCase().includes(q),
    )
  }, [creators, query])

  if (loading) return <div className="ui-page-shell" />

  return (
    <div className="ui-page-shell">
      <Header activeTab="creators" />
      <main className="ui-app-main">
        <div className="artoir-subbar">
          <div className="artoir-subbar-meta">
            <h1 className="artoir-subbar-title">作家</h1>
            <span className="artoir-subbar-count">{filtered.length}</span>
          </div>
          <input
            type="search"
            className="artoir-inline-filter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="作家・IDで絞り込む"
            aria-label="作家を絞り込む"
          />
        </div>

        <div className="artoir-strip-grid">
          {filtered.map((c) => (
            <PortfolioStripCard
              key={c.id}
              to={profilePath(c.slug)}
              name={c.display_name || c.slug}
              handle={c.slug}
              bio={c.bio}
              previewImages={c.previewImages}
              stats={[
                ...(c.exhCount > 0 ? [`${c.exhCount} exhibitions`] : []),
                `${c.artworkCount} works`,
              ]}
              favoriteTargetType="profile"
              favoriteTargetId={c.id}
              showFavorite={session?.user?.id !== c.id}
            />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="ui-panel" style={{ textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
            作家が見つかりません
          </div>
        )}
      </main>
      <BottomNav active="creators" />
    </div>
  )
}
