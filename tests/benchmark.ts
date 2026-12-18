import { cpus } from "node:os"
import { createExperiment } from "../app/simulation/experiments.ts"

// Development workloads only. Report execution costs without comparing strategies.
console.log(process.version, process.platform, process.arch, cpus()[0].model)
for (const [blockCount, hypotheses, capacity, operationBudget, replications] of [
  [2, 2, 20, 20, 1],
  [5, 3, 200, 100, 30],
  [20, 10, 500, 500, 20],
  [10, 3, 10000, 10, 10],
]) {
  const tonnesPerOperation = 100
  const blocks = Array.from({ length: blockCount }, (_, i) => ({
    id: "b" + i, name: "Block " + i, reserveTonnes: capacity * tonnesPerOperation,
    observationVariance: 1, priorMeanGradeBelief: { mean: 3, variance: 1 },
    hypotheses: Array.from({ length: hypotheses }, (_, j) => ({
      id: "h" + i + "-" + j, name: "Scale " + j, variance: (j + 1) / 10, weight: 1 / hypotheses,
    })),
  }))
  const trueMeanByBlock = Object.fromEntries(blocks.map(({ id }, i) => [id, 2 + i % 4]))
  const start = performance.now()
  const created = createExperiment({ config: { blocks, tonnesPerOperation, operationBudget },
    truth: { trueMeanByBlock } }, { seed: 20261216, replications })
  if (!created.valid) throw new Error(JSON.stringify(created.errors))
  const runner = created.runner
  let longestBatchMs = 0
  while (runner.progress.status === "running") {
    const before = performance.now()
    runner.advance(1000, runner.progress.work)
    longestBatchMs = Math.max(longestBatchMs, performance.now() - before)
  }
  const ms = performance.now() - start
  const result = runner.result!
  console.log({ blockCount, hypotheses, capacity, operationBudget, replications, ms, longestBatchMs,
    peakProcessMiB: process.resourceUsage().maxRSS / 1024,
    observations: runner.progress.generated, operations: runner.progress.operations,
    transitions: Object.values(result.details ?? {}).reduce((sum, d) => sum + d.transitions.length, 0),
    outcomes: result.replications.reduce((sum, row) => sum + Object.keys(row.outcomes).length, 0),
    prefixes: Object.values(result.summaries ?? {}).reduce((sum, s) => sum + s.meanPrefixes.length, 0) })
}
