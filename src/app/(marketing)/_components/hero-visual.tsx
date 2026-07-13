import { getTranslations } from "next-intl/server"

/**
 * Synthesized hero product visual (FT-110, decision 1) — a "raw DXF → finished nesting report" mock built
 * from real markup + inline SVG using the design tokens (no screenshot, no external asset, themes in
 * dark + light). Used as the {@link MediaSlot} fallback; a real screenshot replaces it later. The metric
 * values are illustrative sample data (like a chart's data points); all labels come from i18n.
 */
const METRICS: readonly { key: string; value: string; accent?: boolean }[] = [
  { key: "utilization", value: "48.8%", accent: true },
  { key: "waste", value: "51.2%" },
  { key: "weight", value: "3.38 kg" },
  { key: "materialCost", value: "€182.45" },
]

export async function HeroVisual() {
  const t = await getTranslations("marketing.hero.visual")

  return (
    <div className="flex h-full w-full flex-col gap-3 rounded-2xl border border-border bg-gradient-to-br from-muted/60 to-background p-3 shadow-sm sm:p-4">
      <div className="grid flex-1 gap-3 sm:grid-cols-2">
        {/* Raw DXF panel */}
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
          <PanelLabel>{t("dxfLabel")}</PanelLabel>
          <svg
            viewBox="0 0 120 96"
            className="w-full flex-1 text-muted-foreground"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
                <path d="M12 0H0V12" className="stroke-border" strokeWidth="0.5" />
              </pattern>
            </defs>
            <rect x="0" y="0" width="120" height="96" fill="url(#grid)" />
            <rect
              x="10"
              y="12"
              width="34"
              height="24"
              rx="2"
              className="stroke-primary"
              strokeWidth="1.5"
            />
            <circle cx="82" cy="26" r="14" className="stroke-primary" strokeWidth="1.5" />
            <path
              d="M12 56 h30 v14 h-16 v16 h-14 Z"
              className="stroke-primary"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect
              x="66"
              y="54"
              width="40"
              height="30"
              rx="2"
              className="stroke-primary"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* Nesting report panel */}
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
          <PanelLabel>{t("reportLabel")}</PanelLabel>
          <svg viewBox="0 0 120 96" className="w-full text-primary" fill="none" aria-hidden="true">
            <rect
              x="4"
              y="4"
              width="112"
              height="88"
              rx="3"
              className="stroke-border"
              strokeWidth="1"
            />
            {[
              [10, 10, 30, 22],
              [44, 10, 30, 22],
              [78, 10, 30, 34],
              [10, 36, 26, 20],
              [40, 36, 34, 20],
              [10, 60, 40, 26],
              [54, 48, 54, 38],
            ].map(([x, y, w, h], i) => (
              <rect
                key={i}
                x={x}
                y={y}
                width={w}
                height={h}
                rx="2"
                className="fill-primary/15 stroke-primary"
                strokeWidth="1.2"
              />
            ))}
          </svg>
        </div>
      </div>

      {/* Metric chips */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {METRICS.map((m) => (
          <div key={m.key} className="rounded-lg border border-border bg-card px-3 py-2">
            <div className="text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">
              {t(m.key)}
            </div>
            <div
              className={
                m.accent
                  ? "text-base font-semibold text-primary"
                  : "text-base font-semibold text-foreground"
              }
            >
              {m.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function PanelLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="size-1.5 rounded-full bg-primary" />
      <span className="text-xs font-medium text-muted-foreground">{children}</span>
    </div>
  )
}
