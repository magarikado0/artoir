import { Link } from 'react-router-dom'
import { T, fmtDateRangeShort } from '../lib/tokens'
import FavoriteButton from './FavoriteButton'
import { exhStatus, getExhibitionThumbnailUrl } from '../lib/exhibition'
import { getThumbnailUrl } from '../lib/imageUrl'
import { profileExhibitionPath } from '../lib/profileRoutes'

function PlaceholderGlyph({ title }) {
  const initial = (title || '').trim().charAt(0) || '·'
  return (
    <span
      aria-hidden="true"
      style={{
        fontFamily: T.serif,
        fontSize: 44,
        color: '#B5AEA3',
        lineHeight: 1,
      }}
    >
      {initial}
    </span>
  )
}

export function ExhibitionCardMedia({ thumbnailUrl, title, fit = 'cover' }) {
  if (thumbnailUrl) {
    return (
      <img
        src={getThumbnailUrl(thumbnailUrl, 720)}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="artoir-catalog-card-img"
        style={{ objectFit: fit }}
      />
    )
  }
  return (
    <div className="artoir-catalog-card-placeholder">
      <PlaceholderGlyph title={title} />
    </div>
  )
}

export default function ExhibitionListCard({ exhibition: exh, org, profile, showOrgName = true, artworkCount }) {
  const thumbnailUrl = getExhibitionThumbnailUrl(exh)
  const exhibitionHref = profile?.slug
    ? profileExhibitionPath(profile.slug, exh.slug)
    : `/${org?.slug || ''}/exhibition/${exh.slug}`
  const ownerName = org?.name || profile?.display_name
  const status = exhStatus(exh)
  const isLive = status === 'live'
  const periodText = fmtDateRangeShort(exh.start_date, exh.end_date)
  const metaParts = [
    showOrgName && ownerName ? ownerName : null,
    periodText || null,
    exh.location?.trim() || null,
  ].filter(Boolean)

  return (
    <Link
      to={exhibitionHref}
      state={{ showExhibitionPageLoading: true }}
      className="artoir-catalog-card"
    >
      <div className="artoir-catalog-card-media">
        <ExhibitionCardMedia thumbnailUrl={thumbnailUrl} title={exh.title} />
        {isLive && (
          <span className="artoir-live-dot" title="開催中" aria-label="開催中" />
        )}
      </div>

      <div className="artoir-catalog-card-body">
        <div className="artoir-catalog-card-title-row">
          <h2 className="artoir-catalog-card-title">{exh.title}</h2>
          <FavoriteButton
            targetType="exhibition"
            targetId={exh.id}
            kind="bookmark"
            appearance="icon"
            stopPropagation
            className="artoir-catalog-card-fav"
          />
        </div>

        {metaParts.length > 0 && (
          <div className="artoir-catalog-card-meta">
            {metaParts.join(' · ')}
          </div>
        )}

        <div className="artoir-catalog-card-foot">
          <span className="artoir-catalog-card-status">
            {status === 'live' ? '開催中' : status === 'upcoming' ? '開催予定' : 'アーカイブ'}
          </span>
          {artworkCount != null && (
            <span className="artoir-catalog-card-works">{artworkCount} works</span>
          )}
        </div>
      </div>

      <div className="artoir-card-accent-line" aria-hidden="true" />
    </Link>
  )
}
