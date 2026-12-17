import test from "node:test"
import assert from "node:assert/strict"
import {
  beliefMean, beliefVariance, createBeliefSampler, initializeMixtureBelief,
  initializeStandardBelief, updateBelief, updateMixture, updateNormal,
} from "../app/simulation/posterior.ts"
import { createRandomSource, deriveRandomState } from "../app/simulation/random.ts"
import { prepareScenario } from "../app/simulation/scenario.ts"
import type { MixtureBelief, NormalBelief } from "../app/simulation/types.ts"

// Relative comparisons also exercise tiny nonzero quantities. Near a theoretical
// zero, supply an explicit absolute tolerance for floating-point cancellation.
function close(actual: number, expected: number, relative = 2e-13, absolute = 0) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected),
    "expected " + expected + ", received " + actual)
}

function mixture(...rows: [number, number, number][]): MixtureBelief {
  return { kind: "mixture", components: rows.map(([weight, mean, variance], index) => ({
    hypothesisId: "H" + index, logWeight: Math.log(weight), distribution: { mean, variance },
  })) }
}

const shared = mixture([0.9, 4, 0.01], [0.1, 4, 1])
const differing = mixture([0.7, 4, 0.01], [0.3, 2.5, 0.5])

// Test-only batch precision calculation is independent of the ratio update.
function batch(prior: NormalBelief, observations: number[], noise: number) {
  const variance = 1 / (1 / prior.variance + observations.length / noise)
  const total = observations.reduce((a, b) => a + b, 0)
  return { mean: variance * (prior.mean / prior.variance + total / noise), variance }
}

test("prepared names survive renaming while beliefs, identity and stream state stay fixed", () => {
  const block = {
    id: "A", name: "Survey", observationVariance: 1, reserveTonnes: 200,
    priorMeanGradeBelief: { mean: 4, variance: 0.109 },
    hypotheses: [{ id: "H0", name: "Strong", weight: 0.9, variance: 0.01 },
      { id: "H1", name: "Weak", weight: 0.1, variance: 1 },
      { id: "H2", name: "Inactive", weight: 0, variance: 2 }],
  }
  function snapshot(trueMean: number) {
    const result = prepareScenario({
      config: { blocks: [block], operationBudget: 2, tonnesPerOperation: 100 },
      truth: { trueMeanByBlock: { A: trueMean } },
    }, { seed: 42, replications: 1 })
    assert.ok(result.valid)
    return result.config.blocks[0]
  }
  const original = snapshot(2)
  block.name = "Edited"
  block.hypotheses[0].name = "Changed"
  const renamed = snapshot(-1)
  assert.equal(renamed.name, "Edited")
  assert.equal(renamed.hypotheses[0].name, "Changed")
  assert.equal(original.name, "Survey")
  assert.equal(original.hypotheses[0].name, "Strong")
  const state = (id: string) => deriveRandomState({ purpose: "observation", id, replicationIndex: 0 })
  assert.deepEqual(state(original.id), state(renamed.id))
  const standard = initializeStandardBelief(original)
  const hierarchical = initializeMixtureBelief(original)
  assert.deepEqual(standard, initializeStandardBelief(renamed))
  assert.deepEqual(hierarchical, initializeMixtureBelief(renamed))
  assert.deepEqual(standard.distribution, { mean: 4, variance: 0.109 })
  assert.notEqual(standard.distribution, original.priorMeanGradeBelief)
  assert.deepEqual(hierarchical.components.map(c => c.hypothesisId), ["H0", "H1", "H2"])
  assert.deepEqual(hierarchical.components.map(c => c.distribution), [
    { mean: 4, variance: 0.01 }, { mean: 4, variance: 1 }, { mean: 4, variance: 2 }])
  assert.equal(hierarchical.components[2].logWeight, -Infinity)
  assert.notEqual(hierarchical.components[0].distribution, original.priorMeanGradeBelief)
  close(beliefMean(standard), 4)
  close(beliefVariance(standard), 0.109)
})

test("initialization explicitly drops nested hidden fields even on structurally wider inputs", () => {
  const block = {
    id: "A", name: "A", observationVariance: 1, reserveTonnes: 100, extractionCapacity: 1,
    trueMean: 77, futureObservations: [55],
    priorMeanGradeBelief: { mean: 4, variance: 1, trueMean: 77 },
    hypotheses: [{ id: "H0", name: "A", weight: 1, variance: 1, future: 55 }],
  }
  assert.deepEqual(initializeMixtureBelief(block), mixture([1, 4, 1]))
  assert.deepEqual(initializeStandardBelief(block), { kind: "normal", distribution: { mean: 4, variance: 1 } })
})

