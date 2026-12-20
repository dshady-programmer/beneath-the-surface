import { estimationError } from "./estimation.ts"
import { diagnose, NumericalFailure } from "./diagnostics.ts"
import type { Diagnostic } from "./diagnostics.ts"
import { newExperimentId, simulationIdFor } from "./identities.ts"
import type { createNormalSampler } from "./probability.ts"
import type { createStrategySelector } from "./strategies.ts"
import { createCampaign, STRATEGIES } from "./campaign.ts"
import type { StopReason } from "./campaign.ts"
import { createEnvironmentBuilder } from "./environment.ts"
import { createOracle } from "./oracle.ts"
import { addCompensated, compensatedSum } from "./probability.ts"
import { STREAM_KEY_VERSION, UNIFORM_VERSION } from "./random.ts"
import { freezeSnapshot, prepareScenario } from "./scenario.ts"
import type { PreparedScenario } from "./scenario.ts"
import type {
  CampaignState, ExperimentSettings, OperationTransition, Scenario, StrategyId,
} from "./types.ts"

export interface ScalarSummary {
  readonly count: number
  readonly mean: number
  readonly sampleSD: number | null
  readonly estimatedSE: number | null
}

function finite(value: number, quantity: string) {
  if (!Number.isFinite(value)) throw new NumericalFailure("summary", quantity + " exceeds numeric range.", { values: { value } })
  return value
}

/** Keep an unscaled compensated sum until overflow threatens. Then store
 * terms scaled by a power of two covering the count. This keeps headroom
 * without rounding every large term through division by an odd count.
 */
function createMean(count: number) {
  let total = 0
  let correction = 0
  let divisor = 1
  return {
    add(value: number) {
      finite(value, "Outcome")
      if (divisor === 1 && !Number.isFinite(total + value)) {
        divisor = 2 ** Math.ceil(Math.log2(count))
        total /= divisor
        correction /= divisor
      }
      const next = addCompensated(total, correction, value / divisor)
      total = next.total
      correction = next.correction
    },
    value(successful = count) {
      const result = total + correction
      const remaining = successful / divisor
      return finite(Number.isFinite(result) ? result / remaining :
        total / remaining + correction / remaining, "Mean")
    },
  }
}

/** Descriptive statistics on completed replication units. Center relative to
 * the first observation before scaling so a large common offset does not erase
 * the spread. If the initial subtraction overflows, halve both operands.
 * Compute SD directly to avoid forming an unrepresentable variance.
 */
export function summarize(values: readonly number[]): ScalarSummary {
  const count = values.length
  if (!count) throw new RangeError("At least one completed replication is required.")
  const accumulator = createMean(count)
  for (const value of values) accumulator.add(value)
  if (count === 1) return { count, mean: values[0], sampleSD: null, estimatedSE: null }
  if (values.every(value => value === values[0])) {
    return { count, mean: values[0], sampleSD: 0, estimatedSE: 0 }
  }
  const mean = accumulator.value()
  const divisor = values.some(value => !Number.isFinite(value - values[0])) ? 2 : 1
  const offsets = values.map(value => value / divisor - values[0] / divisor)
  const scale = Math.max(...offsets.map(Math.abs))
  const scaled = offsets.map(offset => offset / scale)
  const center = compensatedSum(scaled) / count
  const spread = Math.sqrt(compensatedSum(scaled.map(x => (x - center) ** 2)) / (count - 1))
  const sampleSD = finite(spread * scale * divisor, "Sample SD")
  const estimatedSE = sampleSD / Math.sqrt(count)
  if (!sampleSD || !estimatedSE) throw new NumericalFailure("summary", "Nonzero sample spread underflowed.")
  return { count, mean, sampleSD, estimatedSE }
}

export interface Outcome {
  readonly rmse: number | null
  readonly campaignId: string
  readonly realizedReward: number
  readonly expectedAllocationReward: number
  readonly pseudoRegret: number
  readonly completedOperations: number
  readonly stopReason: StopReason
  readonly extractionCounts: Readonly<Record<string, number>>
}

type ByStrategy<T> = Readonly<Record<StrategyId, T>>

export interface Replication {
  readonly replicationIndex: number
  readonly simulationId: string
  readonly outcomes: ByStrategy<Outcome>
}

export interface Detail {
  readonly initialState: CampaignState
  readonly finalState: CampaignState
  readonly transitions: readonly OperationTransition[]
}

function byStrategy<T>(make: (id: StrategyId) => T): ByStrategy<T> {
  return {
    random: make("random"), greedy: make("greedy"), standardTS: make("standardTS"),
    hierarchicalTS: make("hierarchicalTS"),
  }
}

