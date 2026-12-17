import { initializeMixtureBelief, initializeStandardBelief } from "../app/simulation/posterior.ts"
import { prepareScenario } from "../app/simulation/scenario.ts"
import type { BlockState, PreparedConfig } from "../app/simulation/types.ts"

/** Hypothetical test parameters only. Each row gives stable ID, reserve tonnes,
 * hidden grade and optionally a public prior centre. No evaluation seeds used.
 */
export function fixture(rows: readonly [string, number, number, number?][], q = 1, budget = 10) {
  const blocks = rows.map(([id, reserveTonnes, , mean = 0]) => ({
    id, name: "same label", reserveTonnes, observationVariance: 4,
    priorMeanGradeBelief: { mean, variance: 1 },
    hypotheses: [
      { id: id + "-1", name: "strong", variance: 1, weight: 0.75 },
      { id: id + "-2", name: "weak", variance: 9, weight: 0.25 },
    ],
  }))
  const result = prepareScenario({
    config: { blocks, tonnesPerOperation: q, operationBudget: budget },
    truth: { trueMeanByBlock: Object.fromEntries(rows.map(([id, , grade]) => [id, grade])) },
  }, { replications: 1, seed: 20261216 })
  if (!result.valid) throw new Error(JSON.stringify(result.errors))
  return result
}

export function states(config: PreparedConfig, counts: readonly number[] = [], hierarchical = false): BlockState[] {
  return config.blocks.map((block, i) => ({
    id: block.id, extractionCount: counts[i] ?? 0,
    currentMeanGradeBelief: hierarchical ? initializeMixtureBelief(block) : initializeStandardBelief(block),
  }))
}

/** Exhaustion is a test failure, detecting even one extra random draw. */
export function sequence(...values: number[]) {
  let cursor = 0
  return {
    random: () => {
      if (cursor === values.length) throw new Error("Unexpected RNG draw")
      return values[cursor++]
    },
    consumed: () => cursor,
  }
}