test("one operation uses its own variance and leaves prior snapshots intact", () => {
  const prior = Object.freeze({ mean: 4, variance: 1 })
  const next = updateBelief({ kind: "normal", distribution: prior }, 2, 1)
  assert.deepEqual(next, { kind: "normal", distribution: { mean: 3, variance: 0.5 } })
  assert.deepEqual(updateNormal(prior, 0, 3), { mean: 3, variance: 0.75 })
  assert.deepEqual(updateNormal(prior, -8, 1), { mean: -2, variance: 0.5 })
  assert.deepEqual(prior, { mean: 4, variance: 1 })
})

test("100 grades averaging 2 give the documented Normal and mixture posteriors", t => {
  let normal = { mean: 4, variance: 0.01 }
  let hierarchical = shared
  for (let i = 0; i < 100; i++) {
    const x = i % 2 ? 1 : 3
    normal = updateNormal(normal, x, 1)
    hierarchical = updateMixture(hierarchical, x, 1)
  }
  close(normal.mean, 3)
  close(normal.variance, 0.005)
  const [strong, weak] = hierarchical.components
  close(strong.distribution.mean, 3)
  close(strong.distribution.variance, 0.005)
  close(weak.distribution.mean, 204 / 101)
  close(weak.distribution.variance, 1 / 101)
  // Batch odds from the density of the mean at 2 under the two hypotheses.
  const odds = 9 * Math.sqrt(1.01 / 0.02) * Math.exp(-2 / 0.02 + 2 / 1.01)
  close(Math.exp(strong.logWeight), odds / (1 + odds), 2e-12)
  t.diagnostic(JSON.stringify({ strongWeight: Math.exp(strong.logWeight) }))
})

test("Normal updates move towards each observation and agree with batch at every prefix", () => {
  const prior = { mean: -2.4, variance: 3.8 }
  const grades = [2, 0, -3.5, 6, 0.02, 4.2]
  let current = prior
  for (const [index, x] of grades.entries()) {
    const next = updateNormal(current, x, 0.7)
    assert.ok(next.variance < current.variance)
    assert.ok(next.mean >= Math.min(x, current.mean) && next.mean <= Math.max(x, current.mean))
    const expected = batch(prior, grades.slice(0, index + 1), 0.7)
    close(next.mean, expected.mean)
    close(next.variance, expected.variance)
    current = next
  }
})

test("ratio arithmetic handles huge sums, opposite signs and precision-weighted numerator overflow", () => {
  const max = Number.MAX_VALUE
  assert.deepEqual(updateNormal({ mean: max, variance: max }, -max, max),
    { mean: 0, variance: max / 2 })
  close(updateNormal({ mean: 1e300, variance: 1e-200 }, 1e300, 1e-200).mean, 1e300)
  // A naive gain rounds to one and loses the old centre's contribution.
  close(updateNormal({ mean: 1e200, variance: 1e200 }, 0, 1).mean, 1)
  // The variance ratio itself underflows, but multiplying by 1e300 recovers 1e-100.
  close(updateNormal({ mean: 0, variance: 1e-200 }, 1e300, 1e200).mean, 1e-100)
  close(updateNormal({ mean: -1e300, variance: 1e200 }, 0, 1e-200).mean, -1e-100)
})

test("unusable variances, precision overflow and invalid grades raise errors", () => {
  const prior = { mean: 0, variance: 1 }
  for (const variance of [0, -1, NaN, Infinity, Number.MIN_VALUE]) {
    assert.throws(() => updateNormal({ mean: 0, variance }, 0, 1), /Variance/)
    assert.throws(() => updateNormal(prior, 0, variance), /Variance/)
  }
  assert.throws(() => updateNormal({ mean: 0, variance: 1e-308 }, 0, 1e-308), /precision/)
  assert.throws(() => updateNormal(prior, Infinity, 1), /finite/)
  assert.throws(() => updateNormal({ mean: NaN, variance: 1 }, 0, 1), /finite/)
})

