import test from "node:test"
import assert from "node:assert/strict"
import { validateScenario } from "../app/simulation/validation.ts"
import { prepareScenario, isExtractable, remainingOperations, remainingReserveTonnes } from "../app/simulation/scenario.ts"
import type { Scenario, ExperimentSettings } from "../app/simulation/types.ts"

// Hypothetical parameters for validation only. No simulated observations or evaluation seeds.
const settings = { seed: 17, replications: 1 }

function fixture(count = 1) {
  const blocks = Array.from({ length: count }, (_, index) => ({
    id: "B" + index, name: "Block",
    reserveTonnes: 250,
    observationVariance: 1,
    priorMeanGradeBelief: { mean: -0.25, variance: 0.01 },
    hypotheses: [
      { id: "strong" + index, name: "Strong", weight: 0.9, variance: 0.01 },
      { id: "weak" + index, name: "Weak", weight: 0.1, variance: 1 },
    ],
  }))
  const trueMeanByBlock: Record<string, number> = Object.fromEntries(blocks.map(b => [b.id, 0]))
  return { config: { blocks, operationBudget: 2, tonnesPerOperation: 100 }, truth: { trueMeanByBlock } }
}

function rejected(scenario: Scenario, field: string, experiment: ExperimentSettings = settings) {
  const result = prepareScenario(scenario, experiment)
  assert.equal(result.valid, false, field)
  assert.ok(result.errors.some(issue => issue.field === field && issue.message.length > 0), field)
  assert.ok(!("config" in result))
}

function prepared(scenario: Scenario, experiment: ExperimentSettings = settings) {
  const result = prepareScenario(scenario, experiment)
  assert.ok(result.valid, JSON.stringify(result.errors))
  return result
}

const first = "config.blocks[0]"
const hypotheses = first + ".hypotheses"

test("signed fractional and zero means survive preparation", () => {
  for (const mean of [-2.75, 0, 0.5]) {
    const scenario = fixture()
    scenario.truth.trueMeanByBlock.B0 = mean
    scenario.config.blocks[0].priorMeanGradeBelief.mean = mean
    const result = prepared(scenario)
    assert.equal(result.config.blocks[0].priorMeanGradeBelief.mean, mean)
    assert.equal(result.truth.trueMeanByBlock.B0, mean)
  }
})

test("runtime projection removes hidden properties at every nested level and isolates inputs", () => {
  const scenario = fixture()
  const clean = structuredClone(scenario)
  const block = scenario.config.blocks[0]
  for (const object of [scenario.config, block, block.priorMeanGradeBelief, ...block.hypotheses]) {
    Object.assign(object, { trueMean: 5, futureObservations: [7], pseudoRegret: 9 })
  }
  const result = prepared(scenario)
  block.hypotheses[0].variance = 12
  block.priorMeanGradeBelief.mean = 8
  scenario.truth.trueMeanByBlock.B0 = 9
  assert.deepEqual(result.config, { ...clean.config, totalExtractionCapacity: 2,
    blocks: [{ ...clean.config.blocks[0], extractionCapacity: 2 }] })
  assert.deepEqual(result.truth, clean.truth)
})

test("normalize only the prepared weights and preserve IDs and exact zeros", () => {
  const scenario = fixture()
  const entries = scenario.config.blocks[0].hypotheses
  entries[0].weight += 5e-11
  entries.push({ id: "inactive", name: "Inactive", weight: 0, variance: 3 })
  const original = structuredClone(scenario)
  const normalized = prepared(scenario).config.blocks[0].hypotheses
  assert.deepEqual(scenario, original)
  assert.deepEqual(normalized.map(h => h.id), entries.map(h => h.id))
  assert.equal(normalized[2].weight, 0)
  assert.ok(Math.abs(normalized[0].weight + normalized[1].weight - 1) < 1e-15)
  assert.equal(normalized[0].weight, entries[0].weight / (entries[0].weight + entries[1].weight))
})

test("250 tonnes allows two 100 tonne operations and leaves 50 tonnes", () => {
  const { config } = prepared(fixture())
  const block = config.blocks[0]
  for (const extractionCount of [0, 1, 2]) {
    const progress = { id: block.id, extractionCount }
    assert.equal(remainingOperations(block, progress), 2 - extractionCount)
    assert.equal(remainingReserveTonnes(config, progress), 250 - extractionCount * 100)
    assert.equal(isExtractable(block, progress), extractionCount < 2)
  }
  for (const extractionCount of [-1, 0.5, 3, NaN]) {
    assert.throws(() => isExtractable(block, { id: block.id, extractionCount }), RangeError)
  }
  assert.throws(() => remainingOperations(block, { id: "other", extractionCount: 0 }), RangeError)
})

