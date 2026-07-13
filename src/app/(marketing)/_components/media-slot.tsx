import Image from "next/image"
import type { ReactNode } from "react"

/**
 * Swappable media slot (FT-110, decision 1). When `src` is set (a real screenshot in `public/`), renders
 * it via `next/image` at fixed dimensions (no CLS). When `src` is null, renders the synthesized
 * `fallback` visual inside a labelled `role="img"` box — so screen readers get the same `alt` either way.
 * `width`/`height` fix the aspect ratio in both cases. Server-safe.
 */
export function MediaSlot({
  src,
  alt,
  width,
  height,
  className,
  fallback,
}: {
  src: string | null
  alt: string
  width: number
  height: number
  className?: string
  fallback: ReactNode
}) {
  if (src) {
    return (
      <Image src={src} alt={alt} width={width} height={height} className={className} priority />
    )
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={className}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      {fallback}
    </div>
  )
}
