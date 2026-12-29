import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { T } from '../lib/tokens'
import { useIsDesktop } from '../lib/useIsDesktop'
import { Icon } from './Header'

const ITEMS = [
  { key: 'top', label: '展覧会', icon: 'list', path: '/exhibitions' },
  { key: 'collections', label: '私設展', icon: 'curations', path: '/collections' },
  { key: 'orgs', label: '団体', icon: 'org', path: '/orgs' },
  { key: 'creators', label: '作家', icon: 'users', path: '/creators' },
  { key: 'studio', label: 'Studio', icon: 'studio', path: '/studio' },
]

export default function BottomNav({ active }) {
  const isDesktop = useIsDesktop()
  const navigate = useNavigate()
  const { session } = useAuth()

  if (isDesktop) return null

  return (
    <nav className="ui-bottom-nav" aria-label="Primary">
      {ITEMS.map((it) => {
        const on = active === it.key || (it.key === 'studio' && active === 'account')
        const handleClick = () => {
          if (it.key === 'studio' && !session) {
            navigate('/login', { state: { from: '/studio' } })
            return
          }
          navigate(it.path)
        }
        return (
          <button
            key={it.key}
            type="button"
            onClick={handleClick}
            className={`ui-bottom-item ${on ? 'is-active' : ''}`}
            style={{ color: on ? T.ink : T.inkMuted }}
          >
            <Icon name={it.icon} size={20} />
            <span>{it.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
