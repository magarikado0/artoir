/**
 * 作品一覧の表示モード切替セグメント（グリッド | 実寸比 | ウォール）。
 */
const OPTIONS = [
  { key: 'grid', label: 'グリッド' },
  { key: 'scale', label: '実寸比' },
  { key: 'wall', label: 'ウォール' },
]

export default function GalleryLayoutToggle({ value, onChange }) {
  return (
    <div className="artoir-segment-control" role="group" aria-label="作品の表示方法">
      {OPTIONS.map((opt) => (
        <button
          key={opt.key}
          type="button"
          className={`artoir-segment-btn ${value === opt.key ? 'is-active' : ''}`}
          aria-pressed={value === opt.key}
          onClick={() => onChange(opt.key)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
