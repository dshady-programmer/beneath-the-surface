import test from "node:test"
import assert from "node:assert/strict"
import { createStrategySelector, projectStrategyInput } from "../app/simulation/strategies.ts"
import { createRandomSource, deriveRandomState } from "../app/simulation/random.ts"
import { fixture, sequence, states } from "./operationFixtures.ts"
import type { BlockState, StrategyId } from "../app/simulation/types.ts"

const { config } = fixture([["__proto__", 25, -9, -3], ["Z", 10, 100, 100], ["A", 15, -4, -1]], 10)
const counts = [1, 1, 0]

test("Random projects only feasible IDs in config order without reading beliefs", () => {
  const snapshot = states(config, counts).reverse()
  for (const state of snapshot) {
    Object.defineProperty(state, "currentMeanGradeBelief", { get: () => assert.fail("belief read") })
  }
  const input = projectStrategyInput("random", config, snapshot)
  assert.deepEqual(input, { strategyId: "random", feasibleBlockIds: ["__proto__", "A"] })
  assert.deepEqual(Reflect.ownKeys(input).sort(), ["feasibleBlockIds", "strategyId"])
})

test("Normal and mixture projections discard hidden fields and aliases at every depth", () => {
  for (const strategy of ["greedy", "standardTS", "hierarchicalTS"] as const) {
    const snapshot = states(config, counts, strategy === "hierarchicalTS")
    const clean = structuredClone(snapshot)
    const hidden = { truth: -7, observationsByBlock: [999], pseudoRegret: 55, name: "private" }
    for (const state of snapshot) {
      const belief = state.currentMeanGradeBelief
      Object.assign(state, hidden)
      Object.assign(belief, hidden)
      if (belief.kind === "normal") Object.assign(belief.distribution, hidden)
      else {
        for (const c of belief.components) {
          Object.assign(c, hidden)
          Object.assign(c.distribution, hidden)
        }
      }
    }
    const before = structuredClone(snapshot)
    const input = projectStrategyInput(strategy, config, snapshot)
    assert.deepEqual(input, { strategyId: strategy, feasibleBlocks: [clean[0], clean[2]].map(
      ({ id, currentMeanGradeBelief }) => ({ id, currentMeanGradeBelief })) })
    const copy = input.feasibleBlocks[0].currentMeanGradeBelief
    if (copy.kind === "normal") Object.assign(copy.distribution, { mean: 700 })
    else {
      Object.assign(copy.components[0].distribution, { mean: 700 })
      Object.assign(copy.components[0], { logWeight: 0 })
    }
    assert.deepEqual(snapshot, before)
  }
})

test("projection rejects missing, duplicate, unknown IDs and invalid extraction progress", () => {
  const s = states(config)
  for (const bad of [s.slice(1), [s[0], s[0], s[2]], [{ ...s[0], id: "unknown" }, ...s.slice(1)]]) {
    assert.throws(() => projectStrategyInput("random", config, bad), RangeError)
  }
  for (const extractionCount of [-1, 0.5, 3, NaN]) {
    assert.throws(() => projectStrategyInput("random", config, [{ ...s[0], extractionCount }, ...s.slice(1)]))
  }
  assert.throws(() => projectStrategyInput("greedy", { ...config, blocks: [config.blocks[0],
    config.blocks[0], config.blocks[2]] }, s))
})

test("incompatible belief kinds and changed hypothesis identities are rejected", () => {
  assert.throws(() => projectStrategyInput("greedy", config, states(config, [], true)), /Normal/)
  assert.throws(() => projectStrategyInput("hierarchicalTS", config, states(config)), /mixture/)
  const s = states(config, [], true)
  const belief = s[0].currentMeanGradeBelief
  assert.ok(belief.kind === "mixture")
  Object.assign(belief.components[0], { hypothesisId: "wrong" })
  assert.throws(() => projectStrategyInput("hierarchicalTS", config, s), /hypothesis/)
})

test("all rules stop on empty projection and never draw for depleted blocks", () => {
  for (const strategy of ["random", "greedy", "standardTS", "hierarchicalTS"] as const) {
    const input = projectStrategyInput(strategy, config, states(config, [2, 1, 1], strategy === "hierarchicalTS"))
    assert.throws(() => createStrategySelector(strategy, sequence().random)(input), /No feasible/)
  }
})

test("Random half-open intervals include zero and the highest representable uniform", () => {
  const input = projectStrategyInput("random", config, states(config, counts))
  for (const u of [0, 0.5 - Number.EPSILON, 0.5, 1 - 2 ** -53]) {
    assert.deepEqual(createStrategySelector("random", () => u)(input),
      { strategyId: "random", chosenBlockId: u < 0.5 ? "__proto__" : "A" })
  }
  for (const u of [NaN, -1, 1, Infinity]) assert.throws(() => createStrategySelector("random", () => u)(input))
})

test("Greedy chooses the greatest negative grade and distinguishes adjacent unequal means", () => {
  const choose = createStrategySelector("greedy", sequence().random)
  assert.deepEqual(choose(projectStrategyInput("greedy", config, states(config, counts))),
    { strategyId: "greedy", chosenBlockId: "A" })
  const near = fixture([["a", 1, 0, 1], ["b", 1, 0, 1 + Number.EPSILON]]).config
  assert.equal(choose(projectStrategyInput("greedy", near, states(near))).chosenBlockId, "b")
})

