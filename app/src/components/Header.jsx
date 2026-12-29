import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useAccountDestination } from '../lib/useAccountDestination'
import { BrandLockup } from './BrandMark'
import SearchOverlay from './SearchOverlay'

const GALLERY_TABS = [
  { key: 'top', label: '展覧会', path: '/exhibitions', icon: 'list' },
  { key: 'collections', label: '私設展', path: '/collections', icon: 'curations' },
  { key: 'orgs', label: '団体', path: '/orgs', icon: 'org' },
  { key: 'creators', label: '作家', path: '/creators', icon: 'users' },
]

export function Icon({ name, size = 20 }) {
  const s = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (name === 'org') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 21V8l8-4 8 4v13" {...s} />
      <path d="M9 21v-7h6v7M8 10h.01M12 10h.01M16 10h.01" {...s} />
    </svg>
  )
  if (name === 'user') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4" {...s} />
      <path d="M4 21c1.8-4 4.5-6 8-6s6.2 2 8 6" {...s} />
    </svg>
  )
  if (name === 'users') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3.2" {...s} />
      <path d="M3 20c1.3-3.2 3.4-4.8 6-4.8s4.7 1.6 6 4.8" {...s} />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 6.1M18.5 20c-.5-1.6-1.3-2.9-2.4-3.8" {...s} />
    </svg>
  )
  if (name === 'curations') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="4.5" width="7" height="7" rx="1" {...s} />
      <rect x="13.5" y="4.5" width="7" height="10" rx="1" {...s} />
      <rect x="3.5" y="14.5" width="7" height="5" rx="1" {...s} />
      <rect x="13.5" y="17.5" width="7" height="2" rx="0.8" {...s} />
    </svg>
  )
  if (name === 'search') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" {...s} />
      <path d="m20 20-3.5-3.5" {...s} />
    </svg>
  )
  if (name === 'studio') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="4" width="17" height="12" rx="1.5" {...s} />
      <path d="M8 20l4-4 4 4M12 16v4" {...s} />
    </svg>
  )
  if (name === 'bookmark') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" {...s} />
    </svg>
  )
  if (name === 'login') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 18l6-6-6-6M15 12H3M21 4v16" {...s} />
    </svg>
  )
  if (name === 'logout') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 18l-6-6 6-6M9 12h12M3 4v16" {...s} />
    </svg>
  )
  if (name === 'plus') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" {...s} />
    </svg>
  )
  if (name === 'edit') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20h5l10.5-10.5a2.1 2.1 0 0 0-3-3L6 17v3Z" {...s} />
      <path d="M14.5 8.5l3 3" {...s} />
    </svg>
  )
  if (name === 'back') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 18l-6-6 6-6M9 12h11" {...s} />
    </svg>
  )
  if (name === 'share') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6" cy="12" r="2.4" {...s} />
      <circle cx="18" cy="6" r="2.4" {...s} />
      <circle cx="18" cy="18" r="2.4" {...s} />
      <path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" {...s} />
    </svg>
  )
  if (name === 'check') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7" {...s} />
    </svg>
  )
  if (name === 'cube') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" {...s} />
      <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" {...s} />
    </svg>
  )
  if (name === 'ruler') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="8" width="18" height="8" rx="1" {...s} />
      <path d="M7 8v3M11 8v4M15 8v3M19 8v2" {...s} />
    </svg>
  )
  if (name === 'layers') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 4 8 4.5-8 4.5-8-4.5L12 4Z" {...s} />
      <path d="m4 12.5 8 4.5 8-4.5" {...s} />
      <path d="m4 16.5 8 4.5 8-4.5" {...s} />
    </svg>
  )
  if (name === 'eye') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" {...s} />
      <circle cx="12" cy="12" r="2.5" {...s} />
    </svg>
  )
  if (name === 'layout') return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="1.5" {...s} />
      <path d="M3 13h18M9 4v9M15 13v7" {...s} />
    </svg>
  )
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7h14M5 12h14M5 17h9" {...s} />
    </svg>
  )
}

export default function Header({ activeTab }) {
  const { session } = useAuth()
  const accountPath = useAccountDestination()
  const [searchOpen, setSearchOpen] = useState(false)
  const studioActive = activeTab === 'studio' || activeTab === 'account'
  const studioTo = session ? '/studio' : '/login'
  const studioState = session ? undefined : { from: '/studio' }
  const avatarInitial = (session?.user?.email || 'A').charAt(0).toUpperCase()

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      <header className="ui-topbar artoir-header">
        <Link to="/exhibitions" className="ui-topbar-brand" aria-label="Artoir">
          <BrandLockup />
        </Link>

        <nav className="ui-topbar-nav artoir-header-nav" aria-label="鑑賞ナビゲーション">
          {GALLERY_TABS.map((t) => (
            <Link
              key={t.key}
              to={t.path}
              className={`ui-topbar-link ${activeTab === t.key ? 'is-active' : ''}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        <div className="artoir-header-utils">
          <button
            type="button"
            className="artoir-icon-trigger"
            onClick={() => setSearchOpen(true)}
            aria-label="検索を開く (⌘K)"
            title="検索 (⌘K)"
          >
            <Icon name="search" size={18} />
          </button>

          {session && (
            <Link
              to="/collection"
              className={`artoir-icon-trigger ${activeTab === 'collection' ? 'is-active' : ''}`}
              aria-label="保存済みブックマーク"
              title="保存済み"
            >
              <Icon name="bookmark" size={17} />
            </Link>
          )}

          <Link
            to={studioTo}
            state={studioState}
            className={`artoir-studio-link ${studioActive ? 'is-active' : ''}`}
          >
            <Icon name="studio" size={15} />
            <span>Studio</span>
          </Link>

          <Link
            to={session ? accountPath : '/login'}
            className={`artoir-avatar-link ${activeTab === 'account' ? 'is-active' : ''}`}
            aria-label={session ? 'アカウント' : 'ログイン'}
            title={session ? 'アカウント' : 'ログイン'}
          >
            {session ? (
              <span className="artoir-avatar-initial">{avatarInitial}</span>
            ) : (
              <Icon name="user" size={16} />
            )}
          </Link>
        </div>
      </header>
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  )
}
