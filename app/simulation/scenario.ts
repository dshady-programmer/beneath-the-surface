import type {
  BlockState, EnvironmentTruth, ExperimentSettings, PreparedBlock, PreparedConfig, Scenario,
} from "./types.ts"
import { validateScenario } from "./validation.ts"
import type { ValidationResult } from "./validation.ts"

export type PreparationResult = ValidationResult & (
  | { readonly valid: false }
  | { readonly valid: true; readonly config: PreparedConfig
      readonly truth: EnvironmentTruth; readonly settings: ExperimentSettings }
)

export type PreparedScenario = Extract<PreparationResult, { valid: true }>

/** Freeze freshly constructed, engine-owned trees, never caller-owned inputs.
 * Already published branches are immutable and shared by successive snapshots.
 */
export function freezeSnapshot<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeSnapshot(child)
    Object.freeze(value)
  }
  return value
}

/** Snapshot only approved fields. A type annotation alone would leave extra
 * properties (including hidden data) on the original nested objects.
 * Only the environment and evaluation side should receive the truth snapshot.
 */
export function prepareScenario(scenario: Scenario, settings: ExperimentSettings): PreparationResult {
  const validation = validateScenario(scenario, settings)
  if (!validation.valid) return validation

  const { operationBudget, tonnesPerOperation } = scenario.config
  const blocks = scenario.config.blocks.map((block, index): PreparedBlock => {
    const { extractionCapacity, weightSum } = validation.blocks[index]
    const { mean, variance } = block.priorMeanGradeBelief
    return {
      id: block.id,
      name: block.name,
      reserveTonnes: block.reserveTonnes,
      observationVariance: block.observationVariance,
      priorMeanGradeBelief: { mean, variance },
      extractionCapacity,
      hypotheses: block.hypotheses.map(hypothesis => ({
        id: hypothesis.id,
        name: hypothesis.name,
        variance: hypothesis.variance,
        weight: hypothesis.weight / weightSum,
      })),
    }
  })
  // Construct own keys even for IDs such as "__proto__".
  const trueMeanByBlock = Object.fromEntries(
    blocks.map(({ id }) => [id, scenario.truth.trueMeanByBlock[id]])
  )
  return {
    valid: true,
    errors: validation.errors,
    warnings: validation.warnings,
    config: { operationBudget, tonnesPerOperation, blocks, totalExtractionCapacity: validation.totalExtractionCapacity },
    truth: { trueMeanByBlock },
    settings: { replications: settings.replications, seed: settings.seed },
  }
}

/** Reject mismatched snapshots instead of reporting another block's reserves. */
export type ExtractionProgress = Pick<BlockState, "id" | "extractionCount">

export function remainingOperations(block: PreparedBlock, progress: ExtractionProgress): number {
  const { id, extractionCount } = progress
  if (id !== block.id || !Number.isSafeInteger(extractionCount) ||
      extractionCount < 0 || extractionCount > block.extractionCapacity) {
    throw new RangeError("Extraction count must belong to this block and be within extraction capacity.")
  }
  return block.extractionCapacity - extractionCount
}

export function isExtractable(block: PreparedBlock, progress: ExtractionProgress): boolean {
  return remainingOperations(block, progress) > 0
}

/** Includes residual ore below the fixed tonnage of one full operation. */
export function remainingReserveTonnes(config: PreparedConfig, progress: ExtractionProgress): number {
  const block = config.blocks.find(candidate => candidate.id === progress.id)
  if (!block) throw new RangeError("Unknown block ID.")
  remainingOperations(block, progress)
  return block.reserveTonnes - progress.extractionCount * config.tonnesPerOperation
}

/** Match a complete allocation or campaign snapshot by ID in configuration order.
 * Validate even depleted counts. The caller projects permitted fields before
 * handing data to a strategy. Evaluation needs only IDs and counts.
 */
export function orderedProgress<T extends ExtractionProgress>(
  config: PreparedConfig, states: readonly T[],
): T[] {
  const byId = new Map(states.map(state => [state.id, state]))
  if (byId.size !== states.length || states.length !== config.blocks.length) {
    throw new RangeError("Expected one unique state per configured block.")
  }
  return config.blocks.map(block => {
    const state = byId.get(block.id)
    if (!state || !block.id.trim()) throw new RangeError("Missing or duplicate block ID " + block.id)
    byId.delete(block.id)
    remainingOperations(block, state)
    return state
  })
}
