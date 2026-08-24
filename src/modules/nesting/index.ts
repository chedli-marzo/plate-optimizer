export {
  createNestingParametersService,
  type NestingParametersService,
  type NestingParamsError,
  type NestingParamsErrorCode,
  type NestingParametersValues,
  type NestingParameterSeed,
} from "./services/nesting-parameters.service"
export { DEFAULT_NESTING_PARAMETERS } from "./constants/default-nesting-parameters"
export {
  nestingParametersSchema,
  validateNestingParameters,
} from "./validators/nesting-parameters-validators"
export { nestingParamsErrorPresentation } from "./map-nesting-params-error"
// FT-060 · R3 — nesting engine service + errors + validators (wired in DI at C3).
export {
  createNestingService,
  type NestingService,
  type NestingError,
  type NestingErrorCode,
  type NestingResult,
  type NestingJobView,
  type SheetView,
} from "./services/nesting.service"
export { nestingErrorPresentation } from "./map-nesting-error"
export {
  runNestingSchema,
  jobIdSchema,
  type RunNestingRequest,
  type JobIdParam,
} from "./validators/nesting-run-validators"
// FT-060 · R5 — trigger UI helpers (components are imported by path).
export { canNest } from "./domain/nesting-status"
export { toJobSummary, type NestingJobSummaryView } from "./nesting-job-summary"
// FT-070 · R1 — layout view-model (persistence→renderer adapter). Components imported by path.
export {
  toSheetLayout,
  type LayoutView,
  type SheetLayoutView,
  type PlacedPart,
} from "@/shared/reporting/sheet-layout"
// FT-060 · R2 — pure packing engine (value objects + strategies). No I/O; wired in R3.
export {
  ALGORITHM_VERSION,
  ACCURATE_ALGORITHM_VERSION,
  SNAPSHOT_VERSION,
  SNAPSHOT_ORDERING,
} from "./constants/nesting-algorithm"
export type {
  NestingInput,
  NestingInputPart,
  NestingPlan,
  NestingStrategy,
  Placement,
  PlannedSheet,
} from "./domain/nesting-plan"
export type { RunSnapshot, SnapshotPart } from "./domain/run-snapshot"
export { orderParts, type OrderedItem } from "./strategy/ordering"
export { rectanglePackingStrategy } from "./strategy/rectangle-packing-strategy"
export { polygonNestingStrategy } from "./strategy/polygon-nesting-strategy"
export {
  computeMetrics,
  type NestingMetrics,
  type ComputeMetricsInput,
} from "./metrics/compute-metrics"
export { calculateCost, type CostPricing, type CostBasis } from "./metrics/calculate-cost"
// FT-160 — stock-format library (the transport layer imports the service type + presentation + schema).
export type { SheetStockService, SheetStockView } from "./services/sheet-stock.service"
export { sheetStockErrorPresentation } from "./map-sheet-stock-error"
export { sheetStockSchema, type SheetStockFields } from "./validators/sheet-stock-validators"
