import { useEffect, useRef } from 'react'

/**
 * 視線の余韻（GazeHeatmapOverlay）。
 * 32x32 集計グリッドを和紙に滲む朱〜琥珀色のガウシアンぼかしでキャンバス描画する。
 * デフォルトOFF・鑑賞を邪魔しない globalAlpha: 0.35。
 */
export default function GazeHeatmapOverlay({ grid, width, height, visible = false }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !visible || !grid?.cells?.length) return

    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, w, h)

    const gw = grid.gridWidth || 32
    const gh = grid.gridHeight || 32
    const cellW = w / gw
    const cellH = h / gh
    const radius = Math.max(cellW, cellH) * 2.1

    ctx.save()
    ctx.globalAlpha = 0.35
    if ('filter' in ctx) ctx.filter = `blur(${Math.max(4, Math.round(Math.min(w, h) * 0.018))}px)`

    for (let gy = 0; gy < gh; gy += 1) {
      for (let gx = 0; gx < gw; gx += 1) {
        const val = grid.cells[gy * gw + gx] || 0
        if (val < 0.05) continue

        const cx = (gx + 0.5) * cellW
        const cy = (gy + 0.5) * cellH
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
        // 和紙に滲む朱〜琥珀色のグラデーション
        grad.addColorStop(0, `rgba(184, 74, 50, ${Math.min(0.95, val * 0.9)})`)
        grad.addColorStop(0.5, `rgba(217, 134, 62, ${Math.min(0.6, val * 0.55)})`)
        grad.addColorStop(1, 'rgba(217, 134, 62, 0)')

        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }, [grid, width, height, visible])

  if (!visible) return null

  return (
    <canvas
      ref={canvasRef}
      className="artoir-gaze-canvas"
      aria-label="視線の余韻ヒートマップ"
    />
  )
}
