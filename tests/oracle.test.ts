import test from "node:test"
import assert from "node:assert/strict"
import { createOracle } from "../app/simulation/oracle.ts"
import { projectStrategyInput } from "../app/simulation/strategies.ts"
import { fixture, states } from "./operationFixtures.ts"

const worked = fixture([["A", 4000, 4], ["B", 8000, 5], ["C", 5000, 2]], 100, 100)

test("worked example compares expected allocations at the same prefix", () => {
  const { config, truth } = worked
  const before = structuredClone(worked)
  const oracle = createOracle(config, truth)
  assert.deepEqual(oracle.optimalPrefix(100), {
    allocation: { A: 20, B: 80, C: 0 }, oracleExpectedReward: 48000,
  })
  const progress = states(config, [30, 60, 10]).reverse()
  const input = projectStrategyInput("standardTS", config, progress)
  const snapshot = structuredClone({ input, progress })
  assert.deepEqual(oracle.evaluatePrefix(100, progress), {
    oracleExpectedReward: 48000, expectedAllocationReward: 44000, pseudoRegret: 4000,
  })
  assert.deepEqual({ input, progress }, snapshot)
  assert.deepEqual(worked, before)
  assert.equal(oracle.optimalPrefix(81).oracleExpectedReward, 40400)
  assert.throws(() => oracle.optimalPrefix(101), /prefix/)
})

test("a feasible allocation can catch up after initially missing the best block", () => {
  const { config, truth } = fixture([["A", 1, 5], ["B", 1, 2]])
  const oracle = createOracle(config, truth)
  assert.deepEqual(oracle.evaluatePrefix(0, states(config)), {
    oracleExpectedReward: 0, expectedAllocationReward: 0, pseudoRegret: 0,
  })
  assert.equal(oracle.evaluatePrefix(1, states(config, [0, 1])).pseudoRegret, 3)
  assert.equal(oracle.evaluatePrefix(2, states(config, [1, 1])).pseudoRegret, 0)
  assert.throws(() => oracle.optimalPrefix(3), /prefix/)
})

test("forced signed allocation respects full tonnes, depleted capacity and configuration-order ties", () => {
  const { config, truth } = fixture([["idle", 9, 99], ["__proto__", 15, -1],
    ["A", 25, -1], ["B", 10, -5]], 10)
  const oracle = createOracle(config, truth)
  assert.deepEqual(oracle.optimalPrefix(2).allocation, { idle: 0, ["__proto__"]: 1, A: 1, B: 0 })
  assert.equal(oracle.evaluatePrefix(2, states(config, [0, 0, 2, 0])).pseudoRegret, 0)
  assert.equal(oracle.optimalPrefix(4).oracleExpectedReward, -80)
  assert.equal(oracle.evaluatePrefix(1, states(config, [0, 0, 0, 1])).pseudoRegret, 40)
})

test("independent exhaustive allocations verify every small prefix and alternative", () => {
  // Enumerate 3^3 grade assignments and all triples of counts, without sorting.
  for (const a of [-3, 0, 4]) for (const b of [-3, 0, 4]) for (const c of [-3, 0, 4]) {
    const { config, truth } = fixture([["x", 5, a], ["y", 3, b], ["z", 4, c]], 2, 6)
    const oracle = createOracle(config, truth)
    for (let t = 0; t <= 5; t++) {
      const alternatives = []
      for (let x = 0; x <= 2; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 2; z++) {
        if (x + y + z === t) alternatives.push({ counts: [x, y, z], value: 2 * (a*x + b*y + c*z) })
      }
      // Empty signed sums can otherwise produce JS -0. The model defines O(0) = 0.
      const best = t === 0 ? 0 : Math.max(...alternatives.map(option => option.value))
      const result = oracle.optimalPrefix(t)
      assert.equal(result.oracleExpectedReward, best)
      const { x, y, z } = result.allocation
      assert.ok(alternatives.some(option => option.value === best &&
        option.counts[0] === x && option.counts[1] === y && option.counts[2] === z))
      for (const { counts, value } of alternatives) {
        assert.equal(oracle.evaluatePrefix(t, states(config, counts)).pseudoRegret, best - value)
      }
    }
  }
})

