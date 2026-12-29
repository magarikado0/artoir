import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { listPublicCurations } from '../lib/curations'
import { isProfileWorksExhibition } from '../lib/profileWorks'
import { profileExhibitionPath, profilePath } from '../lib/profileRoutes'
import { fmtDateRangeShort } from '../lib/tokens'

let cachedIndex = null

async function loadSearchIndex() {
  if (cachedIndex) return cachedIndex
  if (!supabase) {
    const curations = await listPublicCurations().catch(() => [])
    cachedIndex = { exhibitions: [], orgs: [], creators: [], curations }
    return cachedIndex
  }
  const [exhRes, orgRes, creatorRes, curations] = await Promise.all([
    supabase
      .from('exhibitions')
      .select('id, title, slug, location, start_date, end_date, organizations(name, slug), profiles!exhibitions_profile_id_fkey(display_name, slug)')
      .eq('visibility', 'public')
      .order('start_date', { ascending: false })
      .limit(120),
    supabase
      .from('organizations')
      .select('id, name, slug, description')
      .order('name')
      .limit(120),
    supabase
      .from('profiles')
      .select('id, slug, display_name, bio')
      .order('display_name')
      .limit(160),
    listPublicCurations().catch(() => []),
  ])

  const exhibitions = (exhRes.data || [])
    .filter((exh) => !isProfileWorksExhibition(exh))
    .map((exh) => ({
      id: exh.id,
      title: exh.title,
      location: exh.location || '',
      period: fmtDateRangeShort(exh.start_date, exh.end_date),
      ownerName: exh.organizations?.name || exh.profiles?.display_name || '',
      href: exh.profiles?.slug
        ? profileExhibitionPath(exh.profiles.slug, exh.slug)
        : `/${exh.organizations?.slug || ''}/exhibition/${exh.slug}`,
    }))

  const orgs = (orgRes.data || []).map((o) => ({
    id: o.id,
    name: o.name,
    description: o.description || '',
    href: `/${o.slug}`,
  }))

  const creators = (creatorRes.data || [])
    .filter((p) => p.slug)
    .map((p) => ({
      id: p.id,
      name: p.display_name || p.slug,
      slug: p.slug,
      bio: p.bio || '',
      href: profilePath(p.slug),
    }))

  cachedIndex = { exhibitions, orgs, creators, curations }
  return cachedIndex
}

export default function SearchOverlay({ open, onClose }) {
  if (!open) return null
  return <SearchOverlayDialog onClose={onClose} />
}

function SearchOverlayDialog({ onClose }) {
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(() => !cachedIndex)
  const [index, setIndex] = useState(() => cachedIndex || { exhibitions: [], orgs: [], creators: [], curations: [] })

  useEffect(() => {
    window.setTimeout(() => inputRef.current?.focus(), 20)
    let cancelled = false
    loadSearchIndex()
      .then((data) => {
        if (!cancelled) setIndex(data)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (fields) => !q || fields.filter(Boolean).join(' ').toLowerCase().includes(q)
    const limit = q ? 8 : 4
    return {
      exhibitions: index.exhibitions.filter((e) => match([e.title, e.ownerName, e.location])).slice(0, limit),
      curations: (index.curations || []).filter((c) => match([c.title, c.description, c.curator?.display_name])).slice(0, limit),
      orgs: index.orgs.filter((o) => match([o.name, o.description])).slice(0, limit),
      creators: index.creators.filter((c) => match([c.name, c.slug, c.bio])).slice(0, limit),
    }
  }, [index, query])

  const totalCount =
    results.exhibitions.length
    + results.curations.length
    + results.orgs.length
    + results.creators.length

  function go(href) {
    onClose?.()
    navigate(href)
  }

  return (
    <div
      className="artoir-search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Artoir内を検索"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}
    >
      <div className="artoir-search-dialog">
        <div className="artoir-search-input-row">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="展覧会・私設展・団体・作家を検索…"
            className="artoir-search-field"
          />
          <button type="button" onClick={onClose} className="artoir-search-esc" aria-label="閉じる">
            ESC
          </button>
        </div>

        <div className="artoir-search-body">
          {loading && totalCount === 0 ? (
            <div className="artoir-search-empty">読み込み中…</div>
          ) : totalCount === 0 ? (
            <div className="artoir-search-empty">該当する項目が見つかりません</div>
          ) : (
            <>
              {results.exhibitions.length > 0 && (
                <div className="artoir-search-group">
                  <div className="artoir-search-group-label">展覧会</div>
                  {results.exhibitions.map((e) => (
                    <button key={e.id} type="button" className="artoir-search-item" onClick={() => go(e.href)}>
                      <span className="artoir-search-item-title">{e.title}</span>
                      <span className="artoir-search-item-meta">
                        {[e.ownerName, e.period].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.curations.length > 0 && (
                <div className="artoir-search-group">
                  <div className="artoir-search-group-label">私設展</div>
                  {results.curations.map((c) => (
                    <button key={c.id} type="button" className="artoir-search-item" onClick={() => go(`/collections/${c.id}`)}>
                      <span className="artoir-search-item-title">{c.title}</span>
                      <span className="artoir-search-item-meta">
                        {[c.curator?.display_name, `${c.items.length} works`].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.orgs.length > 0 && (
                <div className="artoir-search-group">
                  <div className="artoir-search-group-label">団体</div>
                  {results.orgs.map((o) => (
                    <button key={o.id} type="button" className="artoir-search-item" onClick={() => go(o.href)}>
                      <span className="artoir-search-item-title">{o.name}</span>
                      {o.description && <span className="artoir-search-item-meta">{o.description}</span>}
                    </button>
                  ))}
                </div>
              )}

              {results.creators.length > 0 && (
                <div className="artoir-search-group">
                  <div className="artoir-search-group-label">作家</div>
                  {results.creators.map((c) => (
                    <button key={c.id} type="button" className="artoir-search-item" onClick={() => go(c.href)}>
                      <span className="artoir-search-item-title">{c.name}</span>
                      <span className="artoir-search-item-meta">@{c.slug}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