test("insufficient capacity, idle blocks and one active component warn without blocking", () => {
  const scenario = fixture(2)
  scenario.truth.trueMeanByBlock.B1 = 4
  scenario.config.operationBudget = 3
  scenario.config.blocks[0].reserveTonnes = 0
  const entries = scenario.config.blocks[0].hypotheses
  entries[0].weight = 1
  entries[1].weight = 0
  const result = prepared(scenario)
  assert.deepEqual(result.warnings.map(w => w.field).sort(),
    [first + ".reserveTonnes", hypotheses, "config.operationBudget"].sort())
  scenario.config.blocks[1].reserveTonnes = 99
  rejected(scenario, "config.blocks")
})

test("nonempty unique identities within the scenario", () => {
  const scenario = fixture(2)
  const [a, b] = scenario.config.blocks
  a.id = " "
  a.hypotheses[0].id = ""
  rejected(scenario, first + ".id")
  rejected(scenario, hypotheses + "[0].id")
  a.id = b.id
  a.hypotheses[0].id = b.hypotheses[0].id
  rejected(scenario, "config.blocks[1].id")
  rejected(scenario, "config.blocks[1].hypotheses[0].id")
})

test("truth keys must match exactly, including unusual own property names", () => {
  const scenario = fixture()
  scenario.config.blocks[0].id = "__proto__"
  scenario.truth.trueMeanByBlock = Object.fromEntries([["__proto__", -1]])
  assert.equal(prepared(scenario).truth.trueMeanByBlock["__proto__"], -1)
  scenario.truth.trueMeanByBlock.extra = 0
  rejected(scenario, 'truth.trueMeanByBlock["extra"]')
  scenario.truth.trueMeanByBlock = Object.create({ ["__proto__"]: 4 })
  rejected(scenario, 'truth.trueMeanByBlock["__proto__"]')
})

test("nonfinite means and seed are errors", () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    const scenario = fixture()
    rejected(scenario, "settings.seed", { ...settings, seed: value })
    scenario.truth.trueMeanByBlock.B0 = value
    rejected(scenario, 'truth.trueMeanByBlock["B0"]')
    scenario.config.blocks[0].priorMeanGradeBelief.mean = value
    rejected(scenario, first + ".priorMeanGradeBelief.mean")
  }
})

test("all variance inputs require positive finite usable values", () => {
  for (const value of [0, -1, NaN, Infinity, Number.MIN_VALUE]) {
    const scenario = fixture()
    const block = scenario.config.blocks[0]
    block.observationVariance = block.priorMeanGradeBelief.variance = block.hypotheses[0].variance = value
    rejected(scenario, first + ".observationVariance")
    rejected(scenario, first + ".priorMeanGradeBelief.variance")
    rejected(scenario, hypotheses + "[0].variance")
  }
})

test("reject finite inputs that overflow derived arithmetic", () => {
  const scenario = fixture()
  const block = scenario.config.blocks[0]
  block.observationVariance = block.priorMeanGradeBelief.variance = Number.MAX_VALUE
  rejected(scenario, first + ".priorMeanGradeBelief.variance")
  scenario.truth.trueMeanByBlock.B0 = Number.MAX_VALUE
  rejected(scenario, 'truth.trueMeanByBlock["B0"]')
})

test("weights must be nonnegative, finite, active and near unit sum", () => {
  for (const value of [-1, Infinity, NaN, 0.9 - 2e-10, 0.9 + 2e-10, 0]) {
    const scenario = fixture()
    const entries = scenario.config.blocks[0].hypotheses
    entries[0].weight = value
    if (value === 0) entries[1].weight = 0
    rejected(scenario, value >= 0 && Number.isFinite(value) ? hypotheses : hypotheses + "[0].weight")
  }
})

test("block and hypothesis counts accept their maxima and reject empty or excessive lists", () => {
  prepared(fixture(20))
  for (const count of [0, 21]) rejected(fixture(count), "config.blocks")
  for (const count of [0, 10, 11]) {
    const scenario = fixture()
    scenario.config.blocks[0].hypotheses = Array.from({ length: count },
      (_, index) => ({ id: String(index), name: "Hypothesis", variance: 1, weight: 1 / count }))
    if (count === 10) prepared(scenario)
    else rejected(scenario, hypotheses)
  }
})

test("whole-tonne and count limits reject fractions, unsafe integers and excesses", () => {
  const scenario = fixture()
  scenario.config.blocks[0].reserveTonnes = 1_000_000
  scenario.config.tonnesPerOperation = 100_000
  scenario.config.operationBudget = 1000
  prepared(scenario, { ...settings, replications: 1000 })
  for (const value of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, 1_000_001]) {
    const invalid = fixture()
    invalid.config.blocks[0].reserveTonnes = value
    rejected(invalid, first + ".reserveTonnes")
  }
  for (const value of [0, -1, 1.5, NaN, Infinity, 1001]) {
    const invalid = fixture()
    rejected(invalid, "settings.replications", { ...settings, replications: value })
    invalid.config.operationBudget = value
    rejected(invalid, "config.operationBudget")
    invalid.config.tonnesPerOperation = value === 1001 ? 100_001 : value
    rejected(invalid, "config.tonnesPerOperation")
  }
})

