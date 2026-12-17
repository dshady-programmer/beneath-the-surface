import test from "node:test"
import assert from "node:assert/strict"
import { applyExtraction, extractBlock, readObservation, realizedReward } from "../app/simulation/environment.ts"
import { fixture, states } from "./operationFixtures.ts"

const { config } = fixture([["__proto__", 250, 5, 4], ["B", 100, -1]], 100, 1)
const streams = Object.freeze({ observationsByBlock: Object.freeze({
  ["__proto__"]: Object.freeze([-1, 0]), B: Object.freeze([2]),
}) })

test("one signed operation updates the selected belief once and preserves residual ore", () => {
  const [prior] = states(config)
  const before = structuredClone({ prior, config, streams })
  const first = extractBlock(config, streams, prior)
  assert.equal(first.observedMeanGrade, -1)
  assert.equal(first.reward, -100)
  assert.equal(first.nextBlock.extractionCount, 1)
  // Precision = 1 + 1/4, mean = (4 - 1/4) / 1.25.
  assert.deepEqual(first.nextBlock.currentMeanGradeBelief, {
    kind: "normal", distribution: { mean: 3, variance: 0.8 },
  })
  assert.equal(first.remainingOperations, 1)
  assert.equal(first.remainingReserveTonnes, 150)
  // Inspect the entire stream even though campaign budgeting belongs to M5.
  const second = extractBlock(config, streams, first.nextBlock)
  assert.equal(second.reward, 0)
  assert.equal(second.remainingOperations, 0)
  assert.equal(second.remainingReserveTonnes, 50)
  assert.throws(() => extractBlock(config, streams, second.nextBlock), /Depleted/)
  assert.deepEqual({ prior, config, streams }, before)
})

test("different campaign schedules consume identical nth observations without shared cursors", () => {
  const { config: longer } = fixture([["__proto__", 250, 5, 4], ["B", 100, -1]], 100, 3)
  const [a1, b1] = states(longer)
  const [a2] = states(longer, [], true)
  const left = extractBlock(longer, streams, a1)
  const right = extractBlock(longer, streams, a2)
  assert.equal(left.observedMeanGrade, right.observedMeanGrade)
  assert.equal(extractBlock(longer, streams, b1).reward, 200)
  assert.equal(readObservation(longer, streams, left.nextBlock), readObservation(longer, streams, right.nextBlock))
  assert.equal(readObservation(longer, streams, a1), -1)
  const belief = right.nextBlock.currentMeanGradeBelief
  assert.ok(belief.kind === "mixture")
  assert.equal(belief.components[0].distribution.variance, 0.8)
  assert.equal(belief.components[1].distribution.variance, 9 / 3.25)
})

test("lookup requires own keys, full stream length and a finite current observation", () => {
  const [prior] = states(config)
  for (const stream of [[], [2], [2, 3, 4], [NaN, 3], [Infinity, -2], new Array(2)]) {
    assert.throws(() => readObservation(config, { observationsByBlock: { ["__proto__"]: stream } }, prior))
  }
  assert.throws(() => readObservation(config,
    { observationsByBlock: Object.create(streams.observationsByBlock) }, prior), /Missing/)
  assert.throws(() => readObservation(config, { observationsByBlock: {} }, prior), /Missing/)
  // A lookup must never inspect future grades.
  const stream = [5, 6]
  Object.defineProperty(stream, 1, { get: () => assert.fail("read future grade") })
  assert.equal(readObservation(config, { observationsByBlock: { ["__proto__"]: stream } }, prior), 5)
})

test("reject unknown blocks, invalid indices, unusable rewards and invalid observations", () => {
  const [prior] = states(config)
  assert.throws(() => applyExtraction(config, { ...prior, id: "missing" }, 1), /Unknown/)
  for (const extractionCount of [-1, 0.5, 2, 3, NaN]) {
    assert.throws(() => extractBlock(config, streams, { ...prior, extractionCount }), RangeError)
  }
  for (const q of [0, -1, 2.2, Infinity]) assert.throws(() => realizedReward(q, 1))
  for (const x of [Infinity, NaN, Number.MAX_VALUE]) assert.throws(() => applyExtraction(config, prior, x))
  assert.equal(realizedReward(50, -0.25), -12.5)
  assert.equal(prior.extractionCount, 0)
})

test("conditional failure includes the block and inactive hypothesis and preserves the old state", () => {
  const [prior] = states(config, [], true)
  const belief = prior.currentMeanGradeBelief
  assert.ok(belief.kind === "mixture")
  Object.assign(belief.components[0], { logWeight: 0 })
  Object.assign(belief.components[1], { logWeight: -Infinity })
  Object.assign(belief.components[1].distribution, { variance: 1e-308 })
  const modified = structuredClone(config)
  Object.assign(modified.blocks[0], { observationVariance: 1e-308 })
  const before = structuredClone(prior)
  assert.throws(() => extractBlock(modified, streams, prior), /block __proto__.*Hypothesis __proto__-2.*precision/)
  assert.deepEqual(prior, before)
})