test("all exact maximizers share ties and nonmaximizers get no interval", () => {
  // With U1=0.5, U2=0.125, the pair differs only below one ulp at grade -100.
  const tied = fixture([["a", 2, 1, -100], ["b", 2, 1, -200],
    ["c", 2, 1, -100], ["d", 2, 1, -100]]).config
  for (const strategy of ["greedy", "standardTS", "hierarchicalTS"] as const) {
    const input = projectStrategyInput(strategy, tied, states(tied, [], strategy === "hierarchicalTS"))
    for (const [i, u] of [0, 1 / 3, 2 / 3].entries()) {
      const pair = strategy === "hierarchicalTS" ? [0, 0.5, 0.125, 0] :
        strategy === "standardTS" ? [0.5, 0.125] : []
      const stream = sequence(...pair, ...pair, u)
      const result = createStrategySelector(strategy, stream.random)(input)
      assert.equal(result.chosenBlockId, ["a", "c", "d"][i])
      assert.equal(stream.consumed(), 2 * pair.length + 1)
    }
  }
})

test("TS maps contain only feasible underlying draws, including __proto__", () => {
  for (const strategy of ["standardTS", "hierarchicalTS"] as const) {
    const input = projectStrategyInput(strategy, config, states(config, counts, strategy === "hierarchicalTS"))
    const stream = strategy === "standardTS" ? sequence(0.5, 0) : sequence(0.9, 0.5, 0, 0)
    const result = createStrategySelector(strategy, stream.random)(input)
    // The first hierarchical categorical draw selects variance 9 instead of 1.
    const scale = strategy === "standardTS" ? 1 : 3
    const first = -3 + scale * Math.sqrt(2 * Math.LN2)
    assert.ok(result.sampledMeans)
    assert.deepEqual(Object.keys(result.sampledMeans), ["__proto__", "A"])
    assert.equal(result.sampledMeans["__proto__"], first)
    assert.equal(result.sampledMeans.A, -1)
    assert.equal(result.chosenBlockId, first > -1 ? "__proto__" : "A")
    assert.equal(stream.consumed(), strategy === "standardTS" ? 2 : 4)
  }
})

test("singleton selections consume only required TS draws and cache spares per closure", () => {
  for (const strategy of ["random", "greedy", "standardTS", "hierarchicalTS"] as const) {
    const input = projectStrategyInput(strategy, config, states(config, [2, 1, 0], strategy === "hierarchicalTS"))
    const values = strategy === "standardTS" ? [0.5, 0] :
      strategy === "hierarchicalTS" ? [0, 0.5, 0, 0] : []
    const stream = sequence(...values)
    const choose = createStrategySelector(strategy, stream.random)
    assert.equal(choose(input).chosenBlockId, "A")
    const independent = createStrategySelector(strategy, sequence(...values).random)
    assert.equal(independent(input).chosenBlockId, "A")
    const next = choose(input)
    if (next.sampledMeans) assert.equal(next.sampledMeans.A, -1)
    assert.equal(stream.consumed(), values.length)
  }
})

test("replay survives unrelated decisions, state reordering and changes in truth or labels", () => {
  const changed = fixture([["__proto__", 25, 100, -3], ["Z", 10, -4, 100], ["A", 15, 10, -1]], 10).config
  Object.assign(changed.blocks[0], { name: "changed" })
  function selector(id: StrategyId) {
    return createStrategySelector(id, createRandomSource(deriveRandomState({
      purpose: "strategy", id, replicationIndex: 0,
    }, 20261216)))
  }
  for (const strategy of ["random", "greedy", "standardTS", "hierarchicalTS"] as const) {
    const a = selector(strategy)
    const b = selector(strategy)
    const original = projectStrategyInput(strategy, config, states(config, counts, strategy === "hierarchicalTS"))
    const copy = projectStrategyInput(strategy, changed, states(changed, counts, strategy === "hierarchicalTS").reverse())
    const before = structuredClone(original)
    for (let i = 0; i < 8; i++) {
      const decision = a(original)
      selector("random")({ strategyId: "random", feasibleBlockIds: ["a", "b"] })
      assert.deepEqual(decision, b(copy))
    }
    assert.deepEqual(original, before)
  }
})

test("invalid statistics, duplicate candidates and stream mismatches fail explicitly", () => {
  const choose = createStrategySelector("greedy", sequence().random)
  const input = projectStrategyInput("greedy", config, states(config))
  assert.ok(input.strategyId === "greedy")
  Object.assign(input.feasibleBlocks[0].currentMeanGradeBelief.distribution, { mean: NaN })
  assert.throws(() => choose(input), /finite/)
  const random = { strategyId: "random" as const, feasibleBlockIds: ["a", "a"] }
  assert.throws(() => choose(random), /Mismatched/)
  assert.throws(() => createStrategySelector("random", sequence().random)(random), /unique/)
})

test("depleted beliefs are never accessed, even during projection", () => {
  for (const strategy of ["greedy", "standardTS", "hierarchicalTS"] as const) {
    const snapshot = states(config, counts, strategy === "hierarchicalTS")
    Object.defineProperty(snapshot[1], "currentMeanGradeBelief", { get: () => assert.fail("depleted") })
    projectStrategyInput(strategy, config, snapshot)
  }
})

test("a fixed development stream splits three-way ties within six binomial SE", () => {
  const tied = fixture([["a", 1, 1], ["b", 1, -2], ["c", 1, 0]]).config
  const input = projectStrategyInput("greedy", tied, states(tied))
  const choose = createStrategySelector("greedy", createRandomSource(deriveRandomState({
    purpose: "strategy", id: "greedy", replicationIndex: 0,
  }, 20261216)))
  const tally = new Map<string, number>()
  const n = 30000
  for (let i = 0; i < n; i++) {
    const { chosenBlockId } = choose(input)
    tally.set(chosenBlockId, (tally.get(chosenBlockId) ?? 0) + 1)
  }
  for (const id of ["a", "b", "c"]) {
    assert.ok(Math.abs((tally.get(id) ?? 0) / n - 1 / 3) <= 6 * Math.sqrt(2 / (9 * n)))
  }
})
