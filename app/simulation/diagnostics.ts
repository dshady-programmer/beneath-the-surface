import type { ExperimentId, StrategyId } from "./types.ts"
import type { PreparedScenario } from "./scenario.ts"

export type Stage = "generation" | "decision" | "extraction" | "inference" | "accumulation" | "evaluation" | "summary"
export interface Context {
  readonly stage?: Stage
  readonly replicationIndex?: number
  readonly simulationId?: string
  readonly campaignId?: string
  readonly strategyId?: StrategyId
  readonly operationNumber?: number
  readonly lastSuccessfulOperation?: number
  readonly observationIndex?: number
  readonly blockId?: string
  readonly hypothesisId?: string
  readonly values?: Readonly<Record<string, number>>
}

const guidance = {
  precision: "Review very small prior and observation variances in (g/t)^2.",
  evidence: "Review the grade separation and observation and hypothesis variances.",
  draw: "Check the sampling parameters and grade scale. Report repeated generator failures.",
  reward: "Review grade magnitude, tonnes per operation and operation budget.",
  summary: "Check the scale of the outcomes and the representability of the reported statistic.",
  unexpected: "Execution stopped. Inspect the cause and report the reproducible configuration.",
}

/** Only explicitly identified numerical conditions may abandon a replication.
 * A plain RangeError can also mean an invariant or allocation failure.
 */
export class NumericalFailure extends RangeError {
  readonly code: Exclude<keyof typeof guidance, "unexpected">
  readonly context: Context
  constructor(code: NumericalFailure["code"], quantity: string, context: Context = {}) {
    super(quantity)
    this.code = code
    this.context = context
  }
}

class ContextError extends RangeError {
  readonly context: Context
  constructor(context: Context, message: string, cause: unknown) {
    super(message + " " + (cause instanceof Error ? cause.message : String(cause)), { cause })
    this.context = context
  }
}

export function contextual(cause: unknown, context: Context, message = ""): never {
  throw new ContextError(context, message, cause)
}

/** Preserve the original error and native numeric values, including infinities.
 * Inner annotations identify more specific stages such as component inference.
 */
export function diagnose(experimentId: ExperimentId, prepared: PreparedScenario,
                         cause: unknown, initial: Context) {
  let context = initial
  let source = cause
  function merge(extra: Context) {
    context = { ...context, ...extra, values: { ...context.values, ...extra.values } }
  }
  while (source instanceof ContextError) {
    merge(source.context)
    source = source.cause
  }
  const code = source instanceof NumericalFailure ? source.code : "unexpected"
  if (source instanceof NumericalFailure) merge(source.context)
  const block = prepared.config.blocks.find(b => b.id === context.blockId)
  const hypothesis = block?.hypotheses.find(h => h.id === context.hypothesisId)
  return {
    ...context, experimentId, code, blockName: block?.name, hypothesisName: hypothesis?.name,
    hypothesisVariance: hypothesis?.variance, observationVariance: block?.observationVariance,
    quantity: source instanceof Error ? source.message : String(source),
    suggestion: guidance[code], cause,
  }
}
export type Diagnostic = ReturnType<typeof diagnose>
