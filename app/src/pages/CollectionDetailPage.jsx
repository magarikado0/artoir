import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Header, { Icon } from '../components/Header'
import BottomNav from '../components/BottomNav'
import ShareLinkButton from '../components/ShareLinkButton'
import ArtworkViewer from '../components/ArtworkViewer'
import GalleryLayoutToggle from '../components/GalleryLayoutToggle'
import TrueScaleGallery from '../components/TrueScaleGallery'
import { useAuth } from '../lib/auth'
import { getCurationById } from '../lib/curations'
import { SPACE_THEMES, formatDimensionsCm } from '../lib/artworkMeta'
import { useArtworkViewerHistory } from '../lib/useArtworkViewerHistory'
import { useImageNaturalSizes } from '../lib/useImageNaturalSizes'
import { getModalImageUrl, getWallThumbnailUrl, preloadImageUrl } from '../lib/imageUrl'
import { profileExhibitionPath, profilePath } from '../lib/profileRoutes'
import { T } from '../lib/tokens'

const Exhibition3DGalleryView = lazy(() => import('../components/Exhibition3DGalleryView'))

function getOriginExhibitionLink(artwork) {
  const exh = artwork?.exhibitions
  if (!exh?.slug) return null
  if (exh.organizations?.slug) {
    return {
      href: `/${exh.organizations.slug}/exhibition/${exh.slug}`,
      title: exh.title || exh.organizations.name,
    }
  }
  if (exh.profiles?.slug) {
    return {
      href: profileExhibitionPath(exh.profiles.slug, exh.slug),
      title: exh.title || exh.profiles.display_name,
    }
  }
  return null
}

function getCreatorCredits(artwork) {
  const creators = (artwork?.creators || []).filter((c) => c.profile?.display_name)
  if (creators.length > 0) {
    return creators.map((c) => ({
      id: c.profile.id,
      name: c.profile.display_name,
      href: c.profile.slug ? profilePath(c.profile.slug) : null,
    }))
  }
  if (artwork?.owner_profile?.display_name) {
    return [{
      id: artwork.owner_profile.id,
      name: artwork.owner_profile.display_name,
      href: artwork.owner_profile.slug ? profilePath(artwork.owner_profile.slug) : null,
    }]
  }
  return []
}

