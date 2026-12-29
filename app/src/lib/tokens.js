export const T = {
  paper:     '#F5F2EB',
  paperAlt:  '#ECE7DC',
  card:      '#FAF8F4',
  elevated:  '#FFFFFF',
  galleryDark: '#161513',
  ink:       '#1C1917',
  inkSoft:   '#57534E',
  inkMuted:  '#8C857B',
  line:      '#2A241F',
  lineSoft:  'rgba(28, 25, 23, 0.08)',
  lineStrong: 'rgba(28, 25, 23, 0.18)',
  accent:    '#B84A32',
  accentHover: '#9E3C26',
  accentSoft: '#F3E5E0',
  accentInk: '#7C2E22',
  moss:      '#6B7355',
  slate:     '#78716C',
  gold:      '#B8923A',
  blush:     '#F3E5E0',
  mint:      '#DCE0C4',
  surfaceMuted: '#ECE7DC',
  blueSoft:  '#ECE7DC',
  violet:    '#77677E',
  warning:   '#B84A32',

  serif:     '"Shippori Mincho", "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif',
  serifBody: '"Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif',
  sans:      '"Noto Sans JP", "Inter", -apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif',
  mono:      '"Inter", "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
}

export function fmtDateDot(str) {
  if (!str) return ''
  const d = new Date(str)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}.${mm}.${dd}`
}

export function fmtDateRange(start, end) {
  if (!start) return ''
  return end ? `${fmtDateDot(start)} — ${fmtDateDot(end)}` : fmtDateDot(start)
}

export function fmtDateShort(str) {
  if (!str) return ''
  const d = new Date(str)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function fmtDateRangeShort(start, end) {
  if (!start) return ''
  if (!end || start === end) return fmtDateShort(start)
  return `${fmtDateShort(start)} - ${fmtDateShort(end)}`
}

export function fmtTime(str) {
  if (!str) return ''
  return str
}

export function pad2(n) {
  return String(n).padStart(2, '0')
}

export function externalHost(href) {
  if (!href) return ''
  try {
    return new URL(href).hostname.replace(/^www\./, '')
  } catch {
    return href
  }
}
