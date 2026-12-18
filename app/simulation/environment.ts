import { contextual, NumericalFailure } from "./diagnostics.ts"
import { newExperimentId, simulationIdFor } from "./identities.ts"
import { createNormalSampler } from "./probability.ts"
import { createRandomSource, deriveRandomState } from "./random.ts"
import type { PreparedScenario } from "./scenario.ts"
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
  if (!Number.isFinite(reward)) throw new NumericalFailure("reward", "Realized reward exceeds numeric range.", {
    values: { tonnesPerOperation, observedMeanGrade, rewardGrams: reward },
  })
  return reward
}

/** The state ID identifies the selected block. This transition owns the single
 * posterior update, including Random's diagnostic update. The campaign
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
    contextual(error, { stage: "extraction", blockId: block.id, values: { observedMeanGrade } },
      "Extraction failed for block " + block.id + ".")
  }
}

/** Read before incrementing. The environment and old snapshot remain untouched. */
export function extractBlock(config: PreparedConfig, environment: ObservationAccess, previous: BlockState) {
  return applyExtraction(config, previous, readObservation(config, environment, previous))
}

/** Consume at most a requested number of simulated grades per call. Until
 * every full-capacity stream is ready only progress is visible. The input
 * is the validated snapshot from prepareScenario, never raw form values.
 */
export function createEnvironmentBuilder(prepared: PreparedScenario, replicationIndex: number,
                                         experimentId = newExperimentId(), makeSampler = createNormalSampler) {
  const { config, truth, settings } = prepared
  if (!Number.isSafeInteger(replicationIndex) || replicationIndex < 0 || replicationIndex >= settings.replications) {
    throw new RangeError("Replication index outside experiment.")
  }
  const trueMeanByBlock = Object.freeze({ ...truth.trueMeanByBlock })
  const blocks = config.blocks.map(({ id, extractionCapacity, observationVariance }) => ({
    id, extractionCapacity, observationVariance,
    sample: makeSampler(createRandomSource(deriveRandomState({
      purpose: "observation", replicationIndex, id,
    }, settings.seed))),
    grades: [] as number[],
  }))
  let cursor = 0
  let generated = 0
  let failed = false
  let environment: SimulationEnvironment | undefined

  function advance(limit: number) {
    if (failed) throw new Error("Environment generation failed. Recreate from the seed.")
    if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError("Expected a positive generation limit.")
    let consumed = 0
    while (cursor < blocks.length) {
      const block = blocks[cursor]
      if (block.grades.length === block.extractionCapacity) {
        Object.freeze(block.grades)
        cursor++
        continue
      }
      if (consumed === limit) break
      try {
        const grade = block.sample(trueMeanByBlock[block.id], block.observationVariance)
        if (!Number.isFinite(grade)) throw new NumericalFailure("draw", "Nonfinite simulated observation.", { values: { grade } })
        block.grades.push(grade)
      } catch (cause) {
        failed = true
        contextual(cause, { stage: "generation", blockId: block.id, observationIndex: block.grades.length,
          values: { meanGrade: trueMeanByBlock[block.id], variance: block.observationVariance } },
          "Replication " + replicationIndex + ", block " + block.id +
          ", observation index " + block.grades.length + " failed.")
      }
      generated++
      consumed++
    }
    if (!environment && cursor === blocks.length) {
      environment = Object.freeze({
        experimentId, simulationId: simulationIdFor(experimentId, replicationIndex),
        truth: Object.freeze({ trueMeanByBlock }),
        observationsByBlock: Object.freeze(Object.fromEntries(blocks.map(b => [b.id, b.grades]))),
      })
    }
    return { generated, consumed, environment }
  }
  return { advance, get generated() { return generated } }
}
