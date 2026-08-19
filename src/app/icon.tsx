import { ImageResponse } from "next/og"

/**
 * Favicon (FT-110), generated with `next/og` from the brand "nesting" motif — no static asset to ship or
 * keep in sync. 32×32 rounded blue tile with two packed cells (parts on a sheet).
 */
export const size = { width: 32, height: 32 }
export const contentType = "image/png"

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexWrap: "wrap",
        alignContent: "center",
        justifyContent: "center",
        gap: "3px",
        padding: "6px",
        background: "#2f6fed",
        borderRadius: "7px",
      }}
    >
      <div style={{ width: "9px", height: "9px", borderRadius: "2px", background: "#ffffff" }} />
      <div
        style={{
          width: "9px",
          height: "9px",
          borderRadius: "2px",
          background: "#ffffff",
          opacity: 0.6,
        }}
      />
      <div
        style={{
          width: "9px",
          height: "9px",
          borderRadius: "2px",
          background: "#ffffff",
          opacity: 0.6,
        }}
      />
      <div style={{ width: "9px", height: "9px", borderRadius: "2px", background: "#ffffff" }} />
    </div>,
    { ...size },
  )
}