function createCurve(length: number, count: number) {
  return Array.from({ length: length + 1 }, () => ({
    realizedReward: createMean(count),
    expectedAllocationReward: createMean(count),
    pseudoRegret: createMean(count),
  }))
}

function summarizeStrategy(id: StrategyId, rows: readonly Replication[], prepared: PreparedScenario,
                           curve: ReturnType<typeof createCurve>) {
  const outcomes = rows.map(row => row.outcomes[id])
  const { blocks, tonnesPerOperation } = prepared.config
  const allocations = blocks.map(({ id: blockId }) => {
    const operations = compensatedSum(outcomes.map(o => o.extractionCounts[blockId])) / rows.length
    return { blockId, meanOperations: operations, meanTonnes: operations * tonnesPerOperation }
  })
  return {
    // Never silently compute an error statistic on a smaller subset.
    rmse: outcomes.some(o=>o.rmse===null) ? null : summarize(outcomes.map(o=>o.rmse!)),
    count: rows.length, meanOperations: outcomes[0].completedOperations, allocations,
    realizedReward: summarize(outcomes.map(o => o.realizedReward)),
    expectedAllocationReward: summarize(outcomes.map(o => o.expectedAllocationReward)),
    pseudoRegret: summarize(outcomes.map(o => o.pseudoRegret)),
    meanPrefixes: curve.map((point, operationNumber) => ({
      operationNumber, count: rows.length, realizedReward: point.realizedReward.value(rows.length),
      expectedAllocationReward: point.expectedAllocationReward.value(rows.length),
      pseudoRegret: point.pseudoRegret.value(rows.length),
    })),
  }
}

type Completion = "complete" | "completeWithFailures" | "noSuccess"
type Status = Completion | "running" | "failed" | "cancelled"

export interface ExperimentResult {
  readonly status: Completion
  readonly failures: readonly Diagnostic[]
  readonly counts: ReturnType<typeof countAttempts>
  readonly failureRate: number
  readonly disclosure: string
  readonly metadata: {
    readonly experimentId: string
    readonly snapshot: PreparedScenario
    readonly streamKeyVersion: number
    readonly uniformVersion: number
    readonly replicationIndexBase: 0
    readonly strategies: readonly StrategyId[]
  }
  readonly replications: readonly Replication[]
  readonly summaries: ByStrategy<ReturnType<typeof summarizeStrategy>> | null
  readonly incomplete: Partial<ByStrategy<Detail>> | null
  readonly details: ByStrategy<Detail> | null
}

/** Form differences inside each replication. Positive means improvement for
 * the candidate, so regret uses the reverse orientation to reward.
 */
export function compareStrategies(result: ExperimentResult, candidate: StrategyId, reference: StrategyId) {
  if (!result.summaries) throw new Error("No successful pairs are available.")
  function paired(field: "realizedReward" | "expectedAllocationReward" | "pseudoRegret") {
    const differences = result.replications.map(({ replicationIndex, outcomes }) => {
      const a = outcomes[reference][field]
      const b = outcomes[candidate][field]
      return finite(field === "pseudoRegret" ? a - b : b - a,
        "Replication " + replicationIndex + " " + candidate + " vs " + reference + " " + field + " difference")
    })
    return summarize(differences)
  }
  return {
    candidate, reference, realizedRewardDifference: paired("realizedReward"),
    expectedRewardDifference: paired("expectedAllocationReward"), regretReduction: paired("pseudoRegret"),
  }
}

/** Narrow factory overrides for deterministic fault tests. The production
 * path uses the approved sampler, selector and evaluator throughout.
 */
export interface ExecutionFactories {
  readonly sampler?: (index: number) => typeof createNormalSampler
  readonly selector?: (index: number) => typeof createStrategySelector
  readonly oracle?: (index: number, oracle: ReturnType<typeof createOracle>) =>
    Pick<ReturnType<typeof createOracle>, "evaluatePrefix">
}

function countAttempts(requested: number, attempted: number, successful: number, failed: number) {
  return { requested, attempted, successful, failed, incomplete: attempted - successful - failed,
    notAttempted: requested - attempted }
}

function disclosure(successful: number, attempted: number, failed: number) {
  if (!successful) return attempted === 1 ? "The only attempted simulation failed. No statistics are available." :
    "All " + attempted + " attempted simulations failed. No statistics are available."
  const base = "Statistical summaries are based on " + successful +
    (successful === 1 ? " successfully completed simulation" : " successfully completed simulations") +
    " out of " + attempted + (attempted === 1 ? " attempted simulation. " : " attempted simulations. ")
  return base + (failed === 1 ? "1 failed simulation was excluded." : failed + " failed simulations were excluded.") +
    (failed ? " Results are conditional on successful execution and may be affected by selection bias." : "")
}

