import test from "node:test"
import assert from "node:assert/strict"
import {
  compensatedSum, createNormalSampler, logSumExp, normalizeLogWeights, normalLogPdf, normalPdf,
  sampleCategorical, standardNormalCdf,
} from "../app/simulation/probability.ts"
import { createRandomSource, deriveRandomState } from "../app/simulation/random.ts"

function close(actual: number, expected: number, tolerance = 1e-14) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    "Expected " + expected + " within " + tolerance + ", received " + actual)
}

test("Box-Muller caches a standard draw across changes of mean and variance", () => {
  const uniforms = [0.5, 0.125]
  const sample = createNormalSampler(() => uniforms.shift()!)
  // At pi/4 both standard variates equal sqrt(log(2)).
  close(sample(0, 1), Math.sqrt(Math.LN2))
  assert.throws(() => sample(1, 0), /variance/)
  close(sample(-4, 9), -4 + 3 * Math.sqrt(Math.LN2))
  assert.equal(uniforms.length, 0)
})

test("a cached zero is valid, samplers own their caches and signed draws survive", () => {
  const first = [0, 0.5, 0]
  const second = [0.5, 0.5]
  const a = createNormalSampler(() => first.shift()!)
  const b = createNormalSampler(() => second.shift()!)
  close(a(0, 1), Math.sqrt(2 * Math.LN2))
  close(b(0, 1), -Math.sqrt(2 * Math.LN2))
  assert.equal(a(-2, 4), -2)
  close(b(2, 4), 2)
})

test("sampling rejects invalid draws on both coordinates and bounds zero retries", () => {
  let calls = 0
  assert.throws(() => createNormalSampler(() => { calls++; return 0 })(0, 1), /32 consecutive/)
  assert.equal(calls, 32)
  for (const bad of [-1, 1, Infinity, NaN]) {
    const pair = [0.5, bad]
    assert.throws(() => createNormalSampler(() => pair.shift()!)(0, 1), /Uniform/)
    assert.throws(() => createNormalSampler(() => bad)(0, 1), /Uniform/)
    assert.throws(() => sampleCategorical([1], () => bad), /Uniform/)
  }
})

test("categorical boundaries are half-open in original order and skip zero mass", () => {
  const weights = [0, 0.25, 0, 0.5, 0.25, 0]
  for (const [draw, index] of [[0, 1], [0.249, 1], [0.25, 3], [0.75, 4], [1 - 2 ** -32, 4]]) {
    assert.equal(sampleCategorical(weights, () => draw), index)
  }
  assert.equal(sampleCategorical([0, 1, 0], () => 0), 1)
  assert.equal(sampleCategorical([0.5, 0.5 + 5e-11], () => 0.49999999999), 1)
})

test("rounding residue selects the last positive index, never a trailing zero", () => {
  // Nine normalized ninths accumulate to just below one in binary64.
  assert.equal(sampleCategorical([...Array(9).fill(1 / 9), 0], () => 1 - 2 ** -53), 8)
})

test("reject invalid masses before consuming decision randomness", () => {
  for (const weights of [[], [0, 0], [NaN], [Infinity], [-1, 2], [0.9], [1 + 2e-10]]) {
    assert.throws(() => sampleCategorical(weights, () => assert.fail("consumed draw")), /ategorical/)
  }
})

test("direct log PDF survives ordinary underflow and scaling before squaring", () => {
  close(normalPdf(0, 0, 1), 1 / Math.sqrt(2 * Math.PI))
  close(normalPdf(2, 4, 2), Math.exp(-1) / Math.sqrt(4 * Math.PI))
  close(normalLogPdf(6, 4, 4), -0.5 * (Math.log(8 * Math.PI) + 1))
  assert.equal(normalPdf(40, 0, 1), 0)
  close(normalLogPdf(40, 0, 1), -800.9189385332047, 2e-13)
  assert.ok(Number.isFinite(normalLogPdf(1e160, 0, 1e300)))
  assert.ok(Number.isFinite(normalLogPdf(0, 0, Number.MAX_VALUE)))
  // x - mean overflows but the scaled half square is representable.
  assert.ok(Number.isFinite(normalLogPdf(1e308, -1e308, Number.MAX_VALUE)))
})

test("invalid Normal parameters and unrepresentable log densities surface errors", () => {
  for (const bad of [0, -1, Infinity, NaN]) {
    assert.throws(() => normalPdf(0, 0, bad), /variance/)
    assert.throws(() => createNormalSampler(() => 0.5)(0, bad), /variance/)
  }
  assert.throws(() => normalLogPdf(Infinity, 1, 1), /observation/)
  assert.throws(() => normalLogPdf(1, NaN, 1), /mean/)
  assert.throws(() => normalLogPdf(1e200, 0, 1), /range/)
  assert.throws(() => standardNormalCdf(NaN), /invalid/i)
})

