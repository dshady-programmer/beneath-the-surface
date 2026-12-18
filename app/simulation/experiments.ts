import { createCampaign, STRATEGIES } from "./campaign.ts"
import type { StopReason } from "./campaign.ts"
import { createEnvironmentBuilder, simulationIdFor } from "./environment.ts"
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
  if (!Number.isFinite(value)) throw new RangeError(quantity + " exceeds numeric range.")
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
    value() {
      const result = total + correction
      const remaining = count / divisor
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
  if (!sampleSD || !estimatedSE) throw new RangeError("Nonzero sample spread underflowed.")
  return { count, mean, sampleSD, estimatedSE }
}

export interface Outcome {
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

interface Detail {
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
    count: rows.length, meanOperations: outcomes[0].completedOperations, allocations,
    realizedReward: summarize(outcomes.map(o => o.realizedReward)),
    expectedAllocationReward: summarize(outcomes.map(o => o.expectedAllocationReward)),
    pseudoRegret: summarize(outcomes.map(o => o.pseudoRegret)),
    meanPrefixes: curve.map((point, operationNumber) => ({
      operationNumber, realizedReward: point.realizedReward.value(),
      expectedAllocationReward: point.expectedAllocationReward.value(),
      pseudoRegret: point.pseudoRegret.value(),
    })),
  }
}

export interface ExperimentResult {
  readonly metadata: {
    readonly snapshot: PreparedScenario
    readonly streamKeyVersion: number
    readonly uniformVersion: number
    readonly replicationIndexBase: 0
    readonly strategies: readonly StrategyId[]
  }
  readonly replications: readonly Replication[]
  readonly summaries: ByStrategy<ReturnType<typeof summarizeStrategy>>
  readonly details: ByStrategy<Detail> | null
}

/** Form differences inside each replication. Positive means improvement for
 * the candidate, so regret uses the reverse orientation to reward.
 */
