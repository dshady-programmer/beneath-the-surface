import { simulationIdFor } from "../app/simulation/identities.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { createCampaign, STRATEGIES } from "../app/simulation/campaign.ts"
import { createEnvironmentBuilder } from "../app/simulation/environment.ts"
import { createNormalSampler } from "../app/simulation/probability.ts"
import { createRandomSource, deriveRandomState } from "../app/simulation/random.ts"
import { createOracle } from "../app/simulation/oracle.ts"
import { createStrategySelector, projectStrategyInput } from "../app/simulation/strategies.ts"
import type { PreparedScenario } from "../app/simulation/scenario.ts"
import type { OperationTransition, SimulationEnvironment } from "../app/simulation/types.ts"
import { fixture } from "./operationFixtures.ts"

const example = fixture([["A", 250, 4, 4]], 100, 10)

function supplied(prepared: PreparedScenario, observationsByBlock: Record<string, number[]>): SimulationEnvironment {
  return { experimentId: "fixture", simulationId: simulationIdFor("fixture", 0), truth: prepared.truth, observationsByBlock }
}

function finish(campaign: ReturnType<typeof createCampaign>) {
  const records: OperationTransition[] = []
  while (!campaign.stopReason) records.push(campaign.step(records.length)!)
  return records
}

test("bounded generation fills capacity independent of budget and freezes every stream", () => {
  const scenario = fixture([["__proto__", 45, -3], ["idle", 9, 4], ["B", 20, 1]], 10, 1)
  const builder = createEnvironmentBuilder(scenario, 0, "fixture")
  assert.equal(builder.advance(1).environment, undefined)
  assert.equal(builder.advance(3).environment, undefined)
  assert.equal(builder.advance(1).environment, undefined)
  const { environment, generated } = builder.advance(10)
  assert.equal(generated, 6)
  assert.ok(environment)
  const streams = environment.observationsByBlock
  assert.deepEqual(streams.idle, [])
  assert.equal(streams["__proto__"].length, 4)
  assert.equal(streams.B.length, 2)
  for (const stream of Object.values(streams)) {
    assert.ok(Object.isFrozen(stream))
    assert.ok(stream.every(Number.isFinite))
  }
  assert.ok(Object.isFrozen(streams))
  assert.equal(builder.advance(1).consumed, 0)
  assert.equal(builder.advance(1).environment, environment)
  assert.deepEqual(environment, createEnvironmentBuilder(scenario, 0, "fixture").advance(6).environment)
  // A fresh per-block sampler must use its own cached spare, never B's stream.
  const sample = createNormalSampler(createRandomSource(deriveRandomState({
    purpose: "observation", replicationIndex: 0, id: "__proto__",
  }, 20261216)))
  assert.deepEqual(streams["__proto__"], Array.from({ length: 4 }, () => sample(-3, 4)))
})

test("block keys survive permutation and renaming while replication indices vary", () => {
  const a = fixture([["A", 5, 0], ["B", 5, 0]])
  const b = fixture([["B", 5, 0], ["A", 5, 0]])
  Object.assign(b.config.blocks[0], { name: "renamed" })
  const repeated = { ...a, settings: { ...a.settings, replications: 2 } }
  const streams = createEnvironmentBuilder(repeated, 0).advance(10).environment!.observationsByBlock
  assert.deepEqual(streams, createEnvironmentBuilder(b, 0).advance(10).environment!.observationsByBlock)
  assert.notDeepEqual(streams.A, streams.B)
  assert.notDeepEqual(streams.A, createEnvironmentBuilder(repeated, 1).advance(10).environment!.observationsByBlock.A)
  for (const index of [-1, 0.5, 2]) assert.throws(() => createEnvironmentBuilder(repeated, index))
})

test("generation failures identify replication, block and index and stop the builder", () => {
  const invalid = { ...example, truth: { trueMeanByBlock: { A: NaN } } }
  const builder = createEnvironmentBuilder(invalid, 0)
  assert.throws(() => builder.advance(1), /Replication 0, block A, observation index 0/)
  assert.throws(() => builder.advance(1), /failed/)
})

