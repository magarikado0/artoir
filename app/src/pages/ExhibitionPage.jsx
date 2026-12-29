import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Header, { Icon } from '../components/Header'
import BottomNav from '../components/BottomNav'
import ShareLinkButton from '../components/ShareLinkButton'
import FavoriteButton from '../components/FavoriteButton'
import ArtworkViewer from '../components/ArtworkViewer'
import ExhibitionArtworkGallery from '../components/ExhibitionArtworkGallery'
import GalleryLayoutToggle from '../components/GalleryLayoutToggle'
import ExhibitionStatusBadge from '../components/ExhibitionStatusBadge'
import { useGalleryLayout } from '../lib/useGalleryLayout'
import { useArtworkViewerHistory } from '../lib/useArtworkViewerHistory'
import LoadingFrames from '../components/LoadingFrames'
import { useDelayedLoading } from '../lib/useDelayedLoading'
import { T, fmtDateDot, fmtTime } from '../lib/tokens'
import { attachNormalizedCreators } from '../lib/profile'
import { legacyProfileSlugFromOwnerSlug, profileExhibitionPath, profilePath } from '../lib/profileRoutes'
import { getExhibitionLayoutConfig } from '../lib/artworkMeta'

const Exhibition3DGalleryView = lazy(() => import('../components/Exhibition3DGalleryView'))