test("predictive evidence uses the old distribution, with new parameters returned separately", t => {
  const prior = mixture([0.5, 4, 1], [0.5, 2, 1])
  const old = structuredClone(prior)
  const updated = updateMixture(prior, 2, 1)
  const density = Math.exp(-1) / Math.sqrt(4 * Math.PI)
  t.diagnostic(JSON.stringify({ predictiveDensity: density }))
  close(Math.exp(updated.components[0].logWeight), density / (density + 1 / Math.sqrt(4 * Math.PI)))
  assert.deepEqual(updated.components[0].distribution, { mean: 3, variance: 0.5 })
  assert.deepEqual(prior, old)
  assert.notEqual(updated.components, prior.components)
  updated.components.forEach((component, i) => {
    assert.notEqual(component, prior.components[i])
    assert.notEqual(component.distribution, prior.components[i].distribution)
    assert.equal(component.hypothesisId, prior.components[i].hypothesisId)
  })
  assert.deepEqual(updateBelief(prior, 2, 1), updated)
})

test("hierarchical sequential inference agrees with independent batch evidence in both orders", () => {
  const grades = [3.1, -1, 2.4, 0, 4.5]
  const noise = 1.3
  const average = grades.reduce((a, b) => a + b) / grades.length
  // The within-batch residual factor is common, so the average suffices.
  const masses = differing.components.map(({ distribution: d, logWeight }) => {
    const v = d.variance + noise / grades.length
    return Math.exp(logWeight - (average - d.mean) ** 2 / (2 * v)) / Math.sqrt(v)
  })
  for (const sequence of [grades, [...grades].reverse()]) {
    const result = sequence.reduce((prior, x) => updateMixture(prior, x, noise), differing)
    result.components.forEach(({ distribution, logWeight }, i) => {
      const expected = batch(differing.components[i].distribution, grades, noise)
      close(distribution.mean, expected.mean)
      close(distribution.variance, expected.variance)
      close(Math.exp(logWeight), masses[i] / (masses[0] + masses[1]))
    })
    close(result.components.reduce((total, c) => total + Math.exp(c.logWeight), 0), 1)
  }
})

test("a finite log weight recovers after ordinary probability underflows", () => {
  const prior = mixture([0.5, 0, 0.01], [0.5, 0, 1], [0, 0, 0.3])
  const first = updateMixture(prior, 100, 1)
  const small = first.components[0].logWeight
  assert.ok(Number.isFinite(small))
  assert.equal(Math.exp(small), 0)
  const second = updateMixture(first, -100, 1)
  // The sample mean is again zero. Only the batch predictive scale differs.
  const odds = Math.sqrt(1.5 / 0.51)
  close(Math.exp(second.components[0].logWeight), odds / (1 + odds), 5e-12)
  assert.equal(first.components[0].logWeight, small)
  assert.equal(second.components[2].logWeight, -Infinity)
  close(second.components[2].distribution.variance, 0.3 / 1.6)
})

test("identical component evidence preserves odds even for huge common log densities", () => {
  const updated = updateMixture(mixture([0.8, 0, 1], [0.2, 0, 1]), 1e100, 1)
  close(Math.exp(updated.components[0].logWeight), 0.8)
  close(Math.exp(updated.components[1].logWeight), 0.2)
})

test("invalid log masses and unrepresentable finite evidence fail explicitly", () => {
  for (const invalid of [mixture(), mixture([0, 1, 1]), mixture([NaN, 1, 1]),
    mixture([Infinity, 0, 1]), mixture([0.2, 0, 1])]) {
    assert.throws(() => updateMixture(invalid, 1, 1), RangeError)
  }
  const extreme: MixtureBelief = { kind: "mixture", components: [
    { hypothesisId: "a", logWeight: -1.7e308, distribution: { mean: 1e154, variance: 1 } },
    { hypothesisId: "b", logWeight: 0, distribution: { mean: 0, variance: 1 } },
  ] }
  assert.throws(() => updateMixture(extreme, 0, 1), /log mass/)
  assert.throws(() => updateMixture(shared, 1e200, 1), /log density/)
})

test("overflowing predictive variance sum can be evaluated in rescaled grade units", () => {
  const v = Number.MAX_VALUE
  const next = updateMixture(mixture([0.5, 0, v], [0.5, 0, v / 2]), 0, v)
  const odds = Math.sqrt(1.5 / 2)
  close(Math.exp(next.components[0].logWeight), odds / (1 + odds))
})

