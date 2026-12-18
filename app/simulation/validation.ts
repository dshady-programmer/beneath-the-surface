import {
  LIMITS, MAX_MASTER_SEED, MIN_MASTER_SEED, NEGATIVE_GRADE_WARNING_PROBABILITY,
  STRATEGY_COUNT, WEIGHT_SUM_TOLERANCE,
} from "./constants.ts"
import { normalLogPdf, standardNormalCdf } from "./probability.ts"
import type { BlockConfig, ExperimentSettings, Scenario } from "./types.ts"

export interface ValidationIssue {
  readonly field: string
  readonly message: string
}

export interface ValidationResult {
  readonly errors: readonly ValidationIssue[]
  readonly warnings: readonly ValidationIssue[]
}

interface BlockSummary {
  readonly extractionCapacity: number
  readonly weightSum: number
}

/** Only successful validation exposes derived values for preparation. */
export type ScenarioValidation = ValidationResult & (
  | { readonly valid: false }
  | { readonly valid: true; readonly blocks: readonly BlockSummary[]
      readonly totalExtractionCapacity: number }
)

type Report = (field: string, message: string) => void

function checkName(name: string, field: string, error: Report) {
  if (typeof name !== "string" || !name.trim()) error(field, "Enter a nonblank display name.")
}

function checkId(id: string, field: string, seen: Set<string>, error: Report) {
  if (typeof id !== "string" || !id.trim()) error(field, "Enter a nonempty ID.")
  else if (seen.has(id)) error(field, "Choose a unique ID.")
  else seen.add(id)
}

function checkInteger(value: number, field: string, minimum: number, maximum: number, error: Report) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    error(field, "Enter a whole number from " + minimum + " to " + maximum + ".")
    return false
  }
  return true
}

function configuredVariance(value: number, field: string, error: Report) {
  if (!Number.isFinite(value) || value < LIMITS.minimumVariance || value > LIMITS.maximumVariance) {
    error(field, "Enter variance in (g/t)^2 from " + LIMITS.minimumVariance +
      " to " + LIMITS.maximumVariance + " inclusive.")
  }
}

/** Reject arithmetic that already fails before any simulated observations.
 * Later inference must also check actual draws, since Gaussian support is unbounded.
 */
function checkVariance(variance: number, field: string, block: BlockConfig,
                       trueMean: number, error: Report) {
  configuredVariance(variance, field, error)
  if (!Number.isFinite(variance) || variance <= 0 || !Number.isFinite(1 / variance)) {
    error(field, "Use a positive finite variance with finite precision.")
    return
  }
  // Missing grades and invalid noise already have their own field errors.
  if (!Number.isFinite(trueMean) || !Number.isFinite(block.priorMeanGradeBelief.mean) ||
      !Number.isFinite(block.observationVariance) || block.observationVariance <= 0) return
  const predictiveVariance = variance + block.observationVariance
  try {
    normalLogPdf(trueMean, block.priorMeanGradeBelief.mean, predictiveVariance)
  } catch (exception) {
    if (!(exception instanceof RangeError)) throw exception
    error(field, "Predictive calculation exceeds numeric range. Rescale grades and variances.")
  }
}

function checkHypotheses(block: BlockConfig, path: string, trueMean: number,
                         ids: Set<string>, error: Report, warn: Report) {
  const field = path + ".hypotheses"
  const maximum = LIMITS.hypothesesPerBlock
  if (!checkInteger(block.hypotheses.length, field, 1, maximum, error)) return 0

  let active = 0
  let sum = 0
  for (const [index, hypothesis] of block.hypotheses.entries()) {
    const item = field + "[" + index + "]"
    checkName(hypothesis.name, item + ".name", error)
    checkId(hypothesis.id, item + ".id", ids, error)
    checkVariance(hypothesis.variance, item + ".variance", block, trueMean, error)
    if (!Number.isFinite(hypothesis.weight) || hypothesis.weight < 0) {
      error(item + ".weight", "Enter a finite nonnegative weight.")
      continue
    }
    if (hypothesis.weight > 0) active++
    sum += hypothesis.weight
  }
  if (active === 0) error(field, "Give at least one hypothesis positive weight.")
  else if (Math.abs(sum - 1) > WEIGHT_SUM_TOLERANCE) {
    error(field, "Adjust weights to sum to 1 within " + WEIGHT_SUM_TOLERANCE + ".")
  } else if (active === 1) {
    warn(field, "One active hypothesis makes this mixture a single Normal belief.")
  }
  return sum
}

/** Full streams cost S*C draws even when the campaigns stop at a small budget. */
function checkWorkload(extractionCapacity: number, budget: number, replications: number,
                       error: Report, warn: Report) {
  if (extractionCapacity === 0) error("config.blocks", "Provide enough ore for at least one extraction.")
  else if (extractionCapacity < budget) warn("config.operationBudget", "Reserves will run out before the budget.")

  function limit(count: number, maximum: number, field: string, adjustment: string) {
    if (!Number.isSafeInteger(count) || count > maximum) {
      error(field, "Count " + count + " exceeds the limit of " + maximum + ". " + adjustment)
    }
  }
  limit(extractionCapacity, LIMITS.observationsPerSimulation, "config.blocks",
    "Reduce reserves or increase tonnes per operation to shorten observation streams.")
  limit(replications * extractionCapacity, LIMITS.observationsPerExperiment, "settings.replications",
    "Reduce replications or total extraction capacity to generate fewer observations.")
  limit(STRATEGY_COUNT * replications * Math.min(budget, extractionCapacity),
    LIMITS.operationsPerExperiment, "config.operationBudget",
    "Reduce the budget or replications to run fewer operations across all four campaigns.")
}

