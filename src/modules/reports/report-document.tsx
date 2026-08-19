/**
 * The PDF cutting report (FT-080 · R1) — a `@react-pdf/renderer` `<Document>` built purely from a
 * {@link ReportModel} + a {@link ReportLabels} bundle. Presentation-only: it draws the geometry
 * `toSheetLayout` already computed (via {@link sheetPdfDrawing}); it performs no coordinate math and knows
 * nothing about how the layout was produced. Print palette from the shared theme. Deterministic — a pure
 * function of `(model, labels)`; no clock, no RNG.
 *
 * This is the ONLY module that imports the PDF engine — the service/route go through `renderReportPdf`.
 */
import { Document, G, Page, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer"

import { PART_STROKE_WIDTH, PDF_COLORS, SHEET_STROKE_WIDTH } from "@/shared/reporting/theme"

import type { ReportLabels } from "./report-labels"
import type { ReportModel } from "./report-model"
import { sheetPdfDrawing } from "./sheet-pdf-geometry"

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, color: PDF_COLORS.text, fontFamily: "Helvetica" },
  title: { fontSize: 20, color: PDF_COLORS.heading, marginBottom: 4, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 11, color: PDF_COLORS.muted, marginBottom: 16 },
  section: { marginBottom: 16 },
  heading: {
    fontSize: 12,
    color: PDF_COLORS.heading,
    marginBottom: 6,
    fontFamily: "Helvetica-Bold",
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.border,
    paddingBottom: 3,
  },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  label: { color: PDF_COLORS.muted },
  value: { color: PDF_COLORS.text },
  caption: { fontSize: 9, color: PDF_COLORS.muted, marginTop: 6 },
  svg: { width: "100%", height: 340 },
})

const pct = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`
const num = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2))

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  )
}

export function ReportDocument({ model, labels }: { model: ReportModel; labels: ReportLabels }) {
  const { summary, metrics, material, cost, layout } = model
  const cost$ = cost.estimatedCost === null ? labels.notComputed : num(cost.estimatedCost)
  const perKg = cost.pricingMode === "PER_KG"
  // The cost basis chosen for the run decides which rate + base-quantity rows appear.
  const rate = perKg ? cost.pricePerKg : cost.pricePerSheet
  const rate$ = rate === null ? labels.notComputed : num(rate)
  const rateLabel = perKg ? labels.pricePerKg : labels.pricePerSheet
  const baseLabel = perKg ? labels.weight : labels.sheetsRequired
  const base$ = perKg ? `${cost.estimatedWeight.toFixed(2)} kg` : String(cost.sheetsRequired)

  return (
    <Document title={`${labels.title} — ${summary.projectName}`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{labels.title}</Text>
        <Text style={styles.subtitle}>{summary.projectName}</Text>

        <View style={styles.section}>
          <Text style={styles.heading}>{labels.projectHeading}</Text>
          <Line label={labels.status} value={summary.status} />
          <Line label={labels.runAt} value={summary.runAt.toISOString().slice(0, 10)} />
          <Line label={labels.mode} value={`${summary.mode} (${summary.algorithmVersion})`} />
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>{labels.metricsHeading}</Text>
          <Line label={labels.utilization} value={pct(metrics.utilization)} />
          <Line label={labels.waste} value={`${metrics.wastePercent.toFixed(1)}%`} />
          <Line label={labels.sheetsRequired} value={String(metrics.sheetsRequired)} />
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>{labels.materialHeading}</Text>
          <Line label={labels.materialName} value={material.material ?? labels.notSpecified} />
          <Line
            label={labels.sheetSize}
            value={`${num(material.sheetWidth)} × ${num(material.sheetHeight)} mm`}
          />
          <Line label={labels.thickness} value={`${num(material.sheetThickness)} mm`} />
          <Line label={labels.density} value={`${num(material.materialDensity)} kg/m³`} />
          <Line label={labels.weight} value={`${material.estimatedWeight.toFixed(2)} kg`} />
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>{labels.costHeading}</Text>
          <Line label={rateLabel} value={rate$} />
          <Line label={baseLabel} value={base$} />
          <Line label={labels.totalCost} value={cost$} />
        </View>
      </Page>

      {layout.sheets.map((sheet) => {
        const draw = sheetPdfDrawing(sheet, layout)
        return (
          <Page key={sheet.index} size="A4" style={styles.page}>
            <Text style={styles.heading}>{labels.sheet(sheet.index + 1)}</Text>
            <Svg viewBox={draw.viewBox} style={styles.svg}>
              <G>
                <Rect
                  x={draw.sheet.x}
                  y={draw.sheet.y}
                  width={draw.sheet.width}
                  height={draw.sheet.height}
                  fill={PDF_COLORS.sheetFill}
                  stroke={PDF_COLORS.sheetStroke}
                  strokeWidth={SHEET_STROKE_WIDTH}
                />
                {draw.margin ? (
                  <Rect
                    x={draw.margin.x}
                    y={draw.margin.y}
                    width={draw.margin.width}
                    height={draw.margin.height}
                    fill="none"
                    stroke={PDF_COLORS.margin}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                ) : null}
                {draw.parts.map((part, index) => (
                  <Path
                    key={`${part.partId}-${index}`}
                    d={part.d}
                    fill={PDF_COLORS.partFill}
                    stroke={PDF_COLORS.partStroke}
                    strokeWidth={PART_STROKE_WIDTH}
                  />
                ))}
              </G>
            </Svg>
            <Text style={styles.caption}>
              {labels.sheetUtilization}: {pct(sheet.utilization)}
            </Text>
          </Page>
        )
      })}
    </Document>
  )
}
