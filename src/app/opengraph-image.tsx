import { ImageResponse } from "next/og"

/**
 * Default OpenGraph / Twitter card image (FT-110), generated on-brand with `next/og` — no external asset,
 * no missing-image risk. Applies site-wide to any route without its own. Single-language by design (the
 * file-convention image isn't locale-negotiated); the marketing copy here is the English headline.
 * Colors are the dark palette rendered to hex (ImageResponse can't read CSS custom properties).
 */
export const alt = "Plate Optimizer — DXF nesting & material estimation"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#0a0a0a",
        color: "#fafafa",
        padding: "80px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
        <div
          style={{
            display: "flex",
            width: "64px",
            height: "64px",
            borderRadius: "16px",
            border: "4px solid #2f6fed",
            padding: "10px",
            gap: "6px",
            flexWrap: "wrap",
            alignContent: "flex-start",
          }}
        >
          <div
            style={{ width: "16px", height: "16px", borderRadius: "3px", background: "#2f6fed" }}
          />
          <div
            style={{
              width: "16px",
              height: "12px",
              borderRadius: "3px",
              background: "#2f6fed",
              opacity: 0.7,
            }}
          />
          <div
            style={{
              width: "16px",
              height: "16px",
              borderRadius: "3px",
              background: "#2f6fed",
              opacity: 0.7,
            }}
          />
        </div>
        <div style={{ fontSize: "36px", fontWeight: 600 }}>Plate Optimizer</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        <div style={{ fontSize: "68px", fontWeight: 700, lineHeight: 1.1, maxWidth: "900px" }}>
          Quote laser cutting jobs in minutes, not hours.
        </div>
        <div style={{ fontSize: "32px", color: "#a1a1a1" }}>
          DXF → Optimized nesting → Material metrics → Professional reports
        </div>
      </div>
    </div>,
    { ...size },
  )
}
