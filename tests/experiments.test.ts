import test from "node:test"
import assert from "node:assert/strict"
import { createCampaign, STRATEGIES } from "../app/simulation/campaign.ts"
import { createEnvironmentBuilder } from "../app/simulation/environment.ts"
import { compareStrategies, createExperiment, summarize } from "../app/simulation/experiments.ts"
import type { StrategyId } from "../app/simulation/types.ts"
import { fixture } from "./operationFixtures.ts"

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
  assert.deepEqual(result, start().run())
  assert.equal(result.metadata.streamKeyVersion, 1)
  assert.equal(result.metadata.uniformVersion, 2)
  assert.equal(result.metadata.replicationIndexBase, 0)
  assert.ok(Object.isFrozen(result.metadata.snapshot.config.blocks[0].hypotheses[0]))
  assert.ok(Object.isFrozen(result.details!.random.transitions))
  const replay = runner.reset().run()
  assert.deepEqual(replay, result)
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
      assert.deepEqual(runner.run(), expected)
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
    totalObservations: 14, totalOperations: 40, completedReplications: 0, status: "running" })
  runner.advance(21, 7)
  assert.equal(runner.progress.completedReplications, 1)
  assert.equal(runner.progress.generated, 8)
  assert.deepEqual(runner.run(), start(2).run())
})

test("cancel during generation or after a complete row suppresses partial summaries", () => {
  for (const work of [2, 36]) {
    const runner = start(2)
    runner.advance(work, 0)
    runner.cancel()
    assert.equal(runner.progress.status, "cancelled")
    assert.equal(runner.result, undefined)
    assert.throws(() => runner.run(), /cancelled/)
    assert.deepEqual(runner.reset().run(), start(2).run())
  }
})

test("precision overflow during sequential updates fails the entire run and repeats on reset", () => {
  // Batch precision 4/v is finite. Rounding a sequence of reciprocals crosses the limit.
  const source = fixture([["A", 4, 0]])
  Object.assign(source.config.blocks[0], { observationVariance: 4 / Number.MAX_VALUE })
  const original = start(2, STRATEGIES, source)
  for (const runner of [original, original.reset()]) {
    runner.advance(7, 0)
    assert.throws(() => runner.run(), /Replication 0.*random.*operation 4.*A.*precision/)
    assert.equal(runner.result, undefined)
    assert.equal(runner.progress.status, "failed")
    assert.throws(() => runner.run(), /failed/)
  }
})

test("compact rows align with independently stepped campaigns, including every prefix and allocation", () => {
  const single = start().run()
  const result = start(4).run()
  assert.equal(result.details, null)
  assert.equal(result.replications.length, 4)
  assert.deepEqual(result.replications[0], single.replications[0])
  assert.equal(new Set(result.replications.map(row => row.simulationId)).size, 4)
  const source = result.metadata.snapshot
  for (const id of STRATEGIES) {
    const summary = result.summaries[id]
    assert.equal(summary.meanOperations, 5)
    assert.equal(summary.meanPrefixes.length, 6)
    const histories = result.replications.map(({ replicationIndex, outcomes }, index) => {
      assert.equal(replicationIndex, index)
      const environment = createEnvironmentBuilder(source, index).advance(7).environment!
      const campaign = createCampaign(source, environment, index, id)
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