type Prefix = Pick<Outcome, "realizedReward" | "expectedAllocationReward" | "pseudoRegret">

/** Nothing in this buffer contributes to an aggregate until all four campaigns
 * have completed. Failed attempts release even earlier successful campaigns.
 */
function createReplication(prepared: PreparedScenario, index: number, experimentId: string,
                           order: readonly StrategyId[], factories: ExecutionFactories) {
  const builder = createEnvironmentBuilder(prepared, index, experimentId, factories.sampler?.(index))
  const base = createOracle(prepared.config, prepared.truth)
  const oracle = factories.oracle?.(index, base) ?? base
  const outcomes = new Map<StrategyId, Outcome>()
  const details = new Map<StrategyId, Detail>()
  const prefixes = byStrategy((): Prefix[] => [])
  let campaign: ReturnType<typeof createCampaign> | undefined
  let history: OperationTransition[] = []
  let operations = 0

  function advance(limit: number) {
    const { consumed, environment } = builder.advance(limit)
    if (!environment) return
    for (let remaining = limit - consumed; remaining > 0 && outcomes.size < order.length; remaining--) {
      const id = order[outcomes.size]
      campaign ??= createCampaign(prepared, environment, index, id, oracle, factories.selector?.(index))
      const transition = campaign.step(campaign.state.completedOperations)
      if (!transition) throw new Error("Campaign stopped without its final transition.")
      operations++
      const { state, evaluation } = transition
      const point = { realizedReward: state.cumulativeReward,
        expectedAllocationReward: evaluation.expectedAllocationReward, pseudoRegret: evaluation.pseudoRegret }
      prefixes[id].push(point)
      if (prepared.settings.replications === 1) history.push(transition)
      if (campaign.stopReason) {
        outcomes.set(id, { ...point, rmse: estimationError(state,prepared.truth), campaignId: state.campaignId, completedOperations: state.completedOperations,
          stopReason: campaign.stopReason,
          extractionCounts: Object.fromEntries(state.blocks.map(b => [b.id, b.extractionCount])) })
        if (prepared.settings.replications === 1) {
          details.set(id, { initialState: campaign.initialState, finalState: state, transitions: history })
        }
        campaign = undefined
        history = []
      }
    }
  }

  return {
    advance,
    get generated() { return builder.generated },
    get operations() { return operations },
    get complete() { return outcomes.size === order.length },
    // A failed step leaves campaign.state at the last committed transition.
    // Missing entries are unstarted campaigns, never synthetic initial states.
    inspectFailure() {
      if (prepared.settings.replications!==1 || !campaign) return null
      details.set(campaign.state.strategyId, { initialState:campaign.initialState,
        finalState:campaign.state, transitions:history })
      return Object.fromEntries(details) as Partial<ByStrategy<Detail>>
    },
    commit(curves: ByStrategy<ReturnType<typeof createCurve>>) {
      if (outcomes.size !== STRATEGIES.length) throw new Error("Replication incomplete.")
      for (const id of STRATEGIES) {
        prefixes[id].forEach((point, i) => {
          const target = curves[id][i + 1]
          target.realizedReward.add(point.realizedReward)
          target.expectedAllocationReward.add(point.expectedAllocationReward)
          target.pseudoRegret.add(point.pseudoRegret)
        })
      }
      const row: Replication = { replicationIndex: index, simulationId: simulationIdFor(experimentId, index),
        outcomes: byStrategy(id => outcomes.get(id)!) }
      return { row, details: details.size ? byStrategy(id => details.get(id)!) : null }
    },
  }
}

/** Work tokens count resolved planned units. Abandoned units are accounted
 * separately from actual work and consume no further simulation randomness.
 */
