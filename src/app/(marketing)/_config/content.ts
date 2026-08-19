import {
  Building2,
  Calculator,
  Clock,
  Coins,
  Cog,
  Droplets,
  FileCheck,
  FileDown,
  FileInput,
  FileText,
  Flame,
  Globe,
  Layers,
  LayoutGrid,
  ListChecks,
  MonitorSmartphone,
  Recycle,
  Ruler,
  ScanSearch,
  SlidersHorizontal,
  Trophy,
  Upload,
  ZoomIn,
  type LucideIcon,
} from "lucide-react"

/**
 * Typed, i18n-keyed content config for the marketing pages (FT-110). Each entry carries a stable `id`
 * (used to build translation keys, e.g. `marketing.features.${id}.title`) and an icon — never raw copy.
 * Client-safe (no server-only). Reordering or adding an item here + its i18n keys is the whole edit; the
 * section components map over these lists. This keeps content declarative and the components dumb.
 */

export interface IconItem {
  readonly id: string
  readonly icon: LucideIcon
}

/** Section 5 — product features (title + desc keys under `marketing.features.<id>`). */
export const FEATURES: readonly IconItem[] = [
  { id: "dxfParsing", icon: FileInput },
  { id: "partDetection", icon: ScanSearch },
  { id: "precisionNesting", icon: SlidersHorizontal },
  { id: "costCalculation", icon: Calculator },
  { id: "interactiveViewer", icon: ZoomIn },
  { id: "professionalReports", icon: FileText },
  { id: "browserBased", icon: Globe },
  { id: "deterministicGeometry", icon: Ruler },
]

/** Section 3 — workflow steps, in order (title + desc keys under `marketing.workflow.steps.<id>`). */
export const WORKFLOW_STEPS: readonly IconItem[] = [
  { id: "upload", icon: Upload },
  { id: "review", icon: ListChecks },
  { id: "optimize", icon: LayoutGrid },
  { id: "download", icon: FileDown },
]

/** Section 8 — outcome-oriented benefits (title + desc keys under `marketing.benefits.<id>`). */
export const BENEFITS: readonly IconItem[] = [
  { id: "saveHours", icon: Clock },
  { id: "reduceWaste", icon: Recycle },
  { id: "winBids", icon: Trophy },
  { id: "clientReports", icon: FileCheck },
  { id: "accurateCosting", icon: Coins },
  { id: "browserWorkflow", icon: MonitorSmartphone },
]

/** Section 2 — "built for" industries (label key under `marketing.trustedBy.industries.<id>`). */
export const INDUSTRIES: readonly IconItem[] = [
  { id: "laser", icon: Flame },
  { id: "sheetMetal", icon: Layers },
  { id: "cnc", icon: Cog },
  { id: "waterjet", icon: Droplets },
  { id: "consultants", icon: Building2 },
  { id: "estimators", icon: Calculator },
]

/** Section 4 — problem / solution rows (paired by index; keys under `marketing.problemSolution`). */
export const PROBLEM_IDS = [
  "manualNesting",
  "guessingUsage",
  "inaccurateQuotes",
  "materialWaste",
  "slowReports",
] as const
export const SOLUTION_IDS = [
  "autoNesting",
  "deterministicGeometry",
  "accurateUtilization",
  "costCalcs",
  "professionalReports",
] as const

/** Section 10 — FAQ entries (question + answer keys under `marketing.faq.items.<id>`). */
export const FAQ_ITEMS = [
  "security",
  "install",
  "gcode",
  "multiFile",
  "dxfVersions",
  "shareReports",
] as const

/**
 * Blog index scaffold (spec §Blog). Content is explicitly out of scope; these seed the "coming soon"
 * index and are ready for future per-slug pages. Title + excerpt keys under `marketing.blog.posts.<id>`.
 */
export interface BlogPostStub {
  readonly id: string
  readonly slug: string
}
export const BLOG_POSTS: readonly BlogPostStub[] = [
  { id: "materialUtilization", slug: "how-to-calculate-material-utilization" },
  { id: "reduceWaste", slug: "how-to-reduce-sheet-waste" },
  { id: "quoteGuide", slug: "laser-cutting-quote-guide" },
  { id: "understandingKerf", slug: "understanding-kerf" },
  { id: "nestingExplained", slug: "dxf-nesting-explained" },
  { id: "bestSoftware", slug: "best-dxf-nesting-software" },
  { id: "costEstimation", slug: "manufacturing-cost-estimation" },
  { id: "optimizeLayouts", slug: "how-to-optimize-sheet-layouts" },
]
