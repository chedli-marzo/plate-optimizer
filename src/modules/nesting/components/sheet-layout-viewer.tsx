"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Maximize, ZoomIn, ZoomOut } from "lucide-react"

import { Button } from "@/components/ui/button"

import { cn } from "@/lib/utils"

/**
 * Sheet-layout viewer (FT-070 · R2) — a thin **client** shell that owns ONLY viewport state (zoom, pan,
 * active sheet). It never fetches, never touches geometry, and does no layout math: the sheets arrive as
 * pre-rendered RSC `<svg>` documents via {@link renderedSheets} (a named prop, not `children`, so the API
 * says what it is), and the shell just applies a CSS `translate()/scale()` to the wrapper and toggles
 * which sheet is visible. All translated strings arrive via `labels` — the shell stays translation-free.
 *
 * Zoom is cursor-anchored (the point under the pointer stays fixed) and clamped; pan is pointer-drag or
 * arrow keys; **reset** restores the fitted view. Multi-sheet jobs get a tablist; every sheet is already
 * rendered (no refetch on navigation). Keyboard-operable + `aria`-labeled, dark-mode + responsive.
 */
const MIN_ZOOM = 0.2
const MAX_ZOOM = 8
const ZOOM_STEP = 1.2
const PAN_KEY_STEP = 40 // px per arrow press

interface Viewport {
  readonly k: number
  readonly tx: number
  readonly ty: number
}

const INITIAL: Viewport = { k: 1, tx: 0, ty: 0 }
const clampZoom = (k: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k))

export function SheetLayoutViewer({
  sheets,
  renderedSheets,
  labels,
  className,
}: {
  sheets: readonly { index: number; label: string }[]
  renderedSheets: readonly React.ReactNode[]
  labels: { zoomIn: string; zoomOut: string; reset: string; sheetTablist: string }
  className?: string
}) {
  const [active, setActive] = useState(0)
  const [view, setView] = useState<Viewport>(INITIAL)
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragging = useRef<{ startX: number; startY: number; tx: number; ty: number } | null>(null)

  const reset = useCallback(() => setView(INITIAL), [])
  const selectSheet = useCallback((index: number) => {
    setActive(index)
    setView(INITIAL) // a fresh sheet starts framed
  }, [])

  // Zoom by `factor` keeping the content point under (cx,cy) — viewport-local px — fixed.
  const zoomAround = useCallback((factor: number, cx: number, cy: number) => {
    setView((prev) => {
      const k = clampZoom(prev.k * factor)
      if (k === prev.k) return prev
      const scale = k / prev.k
      return { k, tx: cx - scale * (cx - prev.tx), ty: cy - scale * (cy - prev.ty) }
    })
  }, [])

  const centerOf = (): { cx: number; cy: number } => {
    const rect = viewportRef.current?.getBoundingClientRect()
    return { cx: (rect?.width ?? 0) / 2, cy: (rect?.height ?? 0) / 2 }
  }

  // Wheel zoom — attached manually as non-passive so preventDefault stops page scroll.
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      zoomAround(
        e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP,
        e.clientX - rect.left,
        e.clientY - rect.top,
      )
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoomAround])

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragging.current = { startX: e.clientX, startY: e.clientY, tx: view.tx, ty: view.ty }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragging.current
    if (!d) return
    setView((prev) => ({
      ...prev,
      tx: d.tx + (e.clientX - d.startX),
      ty: d.ty + (e.clientY - d.startY),
    }))
  }
  const endDrag = (e: React.PointerEvent) => {
    dragging.current = null
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const { cx, cy } = centerOf()
    switch (e.key) {
      case "+":
      case "=":
        e.preventDefault()
        zoomAround(ZOOM_STEP, cx, cy)
        break
      case "-":
        e.preventDefault()
        zoomAround(1 / ZOOM_STEP, cx, cy)
        break
      case "0":
        e.preventDefault()
        reset()
        break
      case "ArrowUp":
        e.preventDefault()
        setView((p) => ({ ...p, ty: p.ty + PAN_KEY_STEP }))
        break
      case "ArrowDown":
        e.preventDefault()
        setView((p) => ({ ...p, ty: p.ty - PAN_KEY_STEP }))
        break
      case "ArrowLeft":
        e.preventDefault()
        setView((p) => ({ ...p, tx: p.tx + PAN_KEY_STEP }))
        break
      case "ArrowRight":
        e.preventDefault()
        setView((p) => ({ ...p, tx: p.tx - PAN_KEY_STEP }))
        break
    }
  }

  const multiSheet = renderedSheets.length > 1

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {multiSheet ? (
          <div role="tablist" aria-label={labels.sheetTablist} className="flex flex-wrap gap-1">
            {sheets.map((sheet, index) => (
              <Button
                key={sheet.index}
                type="button"
                role="tab"
                aria-selected={index === active}
                variant={index === active ? "default" : "outline"}
                size="sm"
                onClick={() => selectSheet(index)}
              >
                {sheet.label}
              </Button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1">
          <span className="mr-1 text-sm tabular-nums text-muted-foreground" aria-hidden>
            {Math.round(view.k * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={labels.zoomOut}
            onClick={() => {
              const { cx, cy } = centerOf()
              zoomAround(1 / ZOOM_STEP, cx, cy)
            }}
          >
            <ZoomOut aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={labels.zoomIn}
            onClick={() => {
              const { cx, cy } = centerOf()
              zoomAround(ZOOM_STEP, cx, cy)
            }}
          >
            <ZoomIn aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={labels.reset}
            onClick={reset}
          >
            <Maximize aria-hidden />
          </Button>
        </div>
      </div>

      <div
        ref={viewportRef}
        role="group"
        aria-label={labels.sheetTablist}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className="relative h-112 w-full cursor-grab touch-none overflow-hidden rounded-md border bg-background active:cursor-grabbing"
      >
        <div
          className="h-full w-full origin-top-left"
          style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})` }}
        >
          {renderedSheets.map((node, index) => (
            <div
              key={sheets[index]?.index ?? index}
              className={cn("h-full w-full", index === active ? "block" : "hidden")}
            >
              {node}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
