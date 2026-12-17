import { compensatedSum } from "./probability.ts"
import { orderedProgress } from "./scenario.ts"
import type { ExtractionProgress } from "./scenario.ts"
import type { BlockId, EnvironmentTruth, PreparedConfig } from "./types.ts"

interface RankedBlock {
  readonly id: BlockId
  readonly grade: number
  readonly capacity: number
  readonly index: number
}

function finiteReward(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError("Expected reward or regret exceeds numeric range.")
  return value
}

/** Pre-sort once per prepared scenario. Only the evaluation side should own
 * this closure. Copy the needed scalars without sorting the configuration.
 */
export function createOracle(config: PreparedConfig, truth: EnvironmentTruth) {
  const { tonnesPerOperation: q, operationBudget: budget, totalExtractionCapacity: capacity } = config
  const grades = truth.trueMeanByBlock
  if (!Number.isSafeInteger(q) || q <= 0 || !Number.isSafeInteger(budget) || budget <= 0) {
    throw new RangeError("Invalid oracle tonnage or budget.")
  }
  if (Object.getOwnPropertyNames(grades).length !== config.blocks.length) {
    throw new RangeError("Truth entries must match configured blocks.")
  }
  const ids = new Set<BlockId>()
  const ranked: RankedBlock[] = config.blocks.map(({ id, extractionCapacity }, index) => {
    if (!id.trim() || ids.has(id)) throw new RangeError("Oracle requires unique block IDs.")
    ids.add(id)
    if (!Object.hasOwn(grades, id) || !Number.isFinite(grades[id])) {
      throw new RangeError("Missing or invalid true grade for " + id)
    }
    if (!Number.isSafeInteger(extractionCapacity) || extractionCapacity < 0) {
      throw new RangeError("Invalid extraction capacity for " + id)
    }
    return { id, grade: grades[id], capacity: extractionCapacity, index }
  })
  if (!Number.isSafeInteger(capacity) || ranked.reduce((n, b) => n + b.capacity, 0) !== capacity) {
    throw new RangeError("Inconsistent total extraction capacity.")
  }
  ranked.sort((a, b) => a.grade === b.grade ? a.index - b.index : a.grade > b.grade ? -1 : 1)

  function expected(counts: readonly number[]) {
    return finiteReward(compensatedSum(ranked.map(({ grade }, i) => finiteReward(counts[i] * q * grade))))
  }

  /** Fill the requested prefix, including negative grades when required.
   * Equal true grades use public configuration order for a reproducible allocation.
   */
  function allocate(prefix: number) {
    if (!Number.isSafeInteger(prefix) || prefix < 0 || prefix > Math.min(budget, capacity)) {
      throw new RangeError("Oracle prefix must be a feasible whole operation count.")
    }
    let remaining = prefix
    return ranked.map(block => {
      const count = Math.min(remaining, block.capacity)
      remaining -= count
      return count
    })
  }

  function optimalPrefix(prefix: number) {
    const counts = allocate(prefix)
    return {
      allocation: Object.fromEntries(ranked.map((block, i) => [block.id, counts[i]])),
      oracleExpectedReward: expected(counts),
    }
  }

  /** Compare at equal completed counts. Only counts enter from the campaign.
   * Pair operations missing from better blocks with excesses on lower grades.
   * This cancels shared allocations before multiplication, retaining tiny losses
   * that can vanish when subtracting two rounded, nearly equal totals.
   */
  function evaluatePrefix(prefix: number, progress: readonly ExtractionProgress[]) {
    const optimal = allocate(prefix)
    const ordered = orderedProgress(config, progress)
    const actual = ranked.map(block => ordered[block.index].extractionCount)
    if (actual.reduce((n, count) => n + count, 0) !== prefix) {
      throw new RangeError("Allocation counts must sum to the completed prefix.")
    }
    const oracleExpectedReward = expected(optimal)
    const expectedAllocationReward = expected(actual)
    const differences = optimal.map((count, i) => count - actual[i])
    const losses: number[] = []
    let better = 0
    for (let worse = 0; worse < ranked.length; worse++) {
      while (differences[worse] < 0) {
        while (better < worse && differences[better] <= 0) better++
        if (better >= worse) throw new RangeError("Oracle exchange invariant violated.")
        const count = Math.min(differences[better], -differences[worse])
        const gain = ranked[better].grade - ranked[worse].grade
        if (gain < 0) throw new RangeError("Negative oracle exchange gain.")
        losses.push(finiteReward(count * q * gain))
        differences[better] -= count
        differences[worse] += count
      }
    }
    const pseudoRegret = finiteReward(compensatedSum(losses))
    // Independent sanity check against subtraction, scaled by absolute rewards
    // before cancellation. A larger negative discrepancy signals a broken oracle.
    const scale = Math.max(...ranked.map((b, i) => Math.max(actual[i], optimal[i]) * q * Math.abs(b.grade)))
    const tolerance = 8 * ranked.length * Number.EPSILON * scale
    if (oracleExpectedReward - expectedAllocationReward < -tolerance) {
      throw new RangeError("Oracle reward below actual expected reward beyond rounding error.")
    }
    return { oracleExpectedReward, expectedAllocationReward, pseudoRegret }
  }

  return { optimalPrefix, evaluatePrefix }
}
