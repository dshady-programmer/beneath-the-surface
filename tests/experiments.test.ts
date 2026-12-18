import { createNormalSampler as normalFactory } from "../app/simulation/probability.ts"
import { contextual, NumericalFailure } from "../app/simulation/diagnostics.ts"
import { updateNormal, updateMixture, initializeMixtureBelief } from "../app/simulation/posterior.ts"
import { createStrategySelector } from "../app/simulation/strategies.ts"
import type { ExecutionFactories } from "../app/simulation/experiments.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { createCampaign, STRATEGIES } from "../app/simulation/campaign.ts"
import { createEnvironmentBuilder } from "../app/simulation/environment.ts"
import { compareStrategies, createExperiment, summarize } from "../app/simulation/experiments.ts"
import type { StrategyId } from "../app/simulation/types.ts"
import { fixture } from "./operationFixtures.ts"

// Ignore only execution namespaces. Keep all numbers, local indices, block and
// hypothesis IDs and intentional -Infinity values exact, without JSON conversion.
function numerical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(numerical)
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["experimentId", "simulationId", "campaignId", "operationId"].includes(key))
    .map(([key, item]) => [key, numerical(item)]))
}

function sameContent(a: unknown, b: unknown) {
  assert.deepEqual(numerical(a), numerical(b))
}

const scenario = fixture([["A", 35, -2, 3], ["B", 40, 1], ["idle", 5, 0]], 10, 5)
function start(replications = 1, order: readonly StrategyId[] = STRATEGIES, source = scenario) {
  const created = createExperiment(source, { ...source.settings, replications }, order)
  assert.ok(created.valid)
  return created.runner
}

// Short independent sums and square roots may round differently from compensated paths.
function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 2e-14 * Math.max(1, Math.abs(expected)),
    actual + " differs from " + expected)
}

test("invalid settings, full generation workload and duplicate strategies fail before execution", () => {
  const huge = fixture([["A", 100000, 0]], 1, 1)
  for (const settings of [{ seed: -1, replications: 1 }, { seed: 0, replications: 101 }]) {
    const created = createExperiment(huge, settings)
    assert.equal(created.valid, false)
    assert.ok(!("runner" in created))
  }
  assert.throws(() => start(1, ["random", "random", "standardTS", "greedy"]), /exactly once/)
})

test("caller mutations cannot affect prepared metadata, stream ownership or reset", () => {
  const source = structuredClone(scenario)
  const order = [...STRATEGIES]
  const runner = start(1, order, source)
  order.fill("random")
  Object.assign(source.config.blocks[0].hypotheses[0], { variance: 75 })
  Object.assign(source.truth.trueMeanByBlock, { A: 99 })
  const result = runner.run()
  sameContent(result, start().run())
  assert.equal(result.metadata.streamKeyVersion, 1)
  assert.equal(result.metadata.uniformVersion, 2)
  assert.equal(result.metadata.replicationIndexBase, 0)
  assert.ok(Object.isFrozen(result.metadata.snapshot.config.blocks[0].hypotheses[0]))
  assert.ok(Object.isFrozen(result.details!.random.transitions))
  const replay = runner.reset().run()
  sameContent(replay, result)
  assert.notEqual(replay.details!.random.initialState, result.details!.random.initialState)
})

test("different schedules consume the same per-block sequence through exhaustion", () => {
  const full = fixture([["A", 35, -2, 3], ["B", 40, 1], ["idle", 5, 0]], 10, 10)
  const result = start(1, STRATEGIES, full).run()
  const streams = createEnvironmentBuilder(full, 0).advance(7).environment!.observationsByBlock
  const schedules = new Set<string>()
  for (const id of STRATEGIES) {
    const { transitions, finalState } = result.details![id]
    assert.equal(transitions.length, 7)
    assert.equal(transitions.at(-1)!.state, finalState)
    schedules.add(transitions.map(t => t.operation.decision.chosenBlockId).join())
    for (const block of finalState.blocks) {
      const grades = transitions.filter(t => t.operation.decision.chosenBlockId === block.id)
        .map(t => t.operation.observedMeanGrade)
      assert.deepEqual(grades, streams[block.id])
      assert.equal(grades.length, block.extractionCount)
    }
    assert.equal(result.replications[0].outcomes[id].stopReason, "reserves")
  }
  assert.ok(schedules.size > 1)
})