test("four campaigns share the environment but have distinct identities, beliefs, states and histories", () => {
  const environment = supplied(example, { A: [-1, 0] })
  const runners = STRATEGIES.map(id => createCampaign(example, environment, 0, id))
  assert.equal(new Set(runners.map(r => r.state.campaignId)).size, 4)
  assert.equal(new Set(runners.map(r => r.state.blocks)).size, 4)
  assert.equal(new Set(runners.map(r => r.state.blocks[0].currentMeanGradeBelief)).size, 4)
  const ids = new Set<string>()
  for (const r of runners) {
    const initial = r.initialState
    assert.equal(initial.completedOperations, 0)
    assert.equal(initial.cumulativeReward, 0)
    assert.equal(initial.blocks[0].extractionCount, 0)
    assert.equal(initial.blocks[0].currentMeanGradeBelief.kind,
      initial.strategyId === "hierarchicalTS" ? "mixture" : "normal")
    for (const { state, operation, evaluation } of finish(r)) {
      assert.equal(state.completedOperations, operation.operationNumber)
      assert.equal(operation.operationNumber, evaluation.operationNumber)
      assert.equal(operation.operationId, evaluation.operationId)
      assert.equal(operation.campaignId, evaluation.campaignId)
      assert.equal(operation.campaignId, initial.campaignId)
      assert.equal(operation.observedMeanGrade, operation.operationNumber === 1 ? -1 : 0)
      assert.equal(operation.decision.strategyId, state.strategyId)
      assert.equal("sampledMeans" in operation.decision, state.strategyId.endsWith("TS"))
      assert.equal(state.blocks[0].extractionCount, state.completedOperations)
      ids.add(operation.operationId)
    }
    assert.equal(initial.blocks[0].extractionCount, 0)
    assert.equal(r.stopReason, "reserves")
  }
  assert.equal(ids.size, 8)
  assert.throws(() => createCampaign(example, { ...environment, simulationId: "other" }, 0, "random"))
})

test("adopt count and posterior exactly once before the next pre-increment lookup", () => {
  const campaign = createCampaign(example, supplied(example, { A: [-1, 0] }), 0, "greedy")
  const first = campaign.step(0)!
  const snapshot = structuredClone(first)
  assert.equal(first.operation.reward, -100)
  assert.deepEqual(first.operation.beliefAfter, { kind: "normal", distribution: { mean: 3, variance: 0.8 } })
  assert.equal(250 - 100 * first.state.blocks[0].extractionCount, 150)
  assert.throws(() => campaign.step(0), /Stale/)
  const second = campaign.step(1)!
  assert.equal(second.operation.observedMeanGrade, 0)
  assert.equal(second.state.cumulativeReward, -100)
  assert.equal(second.operation.beliefBefore, first.operation.beliefAfter)
  assert.notEqual(first.operation.operationId, second.operation.operationId)
  assert.equal(250 - 100 * second.state.blocks[0].extractionCount, 50)
  // Batch reference with sum -1: precision 1+2/4, weighted centre 4-1/4.
  const posterior = second.operation.beliefAfter
  assert.ok(posterior.kind === "normal")
  // Ratio and precision arithmetic can differ by one binary64 step at 2/3.
  const expectedVariance = 1 / (1 + 2 / 4)
  assert.ok(Math.abs(posterior.distribution.variance - expectedVariance) <= 2e-13 * expectedVariance)
  assert.equal(posterior.distribution.mean, (4 - 1 / 4) / (1 + 2 / 4))
  assert.equal(campaign.state, second.state)
  assert.deepEqual(first, snapshot)
  assert.throws(() => Object.assign(first.state.blocks[0], { extractionCount: 8 }), TypeError)
  assert.equal(campaign.step(2), null)
})

test("hierarchical interleaving uses block-local evidence and prior precision", () => {
  const p = fixture([["A", 2, 1, 4], ["B", 1, 1, 2]])
  const planned = ["A", "B", "A"]
  const r = createCampaign(p, supplied(p, { A: [-1, 0], B: [3] }), 0, "hierarchicalTS", undefined,
    () => input => {
      assert.ok(input.strategyId === "hierarchicalTS")
      const chosenBlockId = planned.shift()!
      const sampledMeans = Object.fromEntries(input.feasibleBlocks.map(b => [b.id, Number(b.id === chosenBlockId)]))
      return { strategyId: "hierarchicalTS", chosenBlockId, sampledMeans }
    })
  const [first, middle, last] = finish(r)
  assert.equal(middle.state.blocks[0], first.state.blocks[0])
  assert.equal(last.operation.beliefBefore, first.operation.beliefAfter)
  assert.equal(last.operation.observedMeanGrade, 0)
  const posterior = last.operation.beliefAfter
  assert.ok(posterior.kind === "mixture")
  // Independent batch evidence uses xbar = -0.5 and variance 4/2.
  const masses = [1, 9].map((v, i) => (i ? 0.25 : 0.75) * Math.exp(-(4.5 ** 2) / (2 * (v + 2))) / Math.sqrt(v + 2))
  for (const [i, component] of posterior.components.entries()) {
    const v = i ? 9 : 1
    const expected = (4 / v - 1 / 4) / (1 / v + 2 / 4)
    assert.ok(Math.abs(component.distribution.mean - expected) <= 2e-13 * Math.abs(expected))
    assert.ok(Math.abs(Math.exp(component.logWeight) - masses[i] / (masses[0] + masses[1])) < 2e-13)
  }
})

