import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Header from '../components/Header'
import BottomNav from '../components/BottomNav'
import { T } from '../lib/tokens'
import ExhibitionListCard from '../components/ExhibitionListCard'
import { exhStatus, mapExhibitionListRow } from '../lib/exhibition'
import { isProfileWorksExhibition } from '../lib/profileWorks'

const FILTER_TABS = [
  { key: 'all', label: 'すべて' },
  { key: 'live', label: '開催中' },
  { key: 'archived', label: 'アーカイブ' },
]

async function fetchExhibitionRows() {
  const { data, error } = await supabase
    .from('exhibitions')
    .select('*, organizations(id, name, slug), profiles!exhibitions_profile_id_fkey(id, display_name, slug), artworks!artworks_exhibition_id_fkey(image_url, order)')
    .eq('visibility', 'public')
    .order('start_date', { ascending: false })
  if (error) throw error
  return data || []
}

export default function AllExhibitionsPage() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    document.title = '展覧会一覧 | Artoir'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    async function load() {
      if (!supabase) return setLoading(false)
      try {
        const data = await fetchExhibitionRows()
        setRows((data || []).filter((exh) => !isProfileWorksExhibition(exh)).map((exh) => {
          const { organizations: org, profiles: profile, ...rest } = exh
          const exhibition = mapExhibitionListRow(rest)
          return { exhibition, org, profile, artworkCount: exhibition.artworkCount }
        }))
      } catch {
        /* unavailable */
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const filteredRows = useMemo(() => {
    if (filter === 'all') return rows
    return rows.filter(({ exhibition }) => {
      const status = exhStatus(exhibition)
      if (filter === 'live') return status === 'live' || status === 'upcoming'
      return status === 'ended'
    })
  }, [rows, filter])

  const counts = useMemo(() => {
    let live = 0
    let archived = 0
    for (const { exhibition } of rows) {
      const s = exhStatus(exhibition)
      if (s === 'live' || s === 'upcoming') live += 1
      else archived += 1
    }
    return { all: rows.length, live, archived }
  }, [rows])

  if (loading) return <div className="ui-page-shell" />

  return (
    <div className="ui-page-shell">
      <Header activeTab="top" />
      <main className="ui-app-main">
        <h1 className="ui-sr-only">展覧会一覧</h1>

        <div className="artoir-filter-bar" role="tablist" aria-label="会期フィルタ">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              className={`artoir-filter-tab ${filter === tab.key ? 'is-active' : ''}`}
              onClick={() => setFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="artoir-filter-count">{counts[tab.key]}</span>
            </button>
          ))}
        </div>

        <div className="artoir-catalog-grid">
          {filteredRows.map((row) => (
            <ExhibitionListCard
              key={row.exhibition.id}
              exhibition={row.exhibition}
              org={row.org}
              profile={row.profile}
              artworkCount={row.artworkCount}
            />
          ))}
        </div>

        {filteredRows.length === 0 && (
          <div className="ui-panel" style={{ textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
            {filter === 'live' ? '現在開催中の展覧会はありません' : '展覧会がまだありません'}
          </div>
        )}
      </main>
      <BottomNav active="top" />
    </div>
  )
}