test("order and pause boundaries leave detailed histories and compact results exactly unchanged", () => {
  for (const count of [1, 4]) {
    const expected = start(count).run()
    for (const sizes of [[1], [6, 2, 9, 17]]) {
      const runner = start(count, [...STRATEGIES].reverse())
      let i = 0
      while (!runner.result) {
        const before = runner.progress.work
        const limit = sizes[i++ % sizes.length]
        runner.advance(limit, before)
        assert.equal(runner.progress.work, Math.min(before + limit, 27 * count))
      }
      sameContent(runner.run(), expected)
      assert.equal(runner.progress.completedReplications, count)
      assert.throws(() => runner.advance(1, runner.progress.work), /complete/)
    }
  }
})

test("progress separates generation from operations and stale callbacks consume nothing", () => {
  const runner = start(2)
  assert.throws(() => runner.advance(0, 0), /positive/)
  assert.equal(runner.advance(6, 0), undefined)
  assert.throws(() => runner.advance(1, 0), /Stale/)
  runner.advance(1, 6)
  assert.deepEqual(runner.progress, { generated: 7, operations: 0, work: 7,
    totalObservations: 14, totalOperations: 40, planned: 54, abandoned: 0,
    requested: 2, attempted: 1, successful: 0, failed: 0, notAttempted: 1, incomplete: 1, completedReplications: 0, status: "running" })
  runner.advance(21, 7)
  assert.equal(runner.progress.completedReplications, 1)
  assert.equal(runner.progress.generated, 8)
  sameContent(runner.run(), start(2).run())
})

test("cancel during generation or after a complete row suppresses partial summaries", () => {
  for (const work of [2, 36]) {
    const runner = start(2)
    runner.advance(work, 0)
    runner.cancel()
    assert.equal(runner.progress.status, "cancelled")
    assert.equal(runner.result, undefined)
    assert.throws(() => runner.run(), /cancelled/)
    sameContent(runner.reset().run(), start(2).run())
  }
})

test("the former fourth-step precision overflow now fails before execution", () => {
  const source = fixture([["A", 4, 0]])
  Object.assign(source.config.blocks[0], { observationVariance: 4 / Number.MAX_VALUE })
  const created = createExperiment(source, source.settings)
  assert.ok(!created.valid)
  assert.ok(created.errors.some(e => e.field.endsWith("observationVariance")))
  assert.ok(!("runner" in created))
})

