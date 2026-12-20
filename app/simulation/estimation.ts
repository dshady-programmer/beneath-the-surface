import type { CampaignState, EnvironmentTruth } from "./types.ts"
import { beliefMean } from "./posterior.ts"
import { compensatedSum } from "./probability.ts"

/** Equal block weights, including unvisited and depleted blocks. Halve before
 * a difference overflows and restore that factor only after averaging.
 * null means the diagnostic itself is outside the representable range.
 */
export function rootMeanSquareError(estimates:readonly number[], truths:readonly number[]) {
  if (!truths.length || estimates.length!==truths.length ||
    !estimates.every(Number.isFinite) || !truths.every(Number.isFinite)) throw new RangeError("Invalid grade vector.")
  const factor=estimates.some((x,i)=>!Number.isFinite(x-truths[i]))?2:1
  const differences=estimates.map((x,i)=>x/factor-truths[i]/factor)
  const scale=Math.max(...differences.map(Math.abs))
  if (scale===0) return 0
  const meanSquare=compensatedSum(differences.map(d=>(d/scale)**2))/differences.length
  const rmse=Math.sqrt(meanSquare)*scale*factor
  return Number.isFinite(rmse) && rmse>0 ? rmse : null
}

export function estimationError(state:CampaignState, truth:EnvironmentTruth) {
  return rootMeanSquareError(state.blocks.map(b=>beliefMean(b.currentMeanGradeBelief)),
    state.blocks.map(b=>truth.trueMeanByBlock[b.id]))
}
