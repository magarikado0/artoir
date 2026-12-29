import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Header, { Icon } from '../components/Header'
import BottomNav from '../components/BottomNav'
import { getThumbnailUrl } from '../lib/imageUrl'
import {
  DEFAULT_EYE_HEIGHT_CM,
  DEFAULT_GALLERY_WALLS,
  formatDimensionsCm,
  getArtworkDimensionsCm,
  getExhibitionLayoutConfig,
  saveExhibitionLayoutConfig,
  SPACE_THEME_LIST,
} from '../lib/artworkMeta'
import { attachNormalizedCreators } from '../lib/profile'
import { profileExhibitionPath, profilePath } from '../lib/profileRoutes'

const Exhibition3DGalleryView = lazy(() => import('../components/Exhibition3DGalleryView'))

const SNAP_EYE_THRESHOLD_CM = 8

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

export default function StudioLayoutSimulatorPage() {
  const { exhibitionId } = useParams()
  const [exhibition, setExhibition] = useState(null)
  const [artworks, setArtworks] = useState([])
  const [walls, setWalls] = useState(DEFAULT_GALLERY_WALLS)
  const [placements, setPlacements] = useState([])
  const [spaceTheme, setSpaceTheme] = useState('washi')
  const [activeWallId, setActiveWallId] = useState(DEFAULT_GALLERY_WALLS[0].id)
  const [selectedArtworkId, setSelectedArtworkId] = useState(null)
  const [snapToEye, setSnapToEye] = useState(true)
  const [snappedEyeActive, setSnappedEyeActive] = useState(false)
  const [preview3D, setPreview3D] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const wallCanvasRef = useRef(null)
  const dragStateRef = useRef(null)

  useEffect(() => {
    document.title = '搬入レイアウトシミュレーター | Artoir Studio'
    return () => { document.title = 'Artoir' }
  }, [])

  useEffect(() => {
    if (!supabase || !exhibitionId) {
      setLoading(false)
      return
    }
    let cancelled = false
    async function load() {
      try {
        const { data: exh } = await supabase
          .from('exhibitions')
          .select('*, organizations(id, name, slug), profiles!exhibitions_profile_id_fkey(id, display_name, slug)')
          .eq('id', exhibitionId)
          .maybeSingle()
        if (cancelled) return
        if (!exh) {
          setErrorMessage('展覧会が見つかりません')
          return
        }
        setExhibition(exh)

        const config = getExhibitionLayoutConfig(exh)
        setWalls(config.walls)
        setPlacements(config.placements)
        setSpaceTheme(config.spaceTheme)
        setActiveWallId(config.walls[0]?.id || DEFAULT_GALLERY_WALLS[0].id)

        const { data: works } = await supabase
          .from('artworks')
          .select('*, artwork_creators(profile_id, display_order, profiles(id, slug, display_name))')
          .eq('exhibition_id', exhibitionId)
          .order('order')
        if (cancelled) return
        setArtworks((works || []).map(attachNormalizedCreators).filter((a) => a.image_url))
      } catch (err) {
        if (!cancelled) setErrorMessage(err?.message || '読み込みに失敗しました')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [exhibitionId])

  const activeWall = useMemo(
    () => walls.find((w) => w.id === activeWallId) || walls[0] || DEFAULT_GALLERY_WALLS[0],
    [walls, activeWallId],
  )

  const artworkById = useMemo(
    () => new Map(artworks.map((a) => [String(a.id), a])),
    [artworks],
  )

  const placedIds = useMemo(
    () => new Set(placements.map((p) => String(p.artworkId))),
    [placements],
  )

  const unplacedArtworks = useMemo(
    () => artworks.filter((a) => !placedIds.has(String(a.id))),
    [artworks, placedIds],
  )

  const activeWallPlacements = useMemo(() => {
    return placements
      .filter((p) => p.wallId === activeWall.id && artworkById.has(String(p.artworkId)))
      .map((p) => {
        const artwork = artworkById.get(String(p.artworkId))
        const dim = getArtworkDimensionsCm(artwork)
        return { ...p, artwork, dim }
      })
      .sort((a, b) => a.centerXCm - b.centerXCm)
  }, [placements, activeWall.id, artworkById])

  // 隣接作品との間隔・壁端との余白をリアルタイム計算
  const spacingGuides = useMemo(() => {
    const guides = []
    if (activeWallPlacements.length === 0) return guides
    const first = activeWallPlacements[0]
    const leftGap = Math.round(first.centerXCm - first.dim.widthCm / 2)
    if (leftGap > 0) {
      guides.push({
        key: 'left-edge',
        xStart: 0,
        xEnd: first.centerXCm - first.dim.widthCm / 2,
        cm: leftGap,
      })
    }
    for (let i = 0; i < activeWallPlacements.length - 1; i += 1) {
      const cur = activeWallPlacements[i]
      const next = activeWallPlacements[i + 1]
      const curRight = cur.centerXCm + cur.dim.widthCm / 2
      const nextLeft = next.centerXCm - next.dim.widthCm / 2
      guides.push({
        key: `gap-${cur.artworkId}-${next.artworkId}`,
        xStart: curRight,
        xEnd: nextLeft,
        cm: Math.round(nextLeft - curRight),
      })
    }
    const last = activeWallPlacements[activeWallPlacements.length - 1]
    const lastRight = last.centerXCm + last.dim.widthCm / 2
    const rightGap = Math.round(activeWall.widthCm - lastRight)
    if (rightGap > 0) {
      guides.push({
        key: 'right-edge',
        xStart: lastRight,
        xEnd: activeWall.widthCm,
        cm: rightGap,
      })
    }
    return guides
  }, [activeWallPlacements, activeWall.widthCm])

  function placeArtworkOnActiveWall(artwork, dropXCm = null, dropYCm = null) {
    const dim = getArtworkDimensionsCm(artwork)
    const wallW = activeWall.widthCm
    const wallH = activeWall.heightCm
    const minX = dim.widthCm / 2
    const maxX = Math.max(minX, wallW - dim.widthCm / 2)
    const minY = dim.heightCm / 2 + 10
    const maxY = Math.max(minY, wallH - dim.heightCm / 2 - 10)

    let centerXCm = dropXCm
    if (centerXCm == null) {
      if (activeWallPlacements.length === 0) {
        centerXCm = wallW / 2
      } else {
        const last = activeWallPlacements[activeWallPlacements.length - 1]
        centerXCm = last.centerXCm + last.dim.widthCm / 2 + 40 + dim.widthCm / 2
        if (centerXCm > maxX) centerXCm = wallW / 2
      }
    }
    centerXCm = Math.round(clamp(centerXCm, minX, maxX))
    let centerYCm = dropYCm != null ? Math.round(clamp(dropYCm, minY, maxY)) : clamp(DEFAULT_EYE_HEIGHT_CM, minY, maxY)
    if (snapToEye && Math.abs(centerYCm - DEFAULT_EYE_HEIGHT_CM) <= SNAP_EYE_THRESHOLD_CM) {
      centerYCm = DEFAULT_EYE_HEIGHT_CM
    }

    setPlacements((prev) => [
      ...prev.filter((p) => String(p.artworkId) !== String(artwork.id)),
      { artworkId: String(artwork.id), wallId: activeWall.id, centerXCm, centerYCm },
    ])
    setSelectedArtworkId(String(artwork.id))
  }

  function removeArtworkFromWall(artworkId) {
    setPlacements((prev) => prev.filter((p) => String(p.artworkId) !== String(artworkId)))
    if (String(selectedArtworkId) === String(artworkId)) setSelectedArtworkId(null)
  }

  function autoDistributeWall() {
    if (activeWallPlacements.length === 0) return
    const wallW = activeWall.widthCm
    const totalArtworkW = activeWallPlacements.reduce((sum, item) => sum + item.dim.widthCm, 0)
    const count = activeWallPlacements.length
    const gap = Math.max(12, (wallW - totalArtworkW) / (count + 1))
    let cursor = Math.max(12, (wallW - (totalArtworkW + gap * (count - 1))) / 2)

    const nextById = new Map()
    for (const item of activeWallPlacements) {
      const centerXCm = Math.round(clamp(cursor + item.dim.widthCm / 2, item.dim.widthCm / 2, wallW - item.dim.widthCm / 2))
      const minY = item.dim.heightCm / 2 + 10
      const maxY = Math.max(minY, activeWall.heightCm - item.dim.heightCm / 2 - 10)
      const centerYCm = Math.round(clamp(DEFAULT_EYE_HEIGHT_CM, minY, maxY))
      nextById.set(String(item.artworkId), { centerXCm, centerYCm })
      cursor += item.dim.widthCm + gap
    }

    setPlacements((prev) => prev.map((p) => {
      if (p.wallId !== activeWall.id) return p
      const updated = nextById.get(String(p.artworkId))
      return updated ? { ...p, ...updated } : p
    }))
    setStatusMessage('選択中の壁面の作品を等間隔・目線150cmに整列しました')
  }

  function placeAllUnplaced() {
    if (!unplacedArtworks.length) return
    const wallW = activeWall.widthCm
    const wallH = activeWall.heightCm
    const allForWall = [
      ...activeWallPlacements.map((p) => p.artwork),
      ...unplacedArtworks,
    ]
    const dims = allForWall.map((a) => ({ a, dim: getArtworkDimensionsCm(a) }))
    const totalW = dims.reduce((s, x) => s + x.dim.widthCm, 0)
    const gap = Math.max(12, (wallW - totalW) / (dims.length + 1))
    let cursor = Math.max(12, (wallW - (totalW + gap * (dims.length - 1))) / 2)

    const newForWall = dims.map(({ a, dim }) => {
      const centerXCm = Math.round(clamp(cursor + dim.widthCm / 2, dim.widthCm / 2, wallW - dim.widthCm / 2))
      const minY = dim.heightCm / 2 + 10
      const maxY = Math.max(minY, wallH - dim.heightCm / 2 - 10)
      const centerYCm = Math.round(clamp(DEFAULT_EYE_HEIGHT_CM, minY, maxY))
      cursor += dim.widthCm + gap
      return { artworkId: String(a.id), wallId: activeWall.id, centerXCm, centerYCm }
    })

    const replacedIds = new Set(newForWall.map((p) => p.artworkId))
    setPlacements((prev) => [
      ...prev.filter((p) => !replacedIds.has(String(p.artworkId))),
      ...newForWall,
    ])
  }

  function updateWallField(wallId, field, value) {
    setWalls((prev) => prev.map((w) => {
      if (w.id !== wallId) return w
      if (field === 'name') return { ...w, name: value }
      const num = Math.max(180, Math.min(2000, Number(value) || 300))
      return { ...w, [field]: num }
    }))
  }

  function addWall() {
    const idx = walls.length + 1
    const newWall = {
      id: `wall-${Date.now().toString(36)}`,
      name: `壁面 ${idx}`,
      widthCm: 600,
      heightCm: 280,
      order: walls.length,
    }
    setWalls((prev) => [...prev, newWall])
    setActiveWallId(newWall.id)
  }

  function removeWall(wallId) {
    if (walls.length <= 1) return
    const nextWalls = walls.filter((w) => w.id !== wallId)
    setWalls(nextWalls)
    setPlacements((prev) => prev.filter((p) => p.wallId !== wallId))
    if (activeWallId === wallId) setActiveWallId(nextWalls[0].id)
  }

  function handlePlacedPointerDown(e, item) {
    e.preventDefault()
    e.stopPropagation()
    setSelectedArtworkId(String(item.artworkId))
    const canvasRect = wallCanvasRef.current?.getBoundingClientRect()
    if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) return

    dragStateRef.current = {
      artworkId: String(item.artworkId),
      dim: item.dim,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXCm: item.centerXCm,
      startYCm: item.centerYCm,
      pxPerCmX: canvasRect.width / activeWall.widthCm,
      pxPerCmY: canvasRect.height / activeWall.heightCm,
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function handlePlacedPointerMove(e) {
    const drag = dragStateRef.current
    if (!drag) return
    e.preventDefault()
    const dxCm = (e.clientX - drag.startClientX) / drag.pxPerCmX
    const dyCm = -(e.clientY - drag.startClientY) / drag.pxPerCmY

    const minX = drag.dim.widthCm / 2
    const maxX = Math.max(minX, activeWall.widthCm - drag.dim.widthCm / 2)
    const minY = drag.dim.heightCm / 2 + 8
    const maxY = Math.max(minY, activeWall.heightCm - drag.dim.heightCm / 2 - 8)

    const nextX = Math.round(clamp(drag.startXCm + dxCm, minX, maxX))
    let nextY = Math.round(clamp(drag.startYCm + dyCm, minY, maxY))
    const snapped = snapToEye && Math.abs(nextY - DEFAULT_EYE_HEIGHT_CM) <= SNAP_EYE_THRESHOLD_CM
    if (snapped) nextY = DEFAULT_EYE_HEIGHT_CM
    setSnappedEyeActive(snapped)

    setPlacements((prev) => prev.map((p) => (
      String(p.artworkId) === drag.artworkId
        ? { ...p, centerXCm: nextX, centerYCm: nextY }
        : p
    )))
  }

  function handlePlacedPointerUp() {
    dragStateRef.current = null
    setSnappedEyeActive(false)
  }

  function handleCanvasDrop(e) {
    e.preventDefault()
    const artworkId = e.dataTransfer.getData('text/artoir-artwork-id')
    if (!artworkId) return
    const artwork = artworkById.get(artworkId)
    if (!artwork) return
    const rect = wallCanvasRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      placeArtworkOnActiveWall(artwork)
      return
    }
    const xCm = ((e.clientX - rect.left) / rect.width) * activeWall.widthCm
    const yCm = ((rect.bottom - e.clientY) / rect.height) * activeWall.heightCm
    placeArtworkOnActiveWall(artwork, xCm, yCm)
  }

  async function handleSave() {
    if (!exhibitionId) return
    setSaving(true)
    setStatusMessage('')
    setErrorMessage('')
    try {
      const result = await saveExhibitionLayoutConfig(supabase, exhibitionId, {
        spaceTheme,
        walls: walls.map((w, idx) => ({ ...w, order: idx })),
        placements,
      })
      setStatusMessage(
        result.warning || 'レイアウトを保存しました。公開ページの「3D空間で巡る」に即時反映されます。',
      )
    } catch (err) {
      setErrorMessage(err?.message || '保存に失敗しました')
    } finally {
      setSaving(false)
    }
  }

  const selectedPlacement = activeWallPlacements.find((p) => String(p.artworkId) === String(selectedArtworkId)) || null
  const publicHref = exhibition?.slug
    ? exhibition.profiles?.slug
      ? profileExhibitionPath(exhibition.profiles.slug, exhibition.slug)
      : exhibition.organizations?.slug
        ? `/${exhibition.organizations.slug}/exhibition/${exhibition.slug}`
        : ''
    : ''
  const backDashHref = exhibition?.profiles?.slug
    ? `${profilePath(exhibition.profiles.slug)}/dashboard/exhibitions/${exhibitionId}/artworks`
    : exhibition?.organizations?.slug
      ? `/${exhibition.organizations.slug}/dashboard/exhibitions/${exhibitionId}/artworks`
      : '/studio'

  if (loading) return <div className="ui-page-shell" />

  return (
    <div className="ui-page-shell">
      <Header activeTab="studio" />
      <main className="ui-app-main artoir-sim-main">
        {/* ヘッダー */}
        <div className="artoir-sim-header">
          <div>
            <Link to={backDashHref} className="ui-back-link">← 作品管理へ戻る</Link>
            <h1 className="artoir-sim-title">
              {exhibition?.title || '展覧会'} — 搬入レイアウトシミュレーター
            </h1>
            <p className="artoir-sim-sub">
              壁面寸法（cm）と作品配置を2D立面図で設計し、そのまま公開ページの3D展示室へ反映できます。
            </p>
          </div>
          <div className="artoir-sim-header-actions">
            {publicHref && (
              <Link to={`${publicHref}/3d`} className="ui-btn ui-btn--ghost" target="_blank" rel="noreferrer">
                公開3Dを開く ↗
              </Link>
            )}
            <button
              type="button"
              className="ui-btn ui-btn--secondary"
              disabled={artworks.length === 0}
              onClick={() => setPreview3D(true)}
            >
              <Icon name="cube" size={16} />
              <span>3Dで確認</span>
            </button>
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              disabled={saving}
              onClick={handleSave}
            >
              {saving ? '保存中…' : 'レイアウトを保存'}
            </button>
          </div>
        </div>

        {statusMessage && <div className="ui-alert ui-alert--success" style={{ marginBottom: 16 }}>{statusMessage}</div>}
        {errorMessage && <div className="ui-alert ui-alert--error" style={{ marginBottom: 16 }}>{errorMessage}</div>}

        {/* 壁面定義 & 空間テーマバー */}
        <section className="artoir-sim-wall-bar">
          <div className="artoir-sim-wall-tabs">
            {walls.map((w) => {
              const count = placements.filter((p) => p.wallId === w.id).length
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`artoir-sim-wall-tab ${w.id === activeWall.id ? 'is-active' : ''}`}
                  onClick={() => setActiveWallId(w.id)}
                >
                  <span>{w.name}</span>
                  <span className="artoir-sim-wall-tab-dim">{w.widthCm}×{w.heightCm}cm · {count}</span>
                </button>
              )
            })}
            <button type="button" className="artoir-sim-wall-add" onClick={addWall}>
              + 壁面を追加
            </button>
          </div>

          <div className="artoir-sim-wall-props">
            <label className="artoir-sim-inline-input">
              <span>壁面名</span>
              <input
                value={activeWall.name}
                onChange={(e) => updateWallField(activeWall.id, 'name', e.target.value)}
              />
            </label>
            <label className="artoir-sim-inline-input">
              <span>幅 (cm)</span>
              <input
                type="number"
                min="180"
                max="2000"
                step="10"
                value={activeWall.widthCm}
                onChange={(e) => updateWallField(activeWall.id, 'widthCm', e.target.value)}
              />
            </label>
            <label className="artoir-sim-inline-input">
              <span>高さ (cm)</span>
              <input
                type="number"
                min="180"
                max="600"
                step="10"
                value={activeWall.heightCm}
                onChange={(e) => updateWallField(activeWall.id, 'heightCm', e.target.value)}
              />
            </label>
            <div className="artoir-sim-inline-input">
              <span>空間テーマ</span>
              <div className="artoir-theme-pills">
                {SPACE_THEME_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`artoir-theme-pill ${spaceTheme === t.id ? 'is-active' : ''}`}
                    onClick={() => setSpaceTheme(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {walls.length > 1 && (
              <button
                type="button"
                className="ui-btn ui-btn--ghost"
                onClick={() => removeWall(activeWall.id)}
                style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
              >
                この壁を削除
              </button>
            )}
          </div>
        </section>

        {/* エディタ本体（左: 未配置パレット / 右: 2D立面図） */}
        <div className="artoir-sim-workspace">
          <aside className="artoir-sim-palette">
            <div className="artoir-sim-palette-head">
              <h2>未配置の作品 ({unplacedArtworks.length})</h2>
              {unplacedArtworks.length > 0 && (
                <button type="button" className="artoir-text-action" onClick={placeAllUnplaced}>
                  すべて配置
                </button>
              )}
            </div>
            <p className="artoir-sim-palette-hint">
              クリックまたはドラッグして壁面へ配置
            </p>
            <div className="artoir-sim-palette-list">
              {unplacedArtworks.map((a) => {
                const dim = getArtworkDimensionsCm(a)
                return (
                  <button
                    key={a.id}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/artoir-artwork-id', String(a.id))}
                    onClick={() => placeArtworkOnActiveWall(a)}
                    className="artoir-sim-palette-item"
                  >
                    <img src={getThumbnailUrl(a.image_url, 160)} alt="" className="artoir-sim-palette-thumb" />
                    <div className="artoir-sim-palette-info">
                      <div className="artoir-sim-palette-name">{a.title?.trim() || '無題'}</div>
                      <div className="artoir-sim-palette-dim">
                        {formatDimensionsCm(a) || `仮 ${dim.heightCm}×${dim.widthCm} cm`}
                      </div>
                    </div>
                  </button>
                )
              })}
              {unplacedArtworks.length === 0 && (
                <div className="artoir-sim-palette-empty">
                  すべての作品が壁面に配置されています
                </div>
              )}
            </div>
          </aside>

          <section className="artoir-sim-stage-panel">
            <div className="artoir-sim-stage-tools">
              <label className="artoir-checkbox-row" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={snapToEye}
                  onChange={(e) => setSnapToEye(e.target.checked)}
                />
                <span>目線ライン（{DEFAULT_EYE_HEIGHT_CM}cm）へ自動スナップ</span>
              </label>

              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                disabled={activeWallPlacements.length === 0}
                onClick={autoDistributeWall}
              >
                均等配置 (Auto-Distribute)
              </button>
            </div>

            {/* 2D エレベーションキャンバス */}
            <div className="artoir-sim-canvas-outer">
              <div
                ref={wallCanvasRef}
                className={`artoir-sim-canvas is-theme-${spaceTheme}`}
                style={{ aspectRatio: `${activeWall.widthCm} / ${activeWall.heightCm}` }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleCanvasDrop}
                onClick={() => setSelectedArtworkId(null)}
              >
                {/* 目線150cmガイドライン */}
                <div
                  className={`artoir-sim-eyeline ${snappedEyeActive ? 'is-snapped' : ''}`}
                  style={{ bottom: `${(DEFAULT_EYE_HEIGHT_CM / activeWall.heightCm) * 100}%` }}
                >
                  <span>目線 {DEFAULT_EYE_HEIGHT_CM}cm</span>
                </div>

                {/* 間隔（cm）リアルタイムガイド */}
                {spacingGuides.map((g) => {
                  const leftPct = (g.xStart / activeWall.widthCm) * 100
                  const widthPct = ((g.xEnd - g.xStart) / activeWall.widthCm) * 100
                  if (widthPct <= 0) return null
                  return (
                    <div
                      key={g.key}
                      className={`artoir-sim-gap-guide ${g.cm < 0 ? 'is-overlap' : ''}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    >
                      <span>{g.cm}cm</span>
                    </div>
                  )
                })}

                {/* 配置された作品群 */}
                {activeWallPlacements.map((item) => {
                  const wPct = (item.dim.widthCm / activeWall.widthCm) * 100
                  const hPct = (item.dim.heightCm / activeWall.heightCm) * 100
                  const leftPct = ((item.centerXCm - item.dim.widthCm / 2) / activeWall.widthCm) * 100
                  const bottomPct = ((item.centerYCm - item.dim.heightCm / 2) / activeWall.heightCm) * 100
                  const isSelected = String(selectedArtworkId) === String(item.artworkId)

                  return (
                    <div
                      key={item.artworkId}
                      className={`artoir-sim-placed ${isSelected ? 'is-selected' : ''}`}
                      style={{
                        left: `${leftPct}%`,
                        bottom: `${bottomPct}%`,
                        width: `${wPct}%`,
                        height: `${hPct}%`,
                      }}
                      onPointerDown={(e) => handlePlacedPointerDown(e, item)}
                      onPointerMove={handlePlacedPointerMove}
                      onPointerUp={handlePlacedPointerUp}
                      onPointerCancel={handlePlacedPointerUp}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <img
                        src={getThumbnailUrl(item.artwork.image_url, 320)}
                        alt={item.artwork.title || ''}
                        draggable={false}
                      />
                      <span className="artoir-sim-placed-tag">
                        {item.dim.widthCm}×{item.dim.heightCm}
                      </span>
                    </div>
                  )
                })}

                {/* 巾木（8cm） */}
                <div
                  className="artoir-sim-baseboard"
                  style={{ height: `${(8 / activeWall.heightCm) * 100}%` }}
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* 選択作品の精密座標調整バー */}
            {selectedPlacement && (
              <div className="artoir-sim-inspector">
                <div className="artoir-sim-inspector-title">
                  {selectedPlacement.artwork.title?.trim() || '無題の作品'}
                  <span>（{selectedPlacement.dim.heightCm} × {selectedPlacement.dim.widthCm} cm）</span>
                </div>
                <div className="artoir-sim-inspector-fields">
                  <label className="artoir-sim-inline-input">
                    <span>左端から中心 X (cm)</span>
                    <input
                      type="number"
                      value={selectedPlacement.centerXCm}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        if (!Number.isFinite(val)) return
                        setPlacements((prev) => prev.map((p) => (
                          String(p.artworkId) === String(selectedPlacement.artworkId)
                            ? { ...p, centerXCm: Math.round(val) }
                            : p
                        )))
                      }}
                    />
                  </label>
                  <label className="artoir-sim-inline-input">
                    <span>床から中心 Y (cm)</span>
                    <input
                      type="number"
                      value={selectedPlacement.centerYCm}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        if (!Number.isFinite(val)) return
                        setPlacements((prev) => prev.map((p) => (
                          String(p.artworkId) === String(selectedPlacement.artworkId)
                            ? { ...p, centerYCm: Math.round(val) }
                            : p
                        )))
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="ui-btn ui-btn--danger"
                    style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                    onClick={() => removeArtworkFromWall(selectedPlacement.artworkId)}
                  >
                    壁から外す
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* 即時3Dプレビュー */}
        {preview3D && artworks.length > 0 && (
          <Suspense fallback={null}>
            <Exhibition3DGalleryView
              artworks={artworks}
              exhibitionTitle={`${exhibition?.title || '展覧会'}（3Dプレビュー）`}
              spaceTheme={spaceTheme}
              customWalls={placements.length > 0 ? walls : null}
              customPlacements={placements.length > 0 ? placements : null}
              onClose={() => setPreview3D(false)}
              onOpenArtwork={() => {}}
              hasOpenArtwork={false}
            />
          </Suspense>
        )}
      </main>
      <BottomNav active="studio" />
    </div>
  )
}