test("full streams use aggregate capacity even with a one-operation budget", () => {
  const scenario = fixture(2)
  scenario.config.tonnesPerOperation = scenario.config.operationBudget = 1
  for (const block of scenario.config.blocks) block.reserveTonnes = 50_000
  // C = 100,000 and S*C = 10,000,000 exactly. One more replication exceeds only S*C.
  const experiment = { ...settings, replications: 100 }
  assert.equal(prepared(scenario, experiment).config.totalExtractionCapacity, 100_000)
  rejected(scenario, "settings.replications", { ...experiment, replications: 101 })
  scenario.config.blocks[0].reserveTonnes++
  rejected(scenario, "config.blocks")
  scenario.config.blocks[0].reserveTonnes = 1_000_000
  rejected(scenario, "config.blocks")
})

test("four campaigns each use min(budget, capacity) operations", () => {
  const scenario = fixture()
  scenario.config.tonnesPerOperation = 1
  scenario.config.operationBudget = 1000
  scenario.config.blocks[0].reserveTonnes = 500
  const experiment = { ...settings, replications: 1000 }
  // 4 * 1000 * 500 = 2,000,000. At 501 operations capacity and budget both matter.
  prepared(scenario, experiment)
  scenario.config.blocks[0].reserveTonnes++
  const result = validateScenario(scenario, experiment)
  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0].message, /2000000/)
  scenario.config.operationBudget = 500
  prepared(scenario, experiment)
})

test("a missing truth produces only the relevant field error", () => {
  const scenario = fixture()
  delete scenario.truth.trueMeanByBlock.B0
  assert.deepEqual(validateScenario(scenario, settings).errors.map(issue => issue.field),
    ['truth.trueMeanByBlock["B0"]'])
})

test("configured bounds reject tiny noise even with only one feasible operation", () => {
  const scenario = fixture()
  const block = scenario.config.blocks[0]
  // One observation adds 1e308 precision, two overflow double precision.
  block.observationVariance = 1e-308
  block.reserveTonnes = 100
  rejected(scenario, first + ".observationVariance")
  block.reserveTonnes = 200
  rejected(scenario, first + ".observationVariance")
  scenario.config.operationBudget = 1
  rejected(scenario, first + ".observationVariance")
  block.hypotheses[0].variance = 1e-308
  rejected(scenario, first + ".observationVariance")
})

test("master seed accepts exactly unsigned 32-bit integers", () => {
  for (const seed of [0, 42, 4294967295]) prepared(fixture(), { ...settings, seed })
  for (const seed of [-1, 0.1, 4294967296, Infinity, NaN]) {
    rejected(fixture(), "settings.seed", { ...settings, seed })
  }
})

test("the 1% negative-grade warning uses operation SD and accepts signed means", () => {
  // The 1% threshold is near 2.32635 SD. Use points outside CDF approximation error.
  for (const mean of [-2, 0, 4.65, 4.66]) {
    const scenario = fixture()
    scenario.truth.trueMeanByBlock.B0 = mean
    scenario.config.blocks[0].observationVariance = 4
    const { warnings } = prepared(scenario)
    assert.equal(warnings.length, mean < 4.66 ? 1 : 0)
    if (mean === 0) assert.match(warnings[0].message, /50\.000%/)
  }
})

test("invalid noise does not produce a secondary grade warning", () => {
  const scenario = fixture()
  scenario.config.blocks[0].observationVariance = 0
  const result = validateScenario(scenario, settings)
  assert.equal(result.valid, false)
  assert.deepEqual(result.warnings, [])
})

test("scale before squaring when checking extreme but usable grades", () => {
  const scenario = fixture()
  scenario.config.blocks[0].observationVariance = 1e12
  scenario.config.blocks[0].priorMeanGradeBelief.mean = 1e160
  prepared(scenario)
})

test("editable names may repeat but cannot be blank", () => {
  const scenario = fixture(2)
  const block = scenario.config.blocks[0]
  block.hypotheses[0].name = block.hypotheses[1].name
  prepared(scenario)
  block.name = "  "
  block.hypotheses[1].name = ""
  rejected(scenario, first + ".name")
  rejected(scenario, hypotheses + "[1].name")
})

test("every configured variance includes both endpoints and rejects adjacent outside values", () => {
  for (const field of ["observationVariance", "priorMeanGradeBelief.variance",
    "hypotheses[0].variance", "hypotheses[1].variance"]) {
    for (const value of [1e-12, 1e12, 1e-12 - 2 ** -92, 1e12 + 2 ** -13]) {
      const scenario = fixture()
      const block = scenario.config.blocks[0]
      block.hypotheses[0].weight = 1
      block.hypotheses[1].weight = 0
      if (field === "observationVariance") block.observationVariance = value
      else if (field.startsWith("prior")) block.priorMeanGradeBelief.variance = value
      else block.hypotheses[field.includes("[0]") ? 0 : 1].variance = value
      if (value === 1e-12 || value === 1e12) prepared(scenario)
      else rejected(scenario, first + "." + field)
    }
  }
})