test("evaluation uses only actual counts, ignoring noisy and sampled data", () => {
  const { config, truth } = worked
  const rows = states(config, [1, 0, 0])
  for (const row of rows) Object.assign(row, {
    observedMeanGrade: -1e100, sampledMeans: { A: 1e100 }, currentMeanGradeBelief: null,
  })
  assert.equal(createOracle(config, truth).evaluatePrefix(1, rows).pseudoRegret, 100)
})

test("malformed prefixes, count mismatches and inconsistent identities fail", () => {
  const { config, truth } = worked
  const oracle = createOracle(config, truth)
  for (const prefix of [-1, 1.2, Infinity, NaN]) assert.throws(() => oracle.optimalPrefix(prefix))
  const rows = states(config)
  assert.throws(() => oracle.evaluatePrefix(1, rows), /sum/)
  assert.throws(() => oracle.evaluatePrefix(0, rows.slice(1)))
  assert.throws(() => oracle.evaluatePrefix(0, [rows[0], rows[0], rows[2]]))
  assert.throws(() => oracle.evaluatePrefix(0, [{ ...rows[0], id: "X" }, ...rows.slice(1)]))
  for (const count of [41, 0.5, -1, NaN]) {
    assert.throws(() => oracle.evaluatePrefix(1, states(config, [count, 0, 0])))
  }
  for (const trueMeanByBlock of [{ A: 0 }, { A: 0, B: 1, C: 2, D: 3 },
    { A: NaN, B: 1, C: 2 }, Object.assign(Object.create({ A: 1 }), { B: 1, C: 2, D: 0 })]) {
    assert.throws(() => createOracle(config, { trueMeanByBlock }))
  }
  assert.throws(() => createOracle({ ...config, totalExtractionCapacity: 1 }, truth))
})

test("tiny opportunity costs survive cancellation against common high-grade allocations", () => {
  const { config, truth } = fixture([["A", 1, 1e16], ["B", 1, 1], ["C", 1, 0]])
  const result = createOracle(config, truth).evaluatePrefix(2, states(config, [1, 0, 1]))
  // Both totals round to 1e16 but exchanging C for B is still worth one.
  assert.equal(result.oracleExpectedReward, result.expectedAllocationReward)
  assert.equal(result.pseudoRegret, 1)
})

test("equal fractional grades have zero regret despite rounding in different groupings", () => {
  const { config, truth } = fixture([["a", 3, 0.1], ["b", 3, 0.1], ["c", 3, 0.1]])
  const result = createOracle(config, truth).evaluatePrefix(3, states(config, [1, 1, 1]))
  assert.equal(result.pseudoRegret, 0)
  assert.ok(Math.abs(result.oracleExpectedReward - 0.3) <= 2 * Number.EPSILON * 0.3)
})

test("unrepresentable objective and exchange loss fail instead of saturating", () => {
  const { config } = fixture([["a", 4, 1], ["b", 4, 0]], 2)
  assert.throws(() => createOracle(config, { trueMeanByBlock: { a: Number.MAX_VALUE, b: 0 } })
    .optimalPrefix(1), /range/)
  const signed = fixture([["a", 1, 1], ["b", 1, -1]])
  assert.throws(() => createOracle(signed.config, { trueMeanByBlock: { a: 1e308, b: -1e308 } })
    .evaluatePrefix(1, states(signed.config, [0, 1])), /range/)
})

test("regret is nonnegative even when a tied optimal grouping rounds lower", () => {
  const { config, truth } = fixture([["a", 6, 0.3], ["b", 6, 0.3]])
  const result = createOracle(config, truth).evaluatePrefix(6, states(config, [1, 5]))
  // 6 * 0.3 rounds below 1 * 0.3 + 5 * 0.3. The true opportunity cost is zero.
  assert.ok(result.oracleExpectedReward < result.expectedAllocationReward)
  assert.equal(result.pseudoRegret, 0)
})

test("one excess block covers two deficits at their respective grade differences", () => {
  const { config, truth } = fixture([["A", 4000, 5], ["B", 3000, 4], ["C", 2000, 2]], 100, 70)
  const oracle = createOracle(config, truth)
  assert.deepEqual(oracle.optimalPrefix(70).allocation, { A: 40, B: 30, C: 0 })
  // Five exchanges at a grade gap of 3 and fifteen at a gap of 2.
  assert.equal(oracle.evaluatePrefix(70, states(config, [35, 15, 20])).pseudoRegret, 4500)
})