test("compact rows align with independently stepped campaigns, including every prefix and allocation", () => {
  const single = start().run()
  // Lose the final operation of campaign four after three campaigns finished.
  const runner = injected(5, {
    oracle(index, base) {
      let calls = 0
      return { evaluatePrefix(t, counts) {
        if (index === 2 && ++calls === 20) throw new NumericalFailure("reward", "Simulated evaluation overflow")
        return base.evaluatePrefix(t, counts)
      } }
    },
  })
  const result = runner.run()
  assert.equal(result.status, "completeWithFailures")
  assert.equal(result.failureRate, 0.2)
  assert.match(result.disclosure, /selection bias/)
  assert.equal(runner.progress.operations, 99)
  assert.equal(runner.progress.abandoned, 1)
  assert.equal(runner.progress.work, runner.progress.planned)
  assert.deepEqual(result.replications.map(r => r.replicationIndex), [0, 1, 3, 4])
  const [failure] = result.failures
  assert.equal(failure.stage, "evaluation")
  assert.equal(failure.strategyId, "hierarchicalTS")
  assert.equal(failure.operationNumber, 5)
  assert.equal(failure.lastSuccessfulOperation, 4)
  assert.equal(failure.replicationIndex, 2)
  assert.equal(failure.experimentId, runner.experimentId)
  assert.ok(failure.blockName && failure.campaignId && failure.cause)
  const paired = compareStrategies(result, "greedy", "random")
  for (const field of ["realizedReward", "expectedAllocationReward", "pseudoRegret"] as const) {
    const differences = result.replications.map(({ outcomes }) =>
      (outcomes.greedy[field] - outcomes.random[field]) * (field === "pseudoRegret" ? -1 : 1))
    const expected = differences.reduce((a, b) => a + b) / 4
    const spread = Math.sqrt(differences.reduce((sum, d) => sum + (d - expected) ** 2, 0) / 3)
    const summary = field === "realizedReward" ? paired.realizedRewardDifference :
      field === "pseudoRegret" ? paired.regretReduction : paired.expectedRewardDifference
    assert.equal(summary.count, 4)
    close(summary.mean, expected)
    close(summary.sampleSD!, spread)
    close(summary.estimatedSE!, spread / 2)
  }
  assert.ok(single.summaries && result.summaries)
  assert.equal(result.details, null)
  assert.equal(result.replications.length, 4)
  sameContent(result.replications[0], single.replications[0])
  assert.equal(new Set(result.replications.map(row => row.simulationId)).size, 4)
  const source = result.metadata.snapshot
  for (const id of STRATEGIES) {
    const summary: NonNullable<typeof result.summaries>[StrategyId] = result.summaries[id]
    assert.equal(summary.meanOperations, 5)
    assert.equal(summary.meanPrefixes.length, 6)
    const histories = result.replications.map(({ replicationIndex, outcomes }) => {
      const environment = createEnvironmentBuilder(source, replicationIndex).advance(7).environment!
      const campaign = createCampaign(source, environment, replicationIndex, id)
      const steps = Array.from({ length: 5 }, (_, t) => campaign.step(t)!)
      const outcome = outcomes[id]
      assert.ok(!("transitions" in outcome))
      assert.equal(outcome.stopReason, "budget")
      assert.equal(outcome.realizedReward, steps[4].state.cumulativeReward)
      assert.equal(outcome.expectedAllocationReward, steps[4].evaluation.expectedAllocationReward)
      assert.equal(outcome.pseudoRegret, steps[4].evaluation.pseudoRegret)
      for (const b of campaign.state.blocks) assert.equal(outcome.extractionCounts[b.id], b.extractionCount)
      return steps
    })
    for (const point of summary.meanPrefixes) {
      assert.equal(point.count, 4)
      const steps = histories.map(h => h[point.operationNumber - 1])
      close(point.realizedReward, steps.reduce((s, t) => s + (t?.state.cumulativeReward ?? 0), 0) / 4)
      for (const key of ["expectedAllocationReward", "pseudoRegret"] as const) {
        close(point[key], steps.reduce((s, t) => s + (t?.evaluation[key] ?? 0), 0) / 4)
      }
    }
    for (const key of ["realizedReward", "expectedAllocationReward", "pseudoRegret"] as const) {
      const values = result.replications.map(row => row.outcomes[id][key])
      const mean = values.reduce((s, v) => s + v, 0) / 4
      const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / 3)
      close(summary[key].mean, mean)
      close(summary[key].sampleSD!, sd)
      close(summary[key].estimatedSE!, sd / 2)
      assert.deepEqual(single.summaries[id][key], { count: 1, mean: values[0], sampleSD: null, estimatedSE: null })
    }
    for (const allocation of summary.allocations) {
      const sum = result.replications.reduce((s, r) => s + r.outcomes[id].extractionCounts[allocation.blockId], 0)
      assert.equal(allocation.meanOperations, sum / 4)
      assert.equal(allocation.meanTonnes, 10 * sum / 4)
    }
  }
})

