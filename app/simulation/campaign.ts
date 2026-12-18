import { contextual, NumericalFailure } from "./diagnostics.ts"
import type { Stage } from "./diagnostics.ts"
import { campaignIdFor, operationIdFor, simulationIdFor } from "./identities.ts"
import { extractBlock } from "./environment.ts"
import { createOracle } from "./oracle.ts"
import { initializeMixtureBelief, initializeStandardBelief } from "./posterior.ts"
import { addCompensated } from "./probability.ts"
import { createRandomSource, deriveRandomState } from "./random.ts"
import { freezeSnapshot } from "./scenario.ts"
import type { PreparedScenario } from "./scenario.ts"
import { createStrategySelector, projectStrategyInput } from "./strategies.ts"
import type {
  CampaignState, OperationTransition, PreparedConfig, SimulationEnvironment,
  StrategyDecision, StrategyId, StrategyInput,
} from "./types.ts"

export const STRATEGIES = Object.freeze(["random", "greedy", "standardTS", "hierarchicalTS"] as const)
export type StopReason = "budget" | "reserves" | "both"

function stopReason(config: PreparedConfig, completed: number): StopReason | null {
  const budget = completed === config.operationBudget
  const depleted = completed === config.totalExtractionCapacity
  if (budget && depleted) return "both"
  return budget ? "budget" : depleted ? "reserves" : null
}

/** Check the selector's output against the actual projection. Copy only
 * scientific fields into the history, including safe own keys for arbitrary IDs.
 */
function checkedDecision(input: StrategyInput, decision: StrategyDecision): StrategyDecision {
  const { strategyId, chosenBlockId, sampledMeans } = decision
  const ids = input.strategyId === "random" ? input.feasibleBlockIds : input.feasibleBlocks.map(b => b.id)
  if (strategyId !== input.strategyId || !ids.includes(chosenBlockId)) {
    throw new RangeError("Unexpected strategy or infeasible selected block " + chosenBlockId)
  }
  if (strategyId === "random" || strategyId === "greedy") {
    if (sampledMeans !== undefined) throw new RangeError("Unexpected sampled means.")
    return { strategyId, chosenBlockId }
  }
  if (!sampledMeans || Object.getOwnPropertyNames(sampledMeans).length !== ids.length ||
      ids.some(id => !Object.hasOwn(sampledMeans, id) || !Number.isFinite(sampledMeans[id]) ||
        sampledMeans[id] > sampledMeans[chosenBlockId])) {
    throw new RangeError("Invalid Thompson sample map or selected maximum.")
  }
  return { strategyId, chosenBlockId, sampledMeans: Object.fromEntries(ids.map(id => [id, sampledMeans[id]])) }
}

/** A runner has exactly one writer and one private selector/cache. The optional
 * dependencies allow direct fixture testing of the real projection and failure
 * paths. Normal callers supply the replication's shared read-only oracle.
 */
export function createCampaign(
  prepared: PreparedScenario, environment: SimulationEnvironment, replicationIndex: number,
  strategyId: StrategyId,
  oracle: Pick<ReturnType<typeof createOracle>, "evaluatePrefix"> = createOracle(prepared.config, environment.truth),
  makeSelector = createStrategySelector,
) {
  const { config, settings } = prepared
  const simulationId = simulationIdFor(environment.experimentId, replicationIndex)
  if (!Number.isSafeInteger(replicationIndex) || replicationIndex < 0 || replicationIndex >= settings.replications ||
      simulationId !== environment.simulationId || !STRATEGIES.includes(strategyId)) {
    throw new RangeError("Campaign strategy, replication or simulation identity mismatch.")
  }
  const campaignId = campaignIdFor(simulationId, strategyId)
  const select = makeSelector(strategyId, createRandomSource(deriveRandomState({
    purpose: "strategy", replicationIndex, id: strategyId,
  }, settings.seed)))
  const initialState: CampaignState = freezeSnapshot({
    campaignId, simulationId, strategyId, completedOperations: 0, cumulativeReward: 0,
    blocks: config.blocks.map(block => ({
      id: block.id, extractionCount: 0,
      currentMeanGradeBelief: strategyId === "hierarchicalTS"
        ? initializeMixtureBelief(block) : initializeStandardBelief(block),
    })),
  })

  // The accumulator and snapshot are replaced together. Only the corrected
  // cumulative value is public. There is no caller-supplied previous state.
  let current = { state: initialState, total: 0, correction: 0 }
  let advancing = false
  let failed = false

  function step(expectedCompleted: number): OperationTransition | null {
    if (failed) throw new Error("Campaign failed. Recreate all streams and replay from the start.")
    if (advancing) throw new Error("Campaign step already in progress.")
    const previous = current.state
    if (expectedCompleted !== previous.completedOperations) throw new Error("Stale campaign step.")
    if (stopReason(config, expectedCompleted)) return null
    advancing = true
    const operationNumber = expectedCompleted + 1
    let stage: Stage = "decision"
    let selected: string | undefined
    try {
      if (environment.simulationId !== simulationId ||
          previous.blocks.reduce((n, b) => n + b.extractionCount, 0) !== expectedCompleted) {
        throw new Error("Inconsistent simulation or extraction counts.")
      }
      const input = projectStrategyInput(strategyId, config, previous.blocks)
      const decision = checkedDecision(input, select(input))
      selected = decision.chosenBlockId
      const block = previous.blocks.find(b => b.id === selected)
      if (!block) throw new RangeError("Missing selected block.")
      // extractBlock owns both the pre-increment lookup and the sole update.
      stage = "extraction"
      const extraction = extractBlock(config, environment, block)
      const blocks = previous.blocks.map(b => b === block ? extraction.nextBlock : b)
      stage = "accumulation"
      const accumulated = addCompensated(current.total, current.correction, extraction.reward)
      const cumulativeReward = accumulated.total + accumulated.correction
      if (!Number.isFinite(cumulativeReward)) throw new NumericalFailure("reward", "Cumulative reward exceeds numeric range.", {
        values: { cumulativeReward, reward: extraction.reward },
      })
      const state = { ...previous, blocks, completedOperations: operationNumber, cumulativeReward }
      const reference = {
        campaignId, operationNumber,
        operationId: operationIdFor(campaignId, operationNumber),
      }
      stage = "evaluation"
      const evaluation = oracle.evaluatePrefix(operationNumber,
        blocks.map(({ id, extractionCount }) => ({ id, extractionCount })))
      const transition: OperationTransition = freezeSnapshot({
        state,
        operation: {
          ...reference, decision, observedMeanGrade: extraction.observedMeanGrade, reward: extraction.reward,
          beliefBefore: block.currentMeanGradeBelief, beliefAfter: extraction.nextBlock.currentMeanGradeBelief,
        },
        evaluation: { ...reference, ...evaluation },
      })
      current = { state: transition.state, ...accumulated }
      return transition
    } catch (cause) {
      // RNG draws cannot be undone. Never retry on this advanced closure.
      failed = true
      contextual(cause, { stage, simulationId, replicationIndex, strategyId, campaignId,
        operationNumber, lastSuccessfulOperation: previous.completedOperations, blockId: selected },
        "Replication " + replicationIndex + ", campaign " + strategyId +
        ", operation " + operationNumber + (selected === undefined ? "" : ", block " + selected) + " failed.")
    } finally {
      advancing = false
    }
  }

  return {
    initialState, step,
    get state() { return current.state },
    get failed() { return failed },
    get stopReason() { return stopReason(config, current.state.completedOperations) },
  }
}