export default function CollectionDetailPage({ initial3D = false }) {
  const { collectionId } = useParams()
  const { session } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [collection, setCollection] = useState(null)
  const [loading, setLoading] = useState(true)
  const [layout, setLayout] = useState('grid')
  const [manual3D, setManual3D] = useState(false)
  const gallery3dBtnRef = useRef(null)
  const is3D = Boolean(initial3D || manual3D)

  useEffect(() => {
    let cancelled = false
    getCurationById(collectionId)
      .then((data) => { if (!cancelled) setCollection(data) })
      .catch(() => { if (!cancelled) setCollection(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [collectionId])

  useEffect(() => {
    if (collection?.title) document.title = `${collection.title} | 私設展 | Artoir`
    return () => { document.title = 'Artoir' }
  }, [collection?.title])

  const artworks = useMemo(
    () => (collection?.items || []).map((it) => it.artwork).filter((a) => a?.image_url),
    [collection],
  )

  const sources = useMemo(
    () => artworks.map((a) => ({ id: String(a.id), url: getWallThumbnailUrl(a.image_url) })),
    [artworks],
  )
  const sizes = useImageNaturalSizes(sources)

  const { selectedArtwork, openArtwork, selectArtwork, closeArtwork } = useArtworkViewerHistory(artworks)

  function open3D() {
    setManual3D(true)
    if (!location.pathname.endsWith('/3d')) {
      navigate(`/collections/${collectionId}/3d`)
    }
  }

  function close3D() {
    setManual3D(false)
    if (location.pathname.endsWith('/3d')) {
      navigate(`/collections/${collectionId}`, { replace: true })
    }
    window.requestAnimationFrame(() => gallery3dBtnRef.current?.focus())
  }

  if (loading) return <div className="ui-page-shell" />
  if (!collection) return (
    <div className="ui-page-shell" style={{ display: 'grid', placeItems: 'center' }}>
      <p style={{ color: T.inkMuted, fontSize: 13 }}>私設展が見つかりません</p>
    </div>
  )

  const theme = SPACE_THEMES[collection.spaceTheme] || SPACE_THEMES.washi
  const isOwner = Boolean(session?.user?.id && String(session.user.id) === String(collection.curatorUserId))

  return (
    <div className="ui-page-shell">
      <Header activeTab="collections" />
      <main className="ui-app-main">
        <section className="artoir-exh-header">
          <div className="artoir-exh-header-left">
            <div className="artoir-curation-eyebrow">
              <span>私設キュレーション</span>
              <span aria-hidden="true">·</span>
              <span>{theme.label}空間</span>
            </div>
            <h1 className="artoir-exh-title">{collection.title}</h1>
            <div className="artoir-exh-meta-line">
              {collection.curator?.display_name && (
                <span>
                  Curated by{' '}
                  {collection.curator.slug ? (
                    <Link to={profilePath(collection.curator.slug)} className="artoir-exh-owner-link">
                      {collection.curator.display_name}
                    </Link>
                  ) : collection.curator.display_name}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="artoir-meta-mono">{collection.items.length} works</span>
            </div>
            {collection.description && (
              <p className="artoir-exh-statement">{collection.description}</p>
            )}
          </div>

          <div className="artoir-exh-header-actions">
            {artworks.length > 0 && (
              <button
                ref={gallery3dBtnRef}
                type="button"
                className="ui-btn ui-btn--primary artoir-exh-3d-cta"
                onClick={open3D}
              >
                <Icon name="cube" size={16} />
                <span>3D空間で巡る</span>
              </button>
            )}
            <div className="artoir-exh-ghost-actions">
              <ShareLinkButton className="ui-btn ui-btn--ghost artoir-ghost-compact" />
              {isOwner && (
                <Link to={`/studio/collections/${collection.id}`} className="ui-btn ui-btn--ghost artoir-ghost-compact">
                  <Icon name="edit" size={14} />
                  <span>Studioで編集</span>
                </Link>
              )}
            </div>
          </div>
        </section>

        <section className="artoir-exh-works-section">
          {collection.items.length > 0 && (
            <div className="artoir-works-control-bar">
              <GalleryLayoutToggle value={layout} onChange={setLayout} />
              <div className="artoir-curation-credit-note">
                すべての作品に元作家・元展覧会のクレジットを表示しています
              </div>
            </div>
          )}

          {collection.items.length === 0 ? (
            <div className="ui-panel" style={{ textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
              まだ作品が収録されていません
            </div>
          ) : layout === 'scale' ? (
            <TrueScaleGallery artworks={artworks} sizes={sizes} onOpenArtwork={openArtwork} />
          ) : (
            <div className="artoir-curation-works-grid">
              {collection.items.map((item, idx) => {
                const artwork = item.artwork
                const credits = getCreatorCredits(artwork)
                const originExh = getOriginExhibitionLink(artwork)
                const dimText = formatDimensionsCm(artwork)
                return (
                  <article key={item.id} className="artoir-curation-work-card">
                    <button
                      type="button"
                      className="artoir-curation-work-media"
                      onPointerEnter={() => preloadImageUrl(getModalImageUrl(artwork.image_url))}
                      onClick={() => openArtwork(artwork)}
                      aria-label={`${artwork.title || `作品 ${idx + 1}`}の詳細を見る`}
                    >
                      <img
                        src={getWallThumbnailUrl(artwork.image_url)}
                        alt={artwork.title || ''}
                        loading="lazy"
                      />
                    </button>
                    <div className="artoir-curation-work-body">
                      <h2 className="artoir-curation-work-title">
                        {artwork.title?.trim() || `作品 ${idx + 1}`}
                      </h2>

                      {/* 著作権・作家リスペクト: 元作家名と元の展覧会ページへの必須クレジットリンク */}
                      <div className="artoir-curation-work-credits">
                        {credits.length > 0 && (
                          <div className="artoir-curation-credit-line">
                            <span>作家：</span>
                            {credits.map((c, ci) => (
                              <span key={c.id || ci}>
                                {ci > 0 ? '、' : ''}
                                {c.href ? <Link to={c.href}>{c.name}</Link> : c.name}
                              </span>
                            ))}
                          </div>
                        )}
                        {originExh && (
                          <div className="artoir-curation-credit-line">
                            <span>収録展覧会：</span>
                            <Link to={originExh.href}>{originExh.title} →</Link>
                          </div>
                        )}
                        {dimText && <div className="artoir-curation-credit-dim">{dimText}</div>}
                      </div>

                      {item.curatorNote && (
                        <blockquote className="artoir-curation-note">
                          {item.curatorNote}
                        </blockquote>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {is3D && artworks.length > 0 && (
          <Suspense fallback={null}>
            <Exhibition3DGalleryView
              artworks={artworks}
              exhibitionTitle={collection.title}
              spaceTheme={collection.spaceTheme}
              onClose={close3D}
              onOpenArtwork={openArtwork}
              hasOpenArtwork={Boolean(selectedArtwork)}
            />
          </Suspense>
        )}
      </main>

      {selectedArtwork && (
        <ArtworkViewer
          artworks={artworks}
          initialArtwork={selectedArtwork}
          onArtworkChange={selectArtwork}
          onClose={closeArtwork}
          backLabel="私設展へ戻る"
        />
      )}
      <BottomNav active="collections" />
    </div>
  )
}
