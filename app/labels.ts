export const names = { random:"Random", greedy:"Greedy", standardTS:"Standard TS", hierarchicalTS:"Hierarchical TS" }
export const rules = {
  random:"Choose uniformly among blocks that can still supply a full extraction.",
  greedy:"Take the highest current posterior mean, using the Normal belief.",
  standardTS:"Thompson sampling (TS) draws a possible mean from each Normal belief and takes the highest draw.",
  hierarchicalTS:"Draw a reliability hypothesis, then a mean from that component for each block. Take the highest draw.",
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
  return p === 0 ? "Positive · log " + fmt(log) : fmt(p)
}

// Formatting is confined to the display. Comparisons always use original values.
export function grams(value:number|null|undefined) {
  return value==null?"Unavailable":value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})
}
