export const names = { random:"Random", greedy:"Greedy", standardTS:"Standard TS", hierarchicalTS:"Hierarchical TS" }
export const rules = {
  random:"Every block with enough rock for one operation has the same chance of being chosen. Past grades do not affect the choice.",
  greedy:"Compare the current estimates of average grade for blocks with enough rock. Choose the highest estimate.",
  standardTS:"For each available block, Thompson sampling (TS) draws a possible average grade from its current bell curve. The highest draw determines the choice.",
  hierarchicalTS:"For each available block, sample a level of survey reliability using its current probability, then draw a possible average grade under that assumption. Choose the highest draw.",
}

export function fmt(x: number | null | undefined) {
  if (x == null) return "Unavailable"
  if (!Number.isFinite(x)) return String(x)
  return x !== 0 && (Math.abs(x)<1e-5 || Math.abs(x)>=1e12) ? x.toExponential(5) :
    x.toLocaleString("en-US",{ maximumFractionDigits: Math.abs(x)>=1 ? 6 : 10 })
}

export function weight(log: number) {
  if (log === -Infinity) return "0 (exact)"
  const p = Math.exp(log)
  return p === 0 ? "Positive · natural log " + fmt(log) : fmt(p)
}

// Formatting is confined to the display. Comparisons always use original values.
export function grams(value:number|null|undefined) {
  return value==null?"Unavailable":value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})
}