test("CDF reference quantiles, symmetry, exact endpoints and complementary tails", () => {
  assert.equal(standardNormalCdf(0), 0.5)
  assert.equal(standardNormalCdf(-Infinity), 0)
  assert.equal(standardNormalCdf(Infinity), 1)
  // Absolute error bound from A&S 7.1.26 divided by two, plus rounding.
  for (const [z, expected] of [[1.96, 0.97500210485178], [-3, 0.00134989803163],
    [-5, 2.8665157188e-7], [1, 0.84134474606854]]) {
    close(standardNormalCdf(z), expected, 7.51e-8)
    close(standardNormalCdf(z) + standardNormalCdf(-z), 1)
  }
  assert.ok(standardNormalCdf(-10) > 0)
})

test("CDF stays monotone and within range across the central region and tails", () => {
  let previous = 0
  for (let i = -12000; i <= 12000; i++) {
    const value = standardNormalCdf(i / 1000)
    assert.ok(previous <= value && value <= 1)
    previous = value
  }
})

test("shifted normalization preserves tiny log masses and exact zeros", () => {
  close(logSumExp([-1000, -1002]), -999.873071988957, 2e-13)
  const logs = normalizeLogWeights([-1000, -1002, -Infinity, -2000])
  close(logs.map(Math.exp).reduce((a, b) => a + b), 1)
  assert.equal(logs[2], -Infinity)
  assert.ok(Number.isFinite(logs[3]))
  assert.equal(Math.exp(logs[3]), 0)
  assert.ok(logSumExp([0, -40]) > 0)
})

test("shifting avoids cancellation and preserves representable translations", () => {
  assert.deepEqual(normalizeLogWeights([-1e300, -1e300]), [-Math.LN2, -Math.LN2])
  assert.deepEqual(normalizeLogWeights([0, -2]), normalizeLogWeights([1e6, 999998]))
  close(logSumExp([32, 30]) - 32, logSumExp([0, -2]))
  assert.deepEqual(normalizeLogWeights([-Infinity, 3]), [-Infinity, 0])
})

test("empty log sums, unsupported infinities and unrepresentable finite ratios", () => {
  for (const weights of [[], [-Infinity, -Infinity]]) {
    assert.equal(logSumExp(weights), -Infinity)
    assert.throws(() => normalizeLogWeights(weights), /positive mass/)
  }
  for (const bad of [Infinity, NaN]) {
    assert.throws(() => logSumExp([0, bad]), /Log masses/)
    assert.throws(() => normalizeLogWeights([bad]), /Log masses/)
  }
  assert.throws(() => normalizeLogWeights([Number.MAX_VALUE, -Number.MAX_VALUE]), /range/)
})

// Fixed development keys, never evaluation seeds. Six ideal-model standard
// errors give conservative regression thresholds without prescribing exact draws.
const count = 100_000
function source(id: string) {
  return createRandomSource(deriveRandomState({ purpose: "observation", replicationIndex: 0, id }, 20261216))
}

test("simulated N(4,0.25) mean, unbiased variance and adjacent pair dependence", t => {
  const sample = createNormalSampler(source("test-normal"))
  let sum = 0
  let squares = 0
  let pairProducts = 0
  let previous = 0
  for (let i = 0; i < count; i++) {
    const centered = sample(4, 0.25) - 4
    sum += centered
    squares += centered ** 2
    if (i % 2) pairProducts += previous * centered
    previous = centered
  }
  const mean = 4 + sum / count
  const variance = (squares - sum ** 2 / count) / (count - 1)
  // Independent standardized pair products have mean 0 and variance 1.
  const averageProduct = pairProducts / (0.25 * count / 2)
  t.diagnostic(JSON.stringify({ mean, variance, averageProduct }))
  close(mean, 4, 6 * Math.sqrt(0.25 / count))
  close(variance, 0.25, 6 * 0.25 * Math.sqrt(2 / (count - 1)))
  close(averageProduct, 0, 6 / Math.sqrt(count / 2))
})

test("simulated categorical proportions stay within six binomial standard errors", t => {
  const random = source("test-categorical")
  const weights = [0.6, 0.3, 0.1]
  const counts = [0, 0, 0]
  for (let i = 0; i < count; i++) counts[sampleCategorical(weights, random)]++
  t.diagnostic(JSON.stringify(counts))
  weights.forEach((p, i) => close(counts[i] / count, p, 6 * Math.sqrt(p * (1 - p) / count)))
})

test("Neumaier residuals preserve small terms through cancellation in either order", () => {
  assert.equal(compensatedSum([1e16, 1, 1]), 1e16 + 2)
  assert.equal(compensatedSum([1e16, 1e-16]), 1e16)
  assert.equal(compensatedSum([1e16, 1e-16, -1e16]), 1e-16)
  assert.equal(compensatedSum([1e-16, -1e16, 1e16]), 1e-16)
})

test("simulated Normal empirical CDF at one SD agrees with Phi(1)", t => {
  // Each indicator X < 4.5 is Bernoulli for N(4,0.25). Use a fresh fixed key.
  const sample = createNormalSampler(source("test-normal-cdf"))
  const expected = 0.84134474606854
  let below = 0
  for (let i = 0; i < count; i++) if (sample(4, 0.25) < 4.5) below++
  t.diagnostic("Normal CDF " + below / count)
  close(below / count, expected, 6 * Math.sqrt(expected * (1 - expected) / count))
})
