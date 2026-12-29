import { useEffect, useState } from 'react'

const STORAGE_KEY = 'artoir:galleryLayout'
const VALID_LAYOUTS = ['grid', 'wall', 'scale']
const DEFAULT_LAYOUT = 'grid'

function readStoredLayout() {
  try {
    if (typeof window === 'undefined') return DEFAULT_LAYOUT
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return VALID_LAYOUTS.includes(stored) ? stored : DEFAULT_LAYOUT
  } catch {
    return DEFAULT_LAYOUT
  }
}

/**
 * 作品一覧の表示モード: 'grid'（グリッド）/ 'wall'（ウォール）/ 'scale'（実寸比）。
 */
export function useGalleryLayout() {
  const [layout, setLayout] = useState(readStoredLayout)

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, layout) } catch { /* ignore */ }
  }, [layout])

  return [layout, setLayout]
}
