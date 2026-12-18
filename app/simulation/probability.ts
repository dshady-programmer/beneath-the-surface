import { NumericalFailure } from "./diagnostics.ts"
import { WEIGHT_SUM_TOLERANCE } from "./constants.ts"
import type { RandomSource } from "./types.ts"

export function uniform(random: RandomSource): number {
  const draw = random()
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) {
    throw new RangeError("Uniform draw must be finite and in [0, 1).")
  }
  return draw
}

function standardDeviation(mean: number, variance: number): number {
  if (!Number.isFinite(mean)) throw new RangeError("Normal mean must be finite.")
  if (!Number.isFinite(variance) || variance <= 0) {
    throw new RangeError("Normal variance must be positive and finite.")
  }
  return Math.sqrt(variance)
}

/** Reuse one sampler per stream. Each Box-Muller pair consumes two uniforms
 * plus retries for a zero radius input. Cache the standard variate so the
 * second call can use a different mean (g/t) and variance ((g/t)^2).
 */
export function createNormalSampler(random: RandomSource) {
  let spare: number | undefined
  return (mean: number, variance: number): number => {
    const deviation = standardDeviation(mean, variance)
    let standard: number
    if (spare !== undefined) {
      standard = spare
      spare = undefined
    } else {
      let radialInput = 0
      for (let attempt = 0; attempt < 32 && radialInput === 0; attempt++) {
        radialInput = uniform(random)
      }
      if (radialInput === 0) throw new NumericalFailure("draw", "Box-Muller received 32 consecutive zeros.")
      const radius = Math.sqrt(-2 * Math.log(radialInput))
      const angle = 2 * Math.PI * uniform(random)
      standard = radius * Math.cos(angle)
      spare = radius * Math.sin(angle)
    }
    const sample = mean + deviation * standard
    if (!Number.isFinite(sample)) throw new NumericalFailure("draw", "Normal sample exceeded numeric range.", { values: { mean, variance, sample } })
    return sample
  }
}

/** Returns an original array index. Validate before drawing, then normalize
 * within the same tolerance as scenario preparation. Exact zeros own no interval.
 */
export function sampleCategorical(weights: readonly number[], random: RandomSource): number {
  let total = 0
  let lastPositive = -1
  for (const [index, weight] of weights.entries()) {
    if (!Number.isFinite(weight) || weight < 0) throw new RangeError("Invalid categorical weight.")
    if (weight > 0) lastPositive = index
    total += weight
  }
  if (lastPositive < 0 || Math.abs(total - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new RangeError("Categorical weights must have positive mass and sum to one.")
  }
  const draw = uniform(random)
  let cumulative = 0
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] === 0) continue
    cumulative += weights[i] / total
    if (draw < cumulative) return i
  }
  // Only floating-point residue is possible after validating the total and draw.
  return lastPositive
}

/** Natural log density at a finite grade. Standardize before squaring.
 * If subtraction overflows, scaling the operands first can recover the result.
 */
export function normalLogPdf(x: number, mean: number, variance: number): number {
  if (!Number.isFinite(x)) throw new RangeError("Normal density requires a finite observation.")
  const deviation = standardDeviation(mean, variance)
  const difference = x - mean
  const z = Number.isFinite(difference) ? difference / deviation : x / deviation - mean / deviation
  const result = -0.5 * (Math.log(2 * Math.PI) + Math.log(variance)) - 0.5 * z * z
  if (!Number.isFinite(result)) throw new NumericalFailure("evidence", "Normal log density exceeded numeric range.", { stage: "inference", values: { x, mean, variance, result } })
  return result
}

/** Underflow to zero in the tails is legitimate. Use normalLogPdf for evidence. */
export function normalPdf(x: number, mean: number, variance: number): number {
  return Math.exp(normalLogPdf(x, mean, variance))
}

/** Abramowitz & Stegun 7.1.26 applied to |z|/sqrt(2). Approximate absolute
 * CDF error <= 7.5e-8 plus rounding. Relative tail accuracy is not guaranteed.
 * Evaluate the small tail directly to avoid subtraction near zero probability.
 */
export function standardNormalCdf(z: number): number {
  if (z === 0) return 0.5
  if (z === Infinity) return 1
  if (z === -Infinity) return 0
  if (!Number.isFinite(z)) throw new RangeError("Invalid standard Normal argument.")
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const polynomial = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t
  const tail = 0.5 * polynomial * Math.exp(-x * x)
  return z < 0 ? tail : 1 - tail
}

/** Scale all terms by the largest mass. Keep one maximum separate so
 * log1p retains small contributions even when 1 + remainder rounds to 1.
 */
function shiftedSum(values: readonly number[]) {
  let maximum = -Infinity
  let peak = -1
  for (const [i, value] of values.entries()) {
    if (value !== -Infinity && !Number.isFinite(value)) {
      throw new RangeError("Log masses must be finite or negative infinity.")
    }
    if (value > maximum) {
      maximum = value
      peak = i
    }
  }
  let remainder = 0
  if (peak >= 0) {
    for (let i = 0; i < values.length; i++) {
      if (i !== peak) remainder += Math.exp(values[i] - maximum)
    }
  }
  return { maximum, logShiftedSum: Math.log1p(remainder) }
}

/** Empty and all-zero mass have log sum -Infinity. */
export function logSumExp(values: readonly number[]): number {
  const { maximum, logShiftedSum } = shiftedSum(values)
  return maximum + logShiftedSum
}

/** Preserve finite log weights even when their ordinary probabilities underflow.
 * Fail explicitly if a finite log ratio itself exceeds the representable range.
 */
export function normalizeLogWeights(values: readonly number[]): number[] {
  const { maximum, logShiftedSum } = shiftedSum(values)
  if (maximum === -Infinity) throw new RangeError("Cannot normalize without positive mass.")
  return values.map(value => {
    if (value === -Infinity) return -Infinity
    const normalized = (value - maximum) - logShiftedSum
    if (!Number.isFinite(normalized)) throw new NumericalFailure("evidence", "Log weight difference exceeded numeric range.", { stage: "inference", values: { normalized } })
    return normalized
  })
}

/** Neumaier compensated sum. Add the residual lost in each rounded addition
 * to a separate correction, using the operand of larger magnitude first.
 * Callers decide whether a nonfinite result warrants rescaling or an error.
 */
export function addCompensated(total: number, correction: number, term: number) {
  const next = total + term
  const residual = Math.abs(total) >= Math.abs(term)
    ? (total - next) + term : (term - next) + total
  return { total: next, correction: correction + residual }
}

export function compensatedSum(terms: readonly number[]): number {
  let accumulator = { total: 0, correction: 0 }
  for (const term of terms) accumulator = addCompensated(accumulator.total, accumulator.correction, term)
  return accumulator.total + accumulator.correction
}