test("paired improvement uses aligned differences and reverses the regret sign", () => {
  const result = start(3).run()
  const replications = result.replications.map((row, i) => {
    const a = [100, 120, 140][i]
    const b = [110, 125, 155][i]
    return { ...row, outcomes: { ...row.outcomes,
      random: { ...row.outcomes.random, realizedReward: a, expectedAllocationReward: a, pseudoRegret: 200 - a },
      greedy: { ...row.outcomes.greedy, realizedReward: b, expectedAllocationReward: b, pseudoRegret: 200 - b },
    } }
  })
  const paired = { ...result, replications }
  const comparison = compareStrategies(paired, "greedy", "random")
  for (const summary of [comparison.realizedRewardDifference, comparison.expectedRewardDifference,
    comparison.regretReduction]) {
    close(summary.mean, 10)
    close(summary.sampleSD!, 5)
    close(summary.estimatedSE!, 5 / Math.sqrt(3))
  }
  assert.equal(compareStrategies(paired, "random", "greedy").regretReduction.mean, -10)
  assert.equal(compareStrategies(paired, "random", "random").realizedRewardDifference.sampleSD, 0)
  replications[1].outcomes.random.realizedReward = -Number.MAX_VALUE
  replications[1].outcomes.greedy.realizedReward = Number.MAX_VALUE
  assert.throws(() => compareStrategies(paired, "greedy", "random"), /Replication 1.*realizedReward/)
})

test("signed, constant and near-equal large outcomes preserve their sample spread", () => {
  assert.deepEqual(summarize([-3, -3]), { count: 2, mean: -3, sampleSD: 0, estimatedSE: 0 })
  assert.equal(summarize([-4, -2, 0]).mean, -2)
  const near = summarize([1e16, 1e16 + 2])
  close(near.sampleSD!, Math.SQRT2)
  close(near.estimatedSE!, 1)
  const max = Number.MAX_VALUE
  assert.equal(summarize([max, -max, 0]).sampleSD, max)
  close(summarize([max, max, 0]).mean, max * (2 / 3))
  // Dividing nine terms separately by nine rounded their sum past MAX_VALUE.
  close(summarize([...Array<number>(8).fill(max), max - 2 ** 971]).mean, max)
  assert.throws(() => summarize([max, -max]), /SD/)
  assert.throws(() => summarize([NaN]), /Outcome/)
  assert.throws(() => summarize([]), /replication/)
})

function injected(replications: number, factories: ExecutionFactories, source = scenario) {
  const created = createExperiment(source, { ...source.settings, replications }, STRATEGIES, factories)
  assert.ok(created.valid)
  return created.runner
}

test("fresh UUID namespaces preserve stable unusual IDs and exact local references through pauses", () => {
  const source = fixture([["__proto__", 1, 1], ['A,"[]', 1, 2]])
  const runner = start(1, STRATEGIES, source)
  const original = runner.experimentId
  runner.advance(1, 0)
  assert.equal(runner.experimentId, original)
  const first = runner.run()
  const second = runner.reset().run()
  sameContent(first, second)
  assert.notEqual(first.metadata.experimentId, second.metadata.experimentId)
  assert.notEqual(first.replications[0].simulationId, second.replications[0].simulationId)
  const ids = new Set<string>()
  for (const result of [first, second]) {
    const simulation = result.replications[0].simulationId
    assert.deepEqual(JSON.parse(simulation), ["simulation", result.metadata.experimentId, 0])
    for (const id of STRATEGIES) {
      const { transitions, initialState } = result.details![id]
      assert.deepEqual(JSON.parse(initialState.campaignId), ["campaign", simulation, id])
      transitions.forEach(({ operation, evaluation }, i) => {
        assert.deepEqual(JSON.parse(operation.operationId), ["operation", initialState.campaignId, i + 1])
        assert.equal(operation.operationId, evaluation.operationId)
        ids.add(operation.operationId)
      })
    }
  }
  assert.equal(ids.size, 16)
})

test("early, middle and last generation failures preserve original indices and event counts", () => {
  const runner = injected(4, {
    sampler: index => index === 1 ? normalFactory : () => {
      let count = 0
      return () => {
        if (++count === 2) throw new NumericalFailure("draw", "Injected draw failure")
        return 1
      }
    },
  })
  const result = runner.run()
  assert.deepEqual(result.counts, { requested: 4, attempted: 4, failed: 3, successful: 1,
    incomplete: 0, notAttempted: 0 })
  assert.equal(result.summaries!.random.pseudoRegret.sampleSD, null)
  assert.equal(result.summaries!.greedy.realizedReward.estimatedSE, null)
  assert.equal(runner.progress.generated, 10)
  assert.equal(runner.progress.operations, 20)
  assert.equal(runner.progress.abandoned, 78)
  assert.equal(runner.progress.work, 108)
  assert.deepEqual(result.failures.map(f => f.replicationIndex), [0, 2, 3])
  for (const failure of result.failures) {
    assert.equal(failure.stage, "generation")
    assert.equal(failure.observationIndex, 1)
    assert.equal(failure.blockId, "A")
    assert.equal(failure.campaignId, undefined)
  }
  sameContent(result.replications[0], start(4).run().replications[1])
  const replay = runner.reset()
  while (!replay.result) replay.advance(1, replay.progress.work)
  assert.notEqual(replay.experimentId, runner.experimentId)
  sameContent(result, replay.result)
})

