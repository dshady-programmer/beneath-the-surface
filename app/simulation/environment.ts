import { updateBelief } from "./posterior.ts"
import { isExtractable, remainingOperations, remainingReserveTonnes } from "./scenario.ts"
import type { ExtractionProgress } from "./scenario.ts"
import type { BlockState, PreparedConfig, SimulationEnvironment } from "./types.ts"

type ObservationAccess = Pick<SimulationEnvironment, "observationsByBlock">

function selectedBlock(config: PreparedConfig, progress: ExtractionProgress) {
  const block = config.blocks.find(candidate => candidate.id === progress.id)
  if (!block) throw new RangeError("Unknown block " + progress.id)
  if (!isExtractable(block, progress)) throw new RangeError("Depleted block " + block.id)
  return block
}

/** Look up the chosen block's next aggregate grade (g/t). Check the selected
 * stream against full capacity, even if the operation budget is smaller.
 * No cursor is stored here. Each campaign supplies its own pre-extraction count.
 */
export function readObservation(config: PreparedConfig, environment: ObservationAccess,
                                progress: ExtractionProgress): number {
  const block = selectedBlock(config, progress)
  const { observationsByBlock } = environment
  if (!Object.hasOwn(observationsByBlock, block.id)) throw new RangeError("Missing stream for " + block.id)
  const stream = observationsByBlock[block.id]
  if (!Array.isArray(stream) || stream.length !== block.extractionCapacity) {
    throw new RangeError("Stream length must equal extraction capacity for " + block.id)
  }
  const index = progress.extractionCount
  if (!Object.hasOwn(stream, index) || !Number.isFinite(stream[index])) {
    throw new RangeError("Missing or nonfinite observation for " + block.id + " at index " + index)
  }
  return stream[index]
}

/** One signed simulated reward in grade-times-tonnage units (grams for physical grades). */
export function realizedReward(tonnesPerOperation: number, observedMeanGrade: number): number {
  if (!Number.isSafeInteger(tonnesPerOperation) || tonnesPerOperation <= 0) {
    throw new RangeError("Extraction requires positive whole tonnes.")
  }
  if (!Number.isFinite(observedMeanGrade)) throw new RangeError("Expected a finite observed grade.")
  const reward = tonnesPerOperation * observedMeanGrade
  if (!Number.isFinite(reward)) throw new RangeError("Realized reward exceeds numeric range.")
  return reward
}

/** The state ID identifies the selected block. This transition owns the single
 * posterior update, including Random's diagnostic update. The future campaign
 * runner installs the returned block and must never condition on this grade again.
 */
export function applyExtraction(config: PreparedConfig, previous: BlockState, observedMeanGrade: number) {
  const block = selectedBlock(config, previous)
  try {
    const reward = realizedReward(config.tonnesPerOperation, observedMeanGrade)
    const nextBlock: BlockState = {
      id: block.id,
      extractionCount: previous.extractionCount + 1,
      currentMeanGradeBelief: updateBelief(previous.currentMeanGradeBelief, observedMeanGrade,
        block.observationVariance),
    }
    return {
      nextBlock, observedMeanGrade, reward,
      remainingOperations: remainingOperations(block, nextBlock),
      remainingReserveTonnes: remainingReserveTonnes(config, nextBlock),
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    throw new RangeError("Extraction failed for block " + block.id + ". " + error.message, { cause: error })
  }
}

/** Read before incrementing. The environment and old snapshot remain untouched. */
export function extractBlock(config: PreparedConfig, environment: ObservationAccess, previous: BlockState) {
  return applyExtraction(config, previous, readObservation(config, environment, previous))
}
