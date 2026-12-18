import { contextual } from "./diagnostics.ts"
import { beliefMean, createBeliefSampler } from "./posterior.ts"
import { uniform } from "./probability.ts"
import { isExtractable, orderedProgress } from "./scenario.ts"
import type {
  BlockId, BlockState, NormalBelief, PreparedConfig, RandomSource, StrategyDecision,
  StrategyId, StrategyInput,
} from "./types.ts"

function copyNormal({ mean, variance }: NormalBelief): NormalBelief {
  return { mean, variance }
}

/** Build a disposable decision snapshot. Select fields explicitly at every
 * depth because structural types cannot remove extra runtime properties.
 * Random never reads even the diagnostic belief. Config order fixes draw order.
 */
export function projectStrategyInput(strategyId: StrategyId, config: PreparedConfig,
                                     states: readonly BlockState[]): StrategyInput {
  const ordered = orderedProgress(config, states)
  const feasible = ordered.filter((state, index) => isExtractable(config.blocks[index], state))
  if (strategyId === "random") return { strategyId, feasibleBlockIds: feasible.map(state => state.id) }

  if (strategyId === "hierarchicalTS") {
    const hypothesesById = new Map(config.blocks.map(block => [block.id, block.hypotheses]))
    return {
      strategyId,
      feasibleBlocks: feasible.map(({ id, currentMeanGradeBelief: belief }) => {
        const hypotheses = hypothesesById.get(id)
        if (belief?.kind !== "mixture") throw new RangeError("Expected mixture belief for " + id)
        if (!hypotheses || belief.components.length !== hypotheses.length ||
            belief.components.some((c, i) => c.hypothesisId !== hypotheses[i].id)) {
          throw new RangeError("Mismatched hypothesis IDs or order for " + id)
        }
        const components = belief.components.map(({ hypothesisId, logWeight, distribution }) =>
          ({ hypothesisId, logWeight, distribution: copyNormal(distribution) }))
        return { id, currentMeanGradeBelief: { kind: "mixture", components } }
      }),
    }
  }
  return {
    strategyId,
    feasibleBlocks: feasible.map(({ id, currentMeanGradeBelief: belief }) => {
      if (belief?.kind !== "normal") throw new RangeError("Expected Normal belief for " + id)
      return { id, currentMeanGradeBelief: { kind: "normal", distribution: copyNormal(belief.distribution) } }
    }),
  }
}

/** A unique option is deterministic. Otherwise each ID owns an equal-width
 * half-open interval of the ideal uniform distribution.
 */
function chooseUniform(ids: readonly BlockId[], random: RandomSource): BlockId {
  return ids.length === 1 ? ids[0] : ids[Math.floor(uniform(random) * ids.length)]
}

/** One closure per campaign decision stream. Keep the Box-Muller spare between
 * decisions. A Thompson rule draws once per feasible block even for a singleton.
 * The caller handles the budget and stops before calling with an empty set.
 */
export function createStrategySelector(strategyId: StrategyId, random: RandomSource) {
  const sample = createBeliefSampler(random)
  return (input: StrategyInput): StrategyDecision => {
    if (input.strategyId !== strategyId) throw new RangeError("Mismatched strategy stream.")
    const ids = input.strategyId === "random" ? input.feasibleBlockIds : input.feasibleBlocks.map(b => b.id)
    if (!ids.length) throw new RangeError("No feasible blocks. End this campaign.")
    if (new Set(ids).size !== ids.length || ids.some(id => typeof id !== "string" || !id.trim())) {
      throw new RangeError("Decision requires unique nonblank block IDs.")
    }
    if (input.strategyId === "random") {
      return { strategyId: "random", chosenBlockId: chooseUniform(ids, random) }
    }

    let maximum = -Infinity
    const maximizers: BlockId[] = []
    const draws: [BlockId, number][] = []
    for (const { id, currentMeanGradeBelief: belief } of input.feasibleBlocks) {
      const expected = strategyId === "hierarchicalTS" ? "mixture" : "normal"
      if (belief.kind !== expected) throw new RangeError("Incompatible belief for " + id)
      let value: number
      try {
        value = input.strategyId === "greedy" ? beliefMean(belief) : sample(belief)
      } catch (cause) {
        contextual(cause, { blockId: id }, "Decision for block " + id + " failed.")
      }
      if (!Number.isFinite(value)) throw new RangeError("Nonfinite decision value for " + id)
      if (input.strategyId !== "greedy") draws.push([id, value])
      if (value > maximum) {
        maximum = value
        maximizers.length = 0
      }
      if (value === maximum) maximizers.push(id)
    }
    const chosenBlockId = chooseUniform(maximizers, random)
    if (input.strategyId === "greedy") return { strategyId: "greedy", chosenBlockId }
    return { strategyId: input.strategyId, chosenBlockId, sampledMeans: Object.fromEntries(draws) }
  }
}