test("no successful outcomes means no summary or comparison, including a single failure", () => {
  for (const count of [1, 3]) {
    const runner = injected(count, { selector: () => (id, random) => {
      const select = createStrategySelector(id, random)
      return input => {
        select(input)
        throw new NumericalFailure("draw", "Injected after selection")
      }
    } })
    runner.advance(8, 0)
    assert.equal(runner.progress.attempted, 1)
    const result = runner.run()
    assert.equal(result.status, "noSuccess")
    assert.equal(result.summaries, null)
    assert.equal(result.details, null)
    assert.equal(result.replications.length, 0)
    assert.equal(result.failureRate, 1)
    assert.equal(result.failures.length, count)
    assert.equal(result.failures[0].stage, "decision")
    assert.equal(runner.progress.operations, 0)
    assert.throws(() => compareStrategies(result, "random", "greedy"), /No successful/)
  }
})

test("ordinary range errors are fatal, preserve context and never advance a later index", () => {
  const runner = injected(3, { selector: () => () => () => { throw new RangeError("broken invariant") } })
  assert.throws(() => runner.run(), /broken invariant/)
  assert.equal(runner.fatal!.code, "unexpected")
  assert.equal(runner.fatal!.stage, "decision")
  assert.equal(runner.progress.status, "failed")
  assert.equal(runner.progress.attempted, 1)
  assert.equal(runner.progress.failed, 0)
  assert.equal(runner.progress.incomplete, 1)
  assert.equal(runner.progress.notAttempted, 2)
  assert.equal(runner.result, undefined)
  assert.throws(() => runner.run(), /failed/)
})

test("summary overflow is fatal without assigning blame to the last replication", () => {
  const runner = injected(2, { oracle: (index, base) => ({
    evaluatePrefix: (t, counts) => ({ ...base.evaluatePrefix(t, counts),
      expectedAllocationReward: index ? Number.MAX_VALUE : -Number.MAX_VALUE }),
  }) })
  assert.throws(() => runner.run(), /Sample SD/)
  assert.equal(runner.fatal!.stage, "summary")
  assert.equal(runner.fatal!.replicationIndex, undefined)
  assert.equal(runner.progress.successful, 2)
  assert.equal(runner.result, undefined)
})

test("injected inactive component failure preserves log zero and hypothesis context", () => {
  const source = structuredClone(scenario)
  const block = source.config.blocks[0]
  Object.assign(block.hypotheses[0], { weight: 1 })
  Object.assign(block.hypotheses[1], { weight: 0 })
  const runner = injected(2, { selector: index => (id, random) => {
    const select = createStrategySelector(id, random)
    return input => {
      if (!index && id === "hierarchicalTS") {
        const mixture = initializeMixtureBelief(block)
        Object.assign(mixture.components[1].distribution, { variance: 1e-308 })
        try {
          updateMixture(mixture, 0, 1e-308)
        } catch (cause) {
          contextual(cause, { blockId: block.id, values: { logWeight: mixture.components[1].logWeight } })
        }
      }
      return select(input)
    }
  } }, source)
  const result = runner.run()
  const failure = result.failures[0]
  assert.equal(failure.code, "precision")
  assert.equal(failure.hypothesisId, "A-2")
  assert.equal(failure.hypothesisName, "weak")
  assert.equal(failure.stage, "inference")
  assert.equal(failure.values!.logWeight, -Infinity)
  assert.equal(failure.values!.precision, Infinity)
  assert.match(failure.suggestion, /variance/)
  assert.equal(result.replications[0].replicationIndex, 1)
})