test("total variance matches both worked mixtures and a single active Normal", () => {
  close(beliefMean(shared), 4)
  close(beliefVariance(shared), 0.109)
  close(beliefMean(differing), 3.55)
  close(beliefVariance(differing), 0.6295)
  const prior = mixture([0, Number.MAX_VALUE, 1], [1, 2, 3])
  const result = updateMixture(prior, -2, 1)
  const normal = updateNormal({ mean: 2, variance: 3 }, -2, 1)
  close(beliefMean(result), normal.mean)
  close(beliefVariance(result), normal.variance)
  assert.equal(result.components[0].logWeight, -Infinity)
})

test("pairwise variance retains small spreads on large offsets and extreme rare contributions", () => {
  // 1e16 + 1 is unrepresentable. The true between-component variance is 1.
  close(beliefVariance(mixture([0.5, 1e16, 2], [0.5, 1e16 + 2, 2])), 3)
  const rare: MixtureBelief = { kind: "mixture", components: [
    { hypothesisId: "a", logWeight: 0, distribution: { mean: 0, variance: 1 } },
    { hypothesisId: "b", logWeight: -800, distribution: { mean: 1e200, variance: 1 } },
  ] }
  close(beliefMean(rare), Math.exp(200 * Math.LN10 - 800))
  close(beliefVariance(rare), 1 + Math.exp(400 * Math.LN10 - 800))
  assert.equal(rare.components[1].logWeight, -800)
  assert.throws(() => beliefVariance(mixture([0.5, 1e200, 1], [0.5, -1e200, 1])), /range/)
})

test("categorical then Normal uses only the chosen component and reuses the standard spare", () => {
  const before = structuredClone(differing)
  const inputs = [0.9, 0.5, 0.125, 0]
  const sample = createBeliefSampler(() => inputs.shift()!)
  close(sample(differing), 2.5 + Math.sqrt(0.5 * Math.LN2))
  close(sample(differing), 4 + Math.sqrt(0.01 * Math.LN2))
  assert.equal(inputs.length, 0)
  assert.deepEqual(differing, before)
  const other = [0, 0.5, 0]
  const draw = createBeliefSampler(() => other.shift()!)
  close(draw(mixture([0, -9, 1], [1, 4, 1])), 4 + Math.sqrt(2 * Math.LN2))
  assert.equal(draw({ kind: "normal", distribution: { mean: 7, variance: 1 } }), 7)
})

test("simulated mixture draws match the first two moments and the probability below 3", t => {
  const count = 100_000
  const sample = createBeliefSampler(createRandomSource(deriveRandomState({
    purpose: "observation", replicationIndex: 0, id: "test-mixture",
  }, 20261216)))
  let sum = 0
  let squares = 0
  let below = 0
  for (let i = 0; i < count; i++) {
    const grade = sample(differing)
    sum += grade - 3.55
    squares += (grade - 3.55) ** 2
    if (grade < 3) below++
  }
  const mean = 3.55 + sum / count
  const variance = (squares - sum ** 2 / count) / (count - 1)
  // Fourth central moment around the mixture centre from each shifted Normal.
  const fourth = (d: number, v: number) => d ** 4 + 6 * d ** 2 * v + 3 * v ** 2
  const moment = 0.7 * fourth(0.45, 0.01) + 0.3 * fourth(-1.05, 0.5)
  const varianceSE = Math.sqrt((moment - (count - 3) / (count - 1) * 0.6295 ** 2) / count)
  // 0.7 Phi(-10) + 0.3 Phi(1/sqrt(2)) distinguishes a moment-matched Normal.
  const p = 0.22807498167195397
  t.diagnostic(JSON.stringify({ mean, variance, belowThree: below / count }))
  close(mean, 3.55, 0, 6 * Math.sqrt(0.6295 / count))
  close(variance, 0.6295, 0, 6 * varianceSE)
  close(below / count, p, 0, 6 * Math.sqrt(p * (1 - p) / count))
})

test("duplicating identical extreme components cannot change either moment", () => {
  // Eight rounded exp(log(1/8)) terms times MAX_VALUE overflow a naive sum.
  const max = Number.MAX_VALUE
  const identical = mixture(...Array.from({ length: 8 }, (): [number, number, number] => [1 / 8, max, max]))
  assert.equal(beliefMean(identical), max)
  assert.equal(beliefVariance(identical), max)
})

test("relabeling the component order only permutes posterior entries", () => {
  const reversed: MixtureBelief = { kind: "mixture", components: [...shared.components].reverse() }
  const forward = updateMixture(shared, 2, 1)
  const backward = updateMixture(reversed, 2, 1)
  assert.deepEqual([...backward.components].reverse(), forward.components)
  assert.notEqual(forward.components[0].distribution.mean, forward.components[1].distribution.mean)
  close(beliefMean(forward), beliefMean(backward))
  close(beliefVariance(forward), beliefVariance(backward))
})

