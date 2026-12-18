import { contextual, NumericalFailure } from "./diagnostics.ts"
import type {
  Belief, MixtureBelief, NormalBelief, PreparedBlock, RandomSource, StandardBelief,
} from "./types.ts"
import {
  compensatedSum, createNormalSampler, logSumExp, normalLogPdf, normalizeLogWeights, sampleCategorical,
} from "./probability.ts"
import { WEIGHT_SUM_TOLERANCE } from "./constants.ts"

/** Copy only the geological parameters. Labels and hidden environment data
 * never become part of a belief, even when callers supply additional fields.
 */
export function initializeStandardBelief(block: PreparedBlock): StandardBelief {
  const { mean, variance } = block.priorMeanGradeBelief
  return { kind: "normal", distribution: { mean, variance } }
}

/** Prepared hypotheses have a shared centre but independent prior variances. */
export function initializeMixtureBelief(block: PreparedBlock): MixtureBelief {
  const weights = normalizeLogWeights(block.hypotheses.map(({ weight }) =>
    weight === 0 ? -Infinity : Math.log(weight)))
  return {
    kind: "mixture",
    components: block.hypotheses.map(({ id, variance }, index) => ({
      hypothesisId: id,
      logWeight: weights[index],
      distribution: { mean: block.priorMeanGradeBelief.mean, variance },
    })),
  }
}

function checkNormal({ mean, variance }: NormalBelief) {
  if (!Number.isFinite(mean)) throw new RangeError("Mean grade must be finite.")
  if (!(variance > 0) || !Number.isFinite(variance) || !Number.isFinite(1 / variance)) {
    throw new RangeError("Variance must be positive and finite with representable precision.")
  }
}

/** Condition on one aggregate extraction grade (g/t), with known variance (g/t)^2.
 * Anchor at the more precise value. Its counterpart has relative precision
 * r = smaller variance / larger variance, so its gain never exceeds 1/2.
 */
export function updateNormal(prior: NormalBelief, observedMeanGrade: number,
                             observationVariance: number): NormalBelief {
  checkNormal(prior)
  checkNormal({ mean: observedMeanGrade, variance: observationVariance })
  const precision = 1 / prior.variance + 1 / observationVariance
  if (!Number.isFinite(precision)) throw new NumericalFailure("precision", "Updated precision exceeds numeric range.", {
    stage: "inference", values: { priorVariance: prior.variance, observationVariance, precision },
  })

  const priorMorePrecise = prior.variance <= observationVariance
  const anchor = priorMorePrecise ? prior.mean : observedMeanGrade
  const other = priorMorePrecise ? observedMeanGrade : prior.mean
  const smaller = Math.min(prior.variance, observationVariance)
  const larger = Math.max(prior.variance, observationVariance)
  const ratio = smaller / larger
  const variance = smaller / (1 + ratio)

  // A subnormal ratio can round to zero even when its product with a large
  // grade matters. Divide the grade first in that case to retain the correction.
  const weighted = (value: number) => ratio < 2 ** -1022
    ? (value / larger) * smaller
    : value * ratio
  const oppositeSigns = (anchor < 0) !== (other < 0)
  // Opposite signs allow safe addition but their difference could overflow.
  const mean = oppositeSigns
    ? (anchor + weighted(other)) / (1 + ratio)
    : anchor + weighted(other - anchor) / (1 + ratio)
  const posterior = { mean, variance }
  if (!(variance > 0) || !Number.isFinite(1 / variance) || !Number.isFinite(mean)) {
    throw new NumericalFailure("precision", "Updated posterior mean or variance exceeds numeric range.", {
      stage: "inference", values: { mean, variance, observationVariance, priorVariance: prior.variance },
    })
  }
  checkNormal(posterior)
  return posterior
}

/** Validate stored state before using its log probabilities. In particular
 * exp(logWeight) === 0 does not imply that a hypothesis has zero mass.
 */
function checkMixture(belief: MixtureBelief) {
  for (const { hypothesisId, logWeight, distribution } of belief.components) {
    if (logWeight > 0 || (logWeight !== -Infinity && !Number.isFinite(logWeight))) {
      throw new RangeError("Hypothesis " + hypothesisId + " needs a nonpositive log weight.")
    }
    withHypothesis(hypothesisId, () => checkNormal(distribution))
  }
  const total = logSumExp(belief.components.map(component => component.logWeight))
  if (Math.abs(total) > WEIGHT_SUM_TOLERANCE) {
    throw new RangeError("Mixture needs normalized log weights with positive mass.")
  }
}

/** Keep the failure local to the old snapshot and identify the failing component. */
function withHypothesis<T>(id: string, calculate: () => T): T {
  try {
    return calculate()
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    contextual(error, { hypothesisId: id }, "Hypothesis " + id + " failed.")
  }
}

function predictiveLogDensity(prior: NormalBelief, grade: number, noise: number) {
  const variance = prior.variance + noise
  if (Number.isFinite(variance)) return normalLogPdf(grade, prior.mean, variance)
  // Scale both random variables by 1/2 if the sum overflows. Transform the
  // resulting density back to the original grade units with the Jacobian 1/2.
  return normalLogPdf(grade / 2, prior.mean / 2, prior.variance / 4 + noise / 4) - Math.LN2
}

/** Simultaneous Bayes update. Finish evidence calculations against the old
 * snapshot before constructing any of the new component distributions.
 */
