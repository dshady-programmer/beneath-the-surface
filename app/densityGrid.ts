import type { Belief, NormalBelief } from "./simulation/types.ts"
import { normalPdf, compensatedSum } from "./simulation/probability.ts"

// A plotted pair is either a one-operation change or the change since the
// initial prior. Anchoring to the prior avoids zooming in on every new grade.
// Never inspect a later operation to set axes for the current one.
export type BeliefPair={prior:Belief,from:Belief,to:Belief}

function components(b:Belief):{distribution:NormalBelief,logWeight:number}[] {
  return b.kind==="normal" ? [{distribution:b.distribution,logWeight:0}]
    : b.components.filter(c=>c.logWeight!==-Infinity)
}

export function densityGrid(pairs:BeliefPair[]) {
  const distributions=pairs.flatMap(p=>[p.prior,p.from,p.to].flatMap(components)).map(c=>c.distribution)
  const left=Math.min(...distributions.map(d=>d.mean-4*Math.sqrt(d.variance)))
  const right=Math.max(...distributions.map(d=>d.mean+4*Math.sqrt(d.variance)))
  // Refine the grid for narrower peaks. Reject unrepresentable domains
  // rather than join repeated x values or silently drop a rare component.
  const narrowest=Math.min(...distributions.map(d=>Math.sqrt(d.variance)))
  const intervals=[400,800,1600].find(n=>(right-left)/n*4<=narrowest)
  if(!intervals) return null
  const step=(right-left)/intervals
  const xs=Array.from({length:intervals+1},(_,i)=>left+step*i)
  if(!xs.every((x,i)=>Number.isFinite(x) && (!i || x>xs[i-1]))) return null
  let peak=0
  function values(b:Belief) {
    const group=components(b)
    return xs.map(x=>{
      const value=compensatedSum(group.map(({distribution:d,logWeight})=>
        Math.exp(logWeight)*normalPdf(x,d.mean,d.variance)))
      peak=Math.max(peak,value)
      return value
    })
  }
  try {
    const curves=pairs.map(p=>[values(p.from),values(p.to)])
    if(!Number.isFinite(peak) || !peak) return null
    // Shared, stepped vertical bounds limit spurious motion while keeping
    // axes identical across the two panels at the selected operation.
    const ceiling=2**Math.ceil(Math.log2(peak))
    return {xs,curves,ceiling}
  } catch {
    return null
  }
}
