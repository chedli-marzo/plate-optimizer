import { getTranslations } from "next-intl/server"

/**
 * Synthesized nesting-report preview (FT-110, decision 1) for the sample-report page — a document-styled
 * mock built from markup + inline SVG using design tokens (no PDF, no screenshot). Illustrative sample
 * values; all labels from i18n. A real screenshot/PDF can replace this later via a {@link MediaSlot}.
 */
const METRICS: readonly { key: string; value: string; accent?: boolean }[] = [
  { key: "utilization", value: "48.8%", accent: true },
  { key: "waste", value: "51.2%" },
  { key: "weight", value: "3.38 kg" },
  { key: "materialCost", value: "€182.45" },
]

export async function ReportMockup() {
  const t = await getTranslations("marketing")
  const v = await getTranslations("marketing.hero.visual")

  return (
    <div className="mx-auto w-full max-w-3xl rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide text-primary uppercase">
            {v("reportLabel")}
          </span>
          <h3 className="text-lg font-semibold text-foreground">{t("sampleReport.project")}</h3>
        </div>
        <span className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground">
          PDF
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 py-5 sm:grid-cols-4">
        {METRICS.map((m) => (
          <div key={m.key} className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">
              {v(m.key)}
            </div>
            <div
              className={
                m.accent
                  ? "text-lg font-semibold text-primary"
                  : "text-lg font-semibold text-foreground"
              }
            >
              {m.value}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {t("sampleReport.layoutTitle")}
        </span>
        <svg
          viewBox="0 0 240 100"
          className="w-full rounded-lg border border-border bg-background text-primary"
          fill="none"
          aria-hidden="true"
        >
          {[
            [8, 8, 60, 40],
            [72, 8, 60, 40],
            [136, 8, 44, 84],
            [184, 8, 48, 40],
            [8, 52, 40, 40],
            [52, 52, 80, 40],
            [184, 52, 48, 40],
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

      <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-sm">
        <span className="text-muted-foreground">{t("sampleReport.sheetsLabel")}</span>
        <span className="font-semibold text-foreground">2</span>
      </div>
    </div>
  )
}
