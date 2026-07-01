"use client"

import { useEffect } from "react"

import { logger } from "@/lib/logger"

/**
 * Global error boundary (FT-000 · R6).
 *
 * The only boundary that catches errors thrown in the root layout itself; it
 * replaces the whole document, so it renders its own <html>/<body> and cannot rely
 * on the theme/i18n providers or app CSS. English-only, inline-styled neutral
 * fallback by design (documented in the R6 plan). No `metadata` export.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    logger.error(error)
  }, [error])

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1.5rem",
          padding: "1.5rem",
          textAlign: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#0a0a0a",
          color: "#fafafa",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 600, margin: "0 0 0.5rem" }}>
            Something went wrong
          </h1>
          <p style={{ margin: 0, color: "#a1a1a1", fontSize: "0.875rem" }}>
            An unexpected error occurred. Please try again.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          style={{
            cursor: "pointer",
            borderRadius: "0.5rem",
            border: "none",
            padding: "0.5rem 1rem",
            fontSize: "0.875rem",
            fontWeight: 500,
            background: "#fafafa",
            color: "#0a0a0a",
          }}
        >
          Try again
        </button>
      </body>
    </html>
  )
}
