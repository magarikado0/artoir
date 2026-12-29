import { Link } from 'react-router-dom'
import FavoriteButton from './FavoriteButton'
import { getThumbnailUrl } from '../lib/imageUrl'

/**
 * 団体一覧・作家一覧で共通使用する「ポートフォリオ・ストリップカード」。
 * 上部に代表作3点のサムネイル帯（3列、gap 2px、高さ120px）、下部に名称・1行紹介・件数・ブックマーク。
 */
export default function PortfolioStripCard({
  to,
  name,
  handle,
  bio,
  previewImages = [],
  stats = [],
  favoriteTargetType,
  favoriteTargetId,
  showFavorite = true,
}) {
  const slots = [0, 1, 2].map((idx) => previewImages[idx] || null)
  const initial = (name || handle || '·').trim().charAt(0)

  return (
    <Link to={to} className="artoir-strip-card">
      <div className="artoir-strip-media" aria-hidden="true">
        {slots.map((url, idx) => (
          <div key={idx} className={`artoir-strip-slot ${url ? '' : 'is-empty'}`}>
            {url ? (
              <img
                src={getThumbnailUrl(url, 420)}
                alt=""
                loading="lazy"
                className="artoir-strip-img"
              />
            ) : (
              idx === 0 && !previewImages.length ? (
                <span className="artoir-strip-initial">{initial}</span>
              ) : null
            )}
          </div>
        ))}
      </div>

      <div className="artoir-strip-body">
        <div className="artoir-strip-head">
          <div className="artoir-strip-title-group">
            <h2 className="artoir-strip-title">{name}</h2>
            {handle && <span className="artoir-strip-handle">@{handle}</span>}
          </div>
          {showFavorite && favoriteTargetType && favoriteTargetId && (
            <FavoriteButton
              targetType={favoriteTargetType}
              targetId={favoriteTargetId}
              kind="bookmark"
              appearance="icon"
              stopPropagation
              className="artoir-strip-fav"
            />
          )}
        </div>

        {bio && <p className="artoir-strip-bio">{bio}</p>}

        {stats.length > 0 && (
          <div className="artoir-strip-stats">
            {stats.map((stat, i) => (
              <span key={i} className="artoir-strip-stat">{stat}</span>
            ))}
          </div>
        )}
      </div>
      <div className="artoir-card-accent-line" aria-hidden="true" />
    </Link>
  )
}