export function updateMixture(prior: MixtureBelief, observedMeanGrade: number,
                              observationVariance: number): MixtureBelief {
  checkMixture(prior)
  checkNormal({ mean: observedMeanGrade, variance: observationVariance })
  const evidence = prior.components.map(({ distribution, logWeight, hypothesisId }) =>
    logWeight === -Infinity ? -Infinity :
      withHypothesis(hypothesisId, () => predictiveLogDensity(distribution, observedMeanGrade, observationVariance)))

  // A common offset cancels in Bayes' rule. Remove it before adding weights
  // so equally extreme log densities cannot erase unequal prior odds.
  const reference = Math.max(...evidence)
  const masses = prior.components.map(({ logWeight, hypothesisId }, index) => {
    if (logWeight === -Infinity) return -Infinity
    const mass = logWeight + (evidence[index] - reference)
    if (!Number.isFinite(mass)) throw new NumericalFailure("evidence", "Hypothesis " + hypothesisId + " log mass exceeded numeric range.", {
      stage: "inference", hypothesisId, values: { logWeight, mass },
    })
    return mass
  })
  const weights = normalizeLogWeights(masses)
  return {
    kind: "mixture",
    components: prior.components.map(({ hypothesisId, distribution }, index) => ({
      hypothesisId,
      logWeight: weights[index],
      // Keep even inactive component parameters current for consistent histories.
      distribution: withHypothesis(hypothesisId, () => updateNormal(distribution, observedMeanGrade, observationVariance)),
    })),
  }
}

export function updateBelief(prior: Belief, observedMeanGrade: number,
                             observationVariance: number): Belief {
  if (prior.kind === "mixture") return updateMixture(prior, observedMeanGrade, observationVariance)
  return { kind: "normal", distribution: updateNormal(prior.distribution, observedMeanGrade, observationVariance) }
}

/** Retain the contribution of large values even if exp(logWeight) underflows.
 * The log-domain path also handles subnormal weights with poor relative accuracy.
 */
function weightedValue(value: number, logWeight: number): number {
  if (value === 0 || logWeight === -Infinity) return 0
  if (logWeight < Math.log(2 ** -1022)) {
    return Math.sign(value) * Math.exp(Math.log(Math.abs(value)) + logWeight)
  }
  return value * Math.exp(logWeight)
}

/** The mean and within-component variance are both convex averages.
 * If rounded probabilities cause overflow near MAX_VALUE, recompute in
 * scaled units and divide by their actual floating-point sum.
 */
function weightedAverage(belief: MixtureBelief, field: keyof NormalBelief): number {
  const components = belief.components.filter(c => c.logWeight !== -Infinity)
  const first = components[0].distribution[field]
  if (components.every(c => c.distribution[field] === first)) return first
  const average = compensatedSum(components.map(c => weightedValue(c.distribution[field], c.logWeight)))
  if (Number.isFinite(average)) return average
  const scale = Math.max(...components.map(c => Math.abs(c.distribution[field])))
  const mass = compensatedSum(components.map(c => Math.exp(c.logWeight)))
  const scaled = compensatedSum(components.map(c => weightedValue(c.distribution[field] / scale, c.logWeight)))
  const result = scaled / mass * scale
  if (!Number.isFinite(result)) throw new RangeError("Mixture " + field + " exceeds numeric range.")
  return result
}

export function beliefMean(belief: Belief): number {
  if (belief.kind === "normal") {
    checkNormal(belief.distribution)
    return belief.distribution.mean
  }
  checkMixture(belief)
  return weightedAverage(belief, "mean")
}

/** Total variance in (g/t)^2. The pairwise form of the between-component
 * term avoids subtracting a rounded mixture mean from nearly equal large means.
 * At most ten hypotheses give at most 45 pairs.
 */
export function beliefVariance(belief: Belief): number {
  if (belief.kind === "normal") {
    checkNormal(belief.distribution)
    return belief.distribution.variance
  }
  checkMixture(belief)
  const { components } = belief
  const terms = [weightedAverage(belief, "variance")]
  for (let i = 0; i < components.length; i++) {
    const left = components[i]
    if (left.logWeight === -Infinity) continue
    for (let j = 0; j < i; j++) {
      const right = components[j]
      if (right.logWeight === -Infinity) continue
      const a = left.distribution.mean
      const b = right.distribution.mean
      const logScale = left.logWeight / 2 + right.logWeight / 2
      // Multiply by sqrt(w_i w_j) before squaring. Scale each operand
      // separately when a signed difference would overflow.
      const delta = Number.isFinite(a - b)
        ? weightedValue(a - b, logScale)
        : weightedValue(a, logScale) - weightedValue(b, logScale)
      terms.push(delta * delta)
    }
  }
  const variance = compensatedSum(terms)
  if (!Number.isFinite(variance) || variance <= 0) {
    throw new RangeError("Mixture variance exceeds numeric range.")
  }
  return variance
}

/** Reuse this closure for one decision stream. A mixture draw consumes one
 * categorical uniform before the Normal draw. The stream-local Normal sampler
 * consumes two more uniforms (plus radial retries) or uses its cached spare.
 */
export function createBeliefSampler(random: RandomSource) {
  const sampleNormal = createNormalSampler(random)
  return (belief: Belief): number => {
    if (belief.kind === "normal") {
      checkNormal(belief.distribution)
      return sampleNormal(belief.distribution.mean, belief.distribution.variance)
    }
    checkMixture(belief)
    const probabilities = belief.components.map(c => Math.exp(c.logWeight))
    const { hypothesisId, distribution } = belief.components[sampleCategorical(probabilities, random)]
    return withHypothesis(hypothesisId, () => sampleNormal(distribution.mean, distribution.variance))
  }
}