test("finite log weights survive sampling underflow and still update with new evidence", () => {
  const rare: MixtureBelief = { kind: "mixture", components: [
    { hypothesisId: "tiny", logWeight: -900, distribution: { mean: 60, variance: 1 } },
    { hypothesisId: "common", logWeight: 0, distribution: { mean: 0, variance: 1 } },
  ] }
  const inputs = [0, 0.5, 0]
  const sample = createBeliefSampler(() => inputs.shift()!)
  close(sample(rare), Math.sqrt(2 * Math.LN2))
  assert.equal(rare.components[0].logWeight, -900)
  // The predictive variance is 2 in both components. A grade of 60 adds
  // 60^2 / 4 = 900 to the tiny component's log odds, giving equal odds.
  const recovered = updateMixture(rare, 60, 1)
  close(Math.exp(recovered.components[0].logWeight), 0.5, 1e-12)
})

test("a positive interval narrower than the uniform grid may still contain zero", () => {
  const tiny = mixture([2 ** -60, 100, 1], [1, 0, 1])
  const inputs = [0, 0.5, 0, 2 ** -53]
  const sample = createBeliefSampler(() => inputs.shift()!)
  close(sample(tiny), 100 + Math.sqrt(2 * Math.LN2))
  assert.equal(sample(tiny), 0)
})

test("a failed observation update cannot partially change previous components", () => {
  const prior = mixture([0.4, 1, 1], [0.6, 2, 1e-308])
  const before = structuredClone(prior)
  assert.throws(() => updateMixture(prior, 2, 1e-308), /precision/)
  assert.deepEqual(prior, before)
})

test("positive log weights fail even inside the total normalization tolerance", () => {
  const invalid = mixture([1 + 1e-12, 0, 1])
  assert.throws(() => beliefMean(invalid), /H0.*nonpositive/)
  assert.throws(() => beliefVariance(invalid), /H0.*nonpositive/)
  assert.throws(() => updateMixture(invalid, 0, 1), /H0.*nonpositive/)
  assert.throws(() => createBeliefSampler(() => assert.fail())(invalid), /H0.*nonpositive/)
})

test("inactive hypotheses update for diagnostics and a failed update is atomic", () => {
  const next = updateMixture(mixture([1, 4, 0.01], [0, 4, 1]), 2, 1)
  close(next.components[0].distribution.mean, 402 / 101)
  close(next.components[0].distribution.variance, 1 / 101)
  assert.deepEqual(next.components[1].distribution, { mean: 3, variance: 0.5 })
  assert.equal(next.components[1].logWeight, -Infinity)
  const prior = mixture([1, 4, 1], [0, 4, 1e-308])
  const before = structuredClone(prior)
  assert.throws(() => updateMixture(prior, 2, 1e-308), /H1.*precision/)
  assert.deepEqual(prior, before)
})

test("convex fallback rescales distinct near-maximum fields despite rounded weight overflow", () => {
  const max = Number.MAX_VALUE
  const rows = Array.from({ length: 8 }, (_, i): [number, number, number] =>
    [1 / 8, i ? max : max * (1 - Number.EPSILON), max])
  const prior = mixture(...rows, [0, -max, 1])
  assert.equal(rows.reduce((s, [w, x]) => s + Math.exp(Math.log(w)) * x, 0), Infinity)
  close(beliefMean(prior), max)
  const variances = mixture(...rows.map(([w, x]): [number, number, number] => [w, 0, x]))
  close(beliefVariance(variances), max)
})

test("signed log products and distributed pair scaling retain representable results", () => {
  const rare: MixtureBelief = { kind: "mixture", components: [
    { hypothesisId: "small", logWeight: -400 * Math.LN10, distribution: { mean: -1e300, variance: 1 } },
    { hypothesisId: "large", logWeight: 0, distribution: { mean: 0, variance: 1 } },
  ] }
  close(beliefMean(rare), -1e-100)
  const extreme = { ...rare, components: rare.components.map((c, i) => ({
    ...c, distribution: { mean: i ? 1e308 : -1e308, variance: 1 },
  })) }
  close(beliefVariance(extreme), 4e216)
  close(beliefVariance(mixture([1e-200, 1e200, 1], [1, 0, 1])), 1e200)
})