export function compareStrategies(result: ExperimentResult, candidate: StrategyId, reference: StrategyId) {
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

/** Holds only a single replication's full environment. No campaign can be
 * initialized from a partially generated stream. Outcome order is canonical.
 */
function createReplication(prepared: PreparedScenario, index: number,
                           curves: ByStrategy<ReturnType<typeof createCurve>>,
                           order: readonly StrategyId[]) {
  const builder = createEnvironmentBuilder(prepared, index)
  const oracle = createOracle(prepared.config, prepared.truth)
  const outcomes = new Map<StrategyId, Outcome>()
  const details = new Map<StrategyId, Detail>()
  let campaign: ReturnType<typeof createCampaign> | undefined
  let history: OperationTransition[] = []

  function advance(limit: number) {
    const { consumed: generated, environment } = builder.advance(limit)
    let operations = 0
    if (environment) {
      while (generated + operations < limit && outcomes.size < order.length) {
        const id = order[outcomes.size]
        campaign ??= createCampaign(prepared, environment, index, id, oracle)
        const transition = campaign.step(campaign.state.completedOperations)
        if (!transition) throw new Error("Campaign stopped without its final transition.")
        const { state, evaluation } = transition
        const point = curves[id][state.completedOperations]
        point.realizedReward.add(state.cumulativeReward)
        point.expectedAllocationReward.add(evaluation.expectedAllocationReward)
        point.pseudoRegret.add(evaluation.pseudoRegret)
        if (prepared.settings.replications === 1) history.push(transition)
        operations++

        if (campaign.stopReason) {
          outcomes.set(id, {
            campaignId: state.campaignId, completedOperations: state.completedOperations,
            stopReason: campaign.stopReason, realizedReward: state.cumulativeReward,
            expectedAllocationReward: evaluation.expectedAllocationReward, pseudoRegret: evaluation.pseudoRegret,
            extractionCounts: Object.fromEntries(state.blocks.map(b => [b.id, b.extractionCount])),
          })
          if (prepared.settings.replications === 1) {
            details.set(id, { initialState: campaign.initialState, finalState: state, transitions: history })
          }
          campaign = undefined
          history = []
        }
      }
    }
    return { generated, operations }
  }

  return {
    advance,
    get complete() { return outcomes.size === order.length },
    finish() {
      if (outcomes.size !== STRATEGIES.length) throw new Error("Replication incomplete.")
      const row: Replication = { replicationIndex: index, simulationId: simulationIdFor(index),
        outcomes: byStrategy(id => outcomes.get(id)!) }
      return { row, details: details.size ? byStrategy(id => details.get(id)!) : null }
    },
  }
}

type Status = "running" | "complete" | "failed" | "cancelled"

/** A unit is one generated grade or one whole extraction. Final summarization
 * runs synchronously after the last operation, bounded by the scenario caps.
 * The expected-work token rejects stale scheduler callbacks.
 */
function runner(prepared: PreparedScenario, order: readonly StrategyId[]) {
  const { settings, config } = prepared
  const length = Math.min(config.operationBudget, config.totalExtractionCapacity)
  const totalObservations = config.totalExtractionCapacity * settings.replications
  const totalOperations = length * STRATEGIES.length * settings.replications
  const curves = byStrategy(() => createCurve(length, settings.replications))
  const rows: Replication[] = []
  let active: ReturnType<typeof createReplication> | undefined
  let generated = 0
  let operations = 0
  let status: Status = "running"
  let busy = false
  let result: ExperimentResult | undefined

  function advance(limit: number, expectedWork: number) {
    if (busy || expectedWork !== generated + operations) throw new Error("Stale or reentrant experiment batch.")
    if (status !== "running") throw new Error("Experiment is " + status + ".")
    if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError("Expected a positive work limit.")
    busy = true
    try {
      while (limit > 0 && rows.length < settings.replications) {
        active ??= createReplication(prepared, rows.length, curves, order)
        const work = active.advance(limit)
        generated += work.generated
        operations += work.operations
        limit -= work.generated + work.operations
        if (active.complete) {
          const { row, details } = active.finish()
          rows.push(row)
          active = undefined
          if (rows.length === settings.replications) {
            result = freezeSnapshot<ExperimentResult>({
              metadata: { snapshot: prepared, streamKeyVersion: STREAM_KEY_VERSION,
                uniformVersion: UNIFORM_VERSION, replicationIndexBase: 0, strategies: STRATEGIES },
              replications: rows, details,
              summaries: byStrategy(id => summarizeStrategy(id, rows, prepared, curves[id])),
            })
            status = "complete"
          }
        }
      }
      return result
    } catch (cause) {
      status = "failed"
      active = undefined
      throw new Error("Experiment failed. " + (cause instanceof Error ? cause.message : String(cause)), { cause })
    } finally {
      busy = false
    }
  }

  return {
    advance,
    get progress() {
      return { status, generated, operations, totalObservations, totalOperations,
        completedReplications: rows.length, work: generated + operations }
    },
    get result() { return result },
    cancel() {
      if (busy || status !== "running") throw new Error("Cannot cancel this experiment.")
      active = undefined
      status = "cancelled"
    },
    reset() { return runner(prepared, order) },
    run() {
      if (result) return result
      return advance(totalObservations + totalOperations, generated + operations)!
    },
  }
}

/** Only this high-level entry takes raw inputs. Snapshot before work, keeping
 * warnings available to the caller even when the valid run is cancelled. */
export function createExperiment(scenario: Scenario, settings: ExperimentSettings,
                                 executionOrder: readonly StrategyId[] = STRATEGIES) {
  const prepared = prepareScenario(scenario, settings)
  if (!prepared.valid) return prepared
  if (executionOrder.length !== STRATEGIES.length || !STRATEGIES.every(id => executionOrder.includes(id))) {
    throw new RangeError("Execution order needs each strategy exactly once.")
  }
  return { valid: true as const, warnings: prepared.warnings,
    runner: runner(freezeSnapshot(prepared), [...executionOrder]) }
}
