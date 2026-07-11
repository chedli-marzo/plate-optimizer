export {
  createNestingParametersService,
  type NestingParametersService,
  type NestingParamsError,
  type NestingParamsErrorCode,
  type NestingParametersValues,
} from "./services/nesting-parameters.service"
export { DEFAULT_NESTING_PARAMETERS } from "./constants/default-nesting-parameters"
export {
  nestingParametersSchema,
  validateNestingParameters,
} from "./validators/nesting-parameters-validators"
export { nestingParamsErrorPresentation } from "./map-nesting-params-error"
// FT-060 · R2 — pure packing engine (value objects + strategies). No I/O; wired in R3.
export {
  ALGORITHM_VERSION,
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