export default function ExhibitionPage({ initial3D = false }) {
  const { orgSlug: routeOrgSlug, profileSlug: routeProfileSlug, exhibitionSlug } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const profileSlug = routeProfileSlug || legacyProfileSlugFromOwnerSlug(routeOrgSlug)
  const orgSlug = profileSlug ? undefined : routeOrgSlug
  const [owner, setOwner] = useState(null)
  const [exhibition, setExhibition] = useState(null)
  const [artworks, setArtworks] = useState([])
  const [manual3D, setManual3D] = useState(false)
  const [sortBy, setSortBy] = useState('order') // 'order' | 'creator'
  const [galleryLayout, setGalleryLayout] = useGalleryLayout()
  const [loading, setLoading] = useState(true)
  const gallery3dButtonRef = useRef(null)
  const isExhibitionListNavigation = Boolean(location.state?.showExhibitionPageLoading)
  const showLoader = useDelayedLoading(isExhibitionListNavigation && loading)
  const is3D = Boolean(initial3D || manual3D)

  useEffect(() => {
    async function load() {
      if (!supabase) return setLoading(false)
      try {
        const ownerQuery = profileSlug
          ? supabase.from('profiles').select('*').eq('slug', profileSlug).maybeSingle()
          : supabase.from('organizations').select('*').eq('slug', orgSlug).maybeSingle()
        const { data: ownerData } = await ownerQuery
        if (!ownerData) return setLoading(false)
        setOwner(ownerData)
        const { data: exhData } = await supabase
          .from('exhibitions')
          .select('*')
          .eq('slug', exhibitionSlug)
          .eq(profileSlug ? 'profile_id' : 'organization_id', ownerData.id)
          .eq('visibility', 'public')
          .maybeSingle()
        if (!exhData) return setLoading(false)
        setExhibition(exhData)
        const { data: awData } = await supabase
          .from('artworks')
          .select('*, artwork_creators(profile_id, display_order, profiles(id, slug, display_name))')
          .eq('exhibition_id', exhData.id)
          .order('order')
        const exhibitionForArtwork = {
          ...exhData,
          organizations: profileSlug ? null : ownerData,
          profiles: profileSlug ? ownerData : null,
        }
        setArtworks((awData || []).map((artwork) => attachNormalizedCreators({
          ...artwork,
          exhibitions: exhibitionForArtwork,
        })))
      } catch {
        /* unavailable */
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [orgSlug, profileSlug, exhibitionSlug])

  useEffect(() => {
    if (exhibition?.title) {
      document.title = `${exhibition.title} | Artoir`
    }
    return () => { document.title = 'Artoir' }
  }, [exhibition?.title])

  const sortedArtworks = useMemo(() => {
    if (sortBy !== 'creator') return artworks
    return artworks.slice().sort((a, b) => {
      const nameA = a.creators?.[0]?.profile?.display_name || '\uFFFF'
      const nameB = b.creators?.[0]?.profile?.display_name || '\uFFFF'
      const cmp = nameA.localeCompare(nameB, 'ja')
      if (cmp !== 0) return cmp
      return (a.order ?? 0) - (b.order ?? 0)
    })
  }, [artworks, sortBy])

  const viewableArtworks = useMemo(
    () => sortedArtworks.filter((item) => item.image_url),
    [sortedArtworks],
  )

  const layoutConfig = useMemo(() => getExhibitionLayoutConfig(exhibition), [exhibition])

  const { selectedArtwork, openArtwork, selectArtwork, closeArtwork } = useArtworkViewerHistory(viewableArtworks)

  const baseExhibitionPath = profileSlug
    ? profileExhibitionPath(profileSlug, exhibitionSlug)
    : `/${orgSlug}/exhibition/${exhibitionSlug}`

  function open3DGallery() {
    setManual3D(true)
    if (!location.pathname.endsWith('/3d')) {
      navigate(`${baseExhibitionPath}/3d`, { replace: false })
    }
  }

  function close3DGallery() {
    setManual3D(false)
    if (location.pathname.endsWith('/3d')) {
      navigate(baseExhibitionPath, { replace: true })
    }
    window.requestAnimationFrame(() => gallery3dButtonRef.current?.focus())
  }

  // ?reel=1 のときは作品が揃い次第、自動で3Dビューを開く
  useEffect(() => {
    const reelMode = new URLSearchParams(window.location.search).get('reel') === '1'
    if (reelMode && viewableArtworks.length > 0) setManual3D(true)
  }, [viewableArtworks.length])

  if (showLoader) return (
    <div className="ui-page-shell" style={{ display: 'grid', placeItems: 'center' }}>
      <LoadingFrames />
    </div>
  )
  if (loading) return <div className="ui-page-shell" />
  if (!exhibition) return (
    <div className="ui-page-shell" style={{ display: 'grid', placeItems: 'center' }}>
      <p style={{ color: T.inkMuted, fontSize: 13 }}>展覧会が見つかりません</p>
    </div>
  )

  const ownerBase = profileSlug ? profilePath(profileSlug) : `/${orgSlug}`
  const ownerName = owner?.display_name || owner?.name || ''
  const dateText = exhibition.start_date
    ? `${fmtDateDot(exhibition.start_date)}${exhibition.start_time ? ` ${fmtTime(exhibition.start_time)}` : ''} — ${fmtDateDot(exhibition.end_date)}${exhibition.end_time ? ` ${fmtTime(exhibition.end_time)}` : ''}`
    : ''

  return (
    <div className="ui-page-shell">
      <Header activeTab="top" />
      <main className="ui-app-main">
        <section className="artoir-exh-header">
          <div className="artoir-exh-header-left">
            <ExhibitionStatusBadge exhibition={exhibition} className="ui-exhibition-status-eyebrow" />
            <h1 className="artoir-exh-title">{exhibition.title}</h1>

            <div className="artoir-exh-meta-line">
              {dateText && <span className="artoir-meta-mono">{dateText}</span>}
              {ownerName && (
                <>
                  {dateText && <span aria-hidden="true">·</span>}
                  <Link to={ownerBase} className="artoir-exh-owner-link">{ownerName}</Link>
                </>
              )}
              {exhibition.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{exhibition.location}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="artoir-meta-mono">{artworks.length} works</span>
            </div>

            {exhibition.description && (
              <p className="artoir-exh-statement">{exhibition.description}</p>
            )}
          </div>

          <div className="artoir-exh-header-actions">
            {viewableArtworks.length > 0 && (
              <button
                ref={gallery3dButtonRef}
                type="button"
                className="ui-btn ui-btn--primary artoir-exh-3d-cta"
                onClick={open3DGallery}
              >
                <Icon name="cube" size={16} />
                <span>3D空間で巡る</span>
              </button>
            )}
            <div className="artoir-exh-ghost-actions">
              <ShareLinkButton className="ui-btn ui-btn--ghost artoir-ghost-compact" />
              <FavoriteButton
                targetType="exhibition"
                targetId={exhibition.id}
                kind="bookmark"
                appearance="icon"
                className="artoir-ghost-icon-btn"
              />
            </div>
          </div>
        </section>

        <section className="artoir-exh-works-section">
          {artworks.length > 0 && (
            <div className="artoir-works-control-bar">
              <GalleryLayoutToggle value={galleryLayout} onChange={setGalleryLayout} />
              <div className="artoir-sort-control" role="group" aria-label="並び順">
                <button
                  type="button"
                  className={`artoir-sort-btn ${sortBy === 'order' ? 'is-active' : ''}`}
                  onClick={() => setSortBy('order')}
                >
                  展示順
                </button>
                <button
                  type="button"
                  className={`artoir-sort-btn ${sortBy === 'creator' ? 'is-active' : ''}`}
                  onClick={() => setSortBy('creator')}
                >
                  作家別
                </button>
              </div>
            </div>
          )}

          {artworks.length > 0 ? (
            <ExhibitionArtworkGallery
              artworks={sortedArtworks}
              onOpenArtwork={openArtwork}
              layout={galleryLayout}
            />
          ) : (
            <div className="ui-panel" style={{ textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
              作品がまだありません
            </div>
          )}
        </section>

        {is3D && viewableArtworks.length > 0 && (
          <Suspense fallback={null}>
            <Exhibition3DGalleryView
              artworks={viewableArtworks}
              exhibitionTitle={exhibition.title}
              spaceTheme={layoutConfig.spaceTheme}
              customWalls={layoutConfig.hasCustomLayout ? layoutConfig.walls : null}
              customPlacements={layoutConfig.hasCustomLayout ? layoutConfig.placements : null}
              onClose={close3DGallery}
              onOpenArtwork={openArtwork}
              hasOpenArtwork={Boolean(selectedArtwork)}
            />
          </Suspense>
        )}
      </main>
      {selectedArtwork && (
        <ArtworkViewer
          artworks={viewableArtworks}
          initialArtwork={selectedArtwork}
          onArtworkChange={selectArtwork}
          onClose={closeArtwork}
          backLabel="展覧会へ戻る"
        />
      )}
      <BottomNav active="top" />
    </div>
  )
}