test("integration passes only projected fields and stops before requesting further decisions", () => {
  const p = fixture([["A", 2, 1], ["idle", 0, 5], ["B", 2, 3]], 1, 1)
  for (const strategy of STRATEGIES) {
    let calls = 0
    const runner = createCampaign(p, supplied(p, { A: [0, 1], idle: [], B: [2, 3] }), 0, strategy, undefined,
      (id, random) => {
        const select = createStrategySelector(id, random)
        return input => {
          calls++
          if (input.strategyId === "random") assert.deepEqual(input, { strategyId: id, feasibleBlockIds: ["A", "B"] })
          else {
            assert.deepEqual(Object.keys(input), ["strategyId", "feasibleBlocks"])
            assert.deepEqual(input.feasibleBlocks.map(b => b.id), ["A", "B"])
            for (const block of input.feasibleBlocks) {
              assert.deepEqual(Object.keys(block), ["id", "currentMeanGradeBelief"])
              const belief = block.currentMeanGradeBelief
              if (belief.kind === "mixture") {
                for (const c of belief.components) {
                  assert.deepEqual(Object.keys(c), ["hypothesisId", "logWeight", "distribution"])
                  assert.deepEqual(Object.keys(c.distribution), ["mean", "variance"])
                }
              } else assert.deepEqual(Object.keys(belief.distribution), ["mean", "variance"])
            }
          }
          return select(input)
        }
      })
    runner.step(0)
    assert.equal(runner.stopReason, "budget")
    assert.equal(runner.step(1), null)
    assert.equal(calls, 1)
    assert.equal(runner.state.blocks[1].extractionCount, 0)
  }
})

test("same public observations and seed yield the same decisions when only hidden truth changes", () => {
  const play = (grade: number) => {
    const p = fixture([["A", 2, grade], ["B", 2, 5]])
    return STRATEGIES.map(id => finish(createCampaign(p, supplied(p, { A: [-1, 0], B: [2, 1] }), 0, id))
      .map(record => record.operation))
  }
  assert.deepEqual(play(-10), play(10))
})

test("post-decision failure is terminal and deterministic recreation starts with fresh randomness", () => {
  const p = fixture([["A", 1, 2], ["B", 1, 3]])
  const env = supplied(p, { A: [1], B: [2] })
  let calls = 0
  const failed = createCampaign(p, env, 0, "standardTS", undefined, (id, random) => {
    const choose = createStrategySelector(id, random)
    return input => {
      const decision = choose(input)
      calls++
      return { ...decision, chosenBlockId: "missing" }
    }
  })
  assert.throws(() => failed.step(0), /Replication 0.*standardTS.*operation 1.*missing/)
  assert.equal(failed.failed, true)
  assert.equal(failed.state, failed.initialState)
  assert.throws(() => failed.step(0), /failed/)
  assert.equal(calls, 1)
  const retry = () => finish(createCampaign(p, env, 0, "standardTS"))
  assert.deepEqual(retry(), retry())
})

test("failure after extraction keeps the previous published operation and its accumulator", () => {
  const oracle = createOracle(example.config, example.truth)
  const r = createCampaign(example, supplied(example, { A: [-1, 0] }), 0, "standardTS", {
    evaluatePrefix(t, counts) {
      if (t === 2) throw new RangeError("injected evaluation failure")
      return oracle.evaluatePrefix(t, counts)
    },
  })
  const first = r.step(0)!
  assert.throws(() => r.step(1), /operation 2, block A.*injected evaluation/)
  assert.equal(r.state, first.state)
  assert.equal(r.state.blocks[0].extractionCount, 1)
  assert.equal(r.state.cumulativeReward, -100)
  assert.throws(() => r.step(1), /failed/)
})

test("a selector cannot reenter the runner or supply an incomplete sample map", () => {
  let attempt = () => {}
  const r = createCampaign(example, supplied(example, { A: [1, 2] }), 0, "standardTS", undefined,
    () => () => {
      assert.throws(attempt, /already in progress/)
      return { strategyId: "standardTS", chosenBlockId: "A", sampledMeans: {} }
    })
  attempt = () => { r.step(0) }
  assert.throws(attempt, /sample map/)
  assert.equal(r.state, r.initialState)
})

test("compensated reward survives signed cancellation and simultaneous termination", () => {
  const p = fixture([["A", 3, 0]], 1, 3)
  const r = createCampaign(p, supplied(p, { A: [1e16, 1, -1e16] }), 0, "random")
  finish(r)
  assert.equal(r.state.cumulativeReward, 1)
  assert.equal(r.stopReason, "both")
})

test("Thompson decisions retain the same seeded sampler and spare across operations", () => {
  // One feasible ID forces an odd number of Normal draws per decision.
  for (const id of ["standardTS", "hierarchicalTS"] as const) {
    const campaign = createCampaign(example, supplied(example, { A: [-1, 0] }), 0, id)
    const reference = createStrategySelector(id, createRandomSource(deriveRandomState({
      purpose: "strategy", replicationIndex: 0, id,
    }, example.settings.seed)))
    for (let i = 0; i < 2; i++) {
      const expected = reference(projectStrategyInput(id, example.config, campaign.state.blocks))
      assert.deepEqual(campaign.step(i)!.operation.decision, expected)
    }
  }
})