test("posterior variance crosses the configured minimum and low-level precision guard remains active", () => {
  const posterior = updateNormal({ mean: 1, variance: 1e-12 }, 1, 1e-12)
  assert.equal(posterior.variance, 5e-13)
  assert.ok(updateNormal(posterior, 1, 1e-12).variance < posterior.variance)
  let prior = { mean: 0, variance: 1 }
  const noise = 4 / Number.MAX_VALUE
  for (let i = 0; i < 3; i++) prior = updateNormal(prior, 0, noise)
  assert.throws(() => updateNormal(prior, 0, noise), /precision/)
})

test("scale invariance protects tiny and huge nonzero spread without requiring finite variance", () => {
  for (const value of [1e-200, 1e200]) {
    const stats = summarize([0, value])
    assert.ok(Math.abs(stats.sampleSD! / (value / Math.SQRT2) - 1) < 2e-14)
    assert.ok(Math.abs(stats.estimatedSE! / (value / 2) - 1) < 2e-14)
  }
  close(summarize([-1e308, 1e308]).sampleSD!, Math.SQRT2 * 1e308)
  assert.deepEqual(summarize([46000, 48000, 50000]), {
    count: 3, mean: 48000, sampleSD: 2000, estimatedSE: 2000 / Math.sqrt(3),
  })
})

test("real unrepresentable log evidence excludes the simulation without converting finite odds to zero", () => {
  const source = fixture([["A", 2, 1.5e154]])
  const block = source.config.blocks[0]
  Object.assign(block, { observationVariance: 1 })
  Object.assign(block.hypotheses[0], { variance: 1e-12 })
  Object.assign(block.hypotheses[1], { variance: 1e12 })
  const runner = start(1, STRATEGIES, source)
  const result = runner.run()
  const [failure] = result.failures
  assert.equal(result.status, "noSuccess")
  assert.equal(failure.hypothesisId, "A-1")
  assert.equal(failure.stage, "inference")
  assert.equal(failure.operationNumber, 2)
  assert.ok(Number.isFinite(failure.values!.logWeight))
  assert.equal(failure.values!.mass, -Infinity)
  assert.equal(runner.progress.operations, 7)
  assert.equal(runner.progress.abandoned, 1)
  sameContent(result, runner.reset().run())
})

test("failure before decision draws, reentrant scheduling and later cancellation keep counts honest", () => {
  let reenter = () => {}
  const runner = injected(3, { selector: index => (id, random) => {
    const select = createStrategySelector(id, random)
    return input => {
      if (index === 0) {
        reenter()
        throw new NumericalFailure("draw", "Injected before selection")
      }
      return select(input)
    }
  } })
  reenter = () => {
    assert.throws(() => runner.advance(1, runner.progress.work), /reentrant/)
    assert.throws(() => runner.cancel(), /cancel/)
  }
  runner.advance(8, 0)
  assert.equal(runner.progress.work, 27)
  assert.throws(() => runner.advance(1, 7), /Stale/)
  runner.advance(1, 27)
  runner.cancel()
  assert.equal(runner.progress.status, "cancelled")
  assert.equal(runner.progress.attempted, 2)
  assert.equal(runner.progress.failed, 1)
  assert.equal(runner.progress.incomplete, 1)
  assert.equal(runner.progress.notAttempted, 1)
  assert.equal(runner.progress.generated, 8)
  assert.equal(runner.progress.operations, 0)
  assert.equal(runner.failures.length, 1)
  assert.equal(runner.result, undefined)
})

test("large generation batches can pause at the last draw before any operation", () => {
  const runner = start(1, STRATEGIES, fixture([["A", 100000, 2]], 1, 1))
  const expected = runner.reset().run()
  runner.advance(99999, 0)
  assert.equal(runner.progress.operations, 0)
  runner.advance(1, 99999)
  assert.equal(runner.progress.generated, 100000)
  assert.equal(runner.progress.operations, 0)
  sameContent(runner.run(), expected)
})