/** Validate typed form values without parsing, mutating entries or allocating streams.
 * Block IDs and hypothesis IDs each have a scenario-wide uniqueness constraint.
 */
export function validateScenario(scenario: Scenario, settings: ExperimentSettings): ScenarioValidation {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const error: Report = (field, message) => errors.push({ field, message })
  const warn: Report = (field, message) => warnings.push({ field, message })
  const { blocks, operationBudget, tonnesPerOperation } = scenario.config
  const { trueMeanByBlock } = scenario.truth
  const { replications, seed } = settings
  const budgetValid = checkInteger(operationBudget, "config.operationBudget", 1, LIMITS.operationBudget, error)
  const tonnesValid = checkInteger(tonnesPerOperation, "config.tonnesPerOperation", 1, LIMITS.tonnesPerOperation, error)
  const replicationsValid = checkInteger(replications, "settings.replications", 1, LIMITS.replications, error)
  checkInteger(seed, "settings.seed", MIN_MASTER_SEED, MAX_MASTER_SEED, error)
  if (!checkInteger(blocks.length, "config.blocks", 1, LIMITS.blocks, error)) {
    return { valid: false, errors, warnings }
  }

  const blockIds = new Set<string>()
  const hypothesisIds = new Set<string>()
  const summaries: BlockSummary[] = []
  let totalExtractionCapacity = 0
  let capacitiesValid = tonnesValid
  for (const [index, block] of blocks.entries()) {
    const path = "config.blocks[" + index + "]"
    const previousErrors = errors.length
    checkName(block.name, path + ".name", error)
    checkId(block.id, path + ".id", blockIds, error)
    const truthField = "truth.trueMeanByBlock[" + JSON.stringify(block.id) + "]"
    const trueMean = Object.hasOwn(trueMeanByBlock, block.id) ? trueMeanByBlock[block.id] : NaN
    if (!Number.isFinite(trueMean)) {
      error(truthField, "Supply a finite true mean for this block.")
    } else if (budgetValid && tonnesValid &&
               !Number.isFinite(2 * Math.abs(trueMean) * tonnesPerOperation * operationBudget)) {
      error(truthField, "Reduce grade magnitude or tonnage to keep reward differences finite.")
    }
    const prior = block.priorMeanGradeBelief
    if (!Number.isFinite(prior.mean)) error(path + ".priorMeanGradeBelief.mean", "Enter a finite mean.")
    const noise = block.observationVariance
    configuredVariance(noise, path + ".observationVariance", error)
    checkVariance(prior.variance, path + ".priorMeanGradeBelief.variance", block, trueMean, error)
    const weightSum = checkHypotheses(block, path, trueMean, hypothesisIds, error, warn)
    const reserveValid = checkInteger(block.reserveTonnes, path + ".reserveTonnes", 0, LIMITS.reserveTonnes, error)
    if (!reserveValid || !tonnesValid) {
      capacitiesValid = false
      continue
    }
    const extractionCapacity = Math.floor(block.reserveTonnes / tonnesPerOperation)
    if (extractionCapacity === 0) warn(path + ".reserveTonnes", "This block cannot supply one full operation.")
    // At most min(T, c_i) observations can contribute to a block's precision.
    if (extractionCapacity > 0 && budgetValid && Number.isFinite(noise) && noise > 0 &&
        block.hypotheses.length <= LIMITS.hypothesesPerBlock) {
      const addedPrecision = Math.min(operationBudget, extractionCapacity) / noise
      const variances = [prior.variance, ...block.hypotheses.map(h => h.variance)]
      if (!Number.isFinite(addedPrecision) || variances.some(variance =>
        Number.isFinite(1 / variance) && !Number.isFinite(1 / variance + addedPrecision))) {
        error(path + ".observationVariance", "Increase variance to keep posterior precision finite.")
      }
    }
    if (errors.length === previousErrors && extractionCapacity > 0) {
      const probability = standardNormalCdf(-trueMean / Math.sqrt(noise))
      if (probability > NEGATIVE_GRADE_WARNING_PROBABILITY) {
        warn(truthField, "Estimated chance of a negative grade per extraction is about " +
          (100 * probability).toFixed(3) + "%. Signed grades are allowed in this laboratory.")
      }
    }
    summaries.push({ extractionCapacity, weightSum })
    totalExtractionCapacity += extractionCapacity
  }
  for (const id of Object.getOwnPropertyNames(trueMeanByBlock)) {
    if (!blockIds.has(id)) error("truth.trueMeanByBlock[" + JSON.stringify(id) + "]", "Remove this unmatched truth entry.")
  }
  if (capacitiesValid && budgetValid && replicationsValid) {
    checkWorkload(totalExtractionCapacity, operationBudget, replications, error, warn)
  }
  if (errors.length) return { valid: false, errors, warnings }
  return { valid: true, errors, warnings, blocks: summaries, totalExtractionCapacity }
}