function runner(prepared: PreparedScenario, order: readonly StrategyId[], factories: ExecutionFactories) {
  const experimentId = newExperimentId()
  const { settings, config } = prepared
  const length = Math.min(config.operationBudget, config.totalExtractionCapacity)
  const requested = settings.replications
  const totalObservations = config.totalExtractionCapacity * requested
  const totalOperations = length * STRATEGIES.length * requested
  const planned = totalObservations + totalOperations
  const curves = byStrategy(() => createCurve(length, requested))
  const rows: Replication[] = []
  const failures: Diagnostic[] = []
  let active: ReturnType<typeof createReplication> | undefined
  let generated = 0
  let operations = 0
  let abandoned = 0
  let attempted = 0
  let status: Status = "running"
  let busy = false
  let fatal: Diagnostic | undefined
  let result: ExperimentResult | undefined
  let incomplete: ExperimentResult["incomplete"] = null

  const counts = () => countAttempts(requested, attempted, rows.length, failures.length)
  const work = () => generated + operations + abandoned
  function finish(details: ExperimentResult["details"]) {
    const completion = !rows.length ? "noSuccess" : failures.length ? "completeWithFailures" : "complete"
    result = freezeSnapshot<ExperimentResult>({
      status: completion, counts: counts(), failures, failureRate: failures.length / attempted,
      disclosure: disclosure(rows.length, attempted, failures.length),
      metadata: { experimentId, snapshot: prepared, streamKeyVersion: STREAM_KEY_VERSION,
        uniformVersion: UNIFORM_VERSION, replicationIndexBase: 0, strategies: STRATEGIES },
      replications: rows, details, incomplete,
      summaries: rows.length ? byStrategy(id => summarizeStrategy(id, rows, prepared, curves[id])) : null,
    })
    status = completion
  }

  function advance(limit: number, expectedWork: number) {
    if (busy || expectedWork !== work()) throw new Error("Stale or reentrant experiment batch.")
    if (status !== "running") throw new Error("Experiment is " + status + ".")
    if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError("Expected a positive work limit.")
    busy = true
    let summarizing = false
    try {
      while (limit > 0 && status === "running") {
        if (!active) {
          const nextIndex = attempted++
          active = createReplication(prepared, nextIndex, experimentId, order, factories)
        }
        const index = attempted - 1
        const previousGenerated = active.generated
        const previousOperations = active.operations
        let failure: Diagnostic | undefined
        try {
          active.advance(limit)
        } catch (cause) {
          failure = diagnose(experimentId, prepared, cause, { replicationIndex: index,
            simulationId: simulationIdFor(experimentId, index), stage: "generation" })
          if (failure.code === "unexpected" || failure.code === "summary") throw cause
        } finally {
          // Include completed work from a batch even if its last operation threw.
          const draws = active.generated - previousGenerated
          const steps = active.operations - previousOperations
          generated += draws
          operations += steps
          limit -= draws + steps
        }
        let details: ExperimentResult["details"] = null
        if (failure) {
          incomplete = active.inspectFailure()
          failures.push(freezeSnapshot(failure))
          abandoned += config.totalExtractionCapacity + STRATEGIES.length * length -
            active.generated - active.operations
          limit-- // Charge the failed attempt even when no draw completed.
        } else if (active.complete) {
          summarizing = true
          const completed = active.commit(curves)
          rows.push(completed.row)
          details = completed.details
        } else break
        active = undefined
        if (attempted === requested) finish(details)
        summarizing = false
      }
      return result
    } catch (cause) {
      status = "failed"
      fatal = diagnose(experimentId, prepared, cause, summarizing ? { stage: "summary" } :
        { replicationIndex: attempted - 1, simulationId: simulationIdFor(experimentId, attempted - 1) })
      active = undefined
      throw new Error("Experiment failed. " + fatal.quantity, { cause })
    } finally {
      busy = false
    }
  }

  return {
    advance,
    get experimentId() { return experimentId },
    get snapshot() { return prepared },
    get fatal() { return fatal },
    get failures() { return failures.slice() },
    get progress() {
      return { status, generated, operations, totalObservations, totalOperations, planned, abandoned,
        ...counts(), completedReplications: rows.length + failures.length, work: work() }
    },
    get result() { return result },
    cancel() {
      if (busy || status !== "running") throw new Error("Cannot cancel this experiment.")
      active = undefined
      status = "cancelled"
    },
    reset() { return runner(prepared, order, factories) },
    run() {
      if (result) return result
      return advance(planned, work())!
    },
  }
}

/** Only this high-level entry takes raw inputs. Snapshot before work, keeping
 * warnings available to the caller even when the valid run is cancelled. */
export function createExperiment(scenario: Scenario, settings: ExperimentSettings,
                                 executionOrder: readonly StrategyId[] = STRATEGIES,
                                 factories: ExecutionFactories = {}) {
  const prepared = prepareScenario(scenario, settings)
  if (!prepared.valid) return prepared
  if (executionOrder.length !== STRATEGIES.length || !STRATEGIES.every(id => executionOrder.includes(id))) {
    throw new RangeError("Execution order needs each strategy exactly once.")
  }
  return { valid: true as const, warnings: prepared.warnings,
    runner: runner(freezeSnapshot(prepared), [...executionOrder], { ...factories }) }
}
