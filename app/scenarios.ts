import { prepareScenario, freezeSnapshot } from "./simulation/scenario.ts"
import { beliefVariance, initializeMixtureBelief } from "./simulation/posterior.ts"
import { createExperiment } from "./simulation/experiments.ts"
import type { StrategyId } from "./simulation/types.ts"

export function blockDraft(id: string, name: string, truth = 2, mean = 4, noise = 1, capacity = 100) {
  return { id, name, truth:String(truth), mean:String(mean), noise:String(noise), reserve:String(capacity*100),
    variance:"0.01", hypotheses:[
      { id:id+"-strong", name:"Strong", weight:"0.9", variance:"0.01" },
      { id:id+"-weak", name:"Weak", weight:"0.1", variance:"1" },
    ] }
}

export type BlockDraft = ReturnType<typeof blockDraft>
export interface Draft {
  origin:number
  matched:boolean
  budget:string
  tonnes:string
  seed:string
  replications:string
  blocks:BlockDraft[]
}

export interface Prediction {
  strategy:StrategyId | ""
  metric:"realizedReward" | "pseudoRegret" | ""
  confidence:string
  rationale:string
}

export const blankPrediction:Prediction = { strategy:"",metric:"",confidence:"",rationale:"" }

// Simulated teaching scenarios approved by Peter. Identity stays fixed when
// a label is edited. Each preset owns a separate stream namespace.
function preset(key:string, name:string, question:string, truth=[2,5], means=[4,2],
                noise=1, capacities=[100,100], budget=100) {
  return { name, question, budget:String(budget), blocks:truth.map((grade,i)=>{
    const letter = "ABC"[i]
    return blockDraft(key+"-"+letter, "Block "+letter, grade, means[i], noise, capacities[i])
  }) }
}

export const presets = freezeSnapshot([
  preset("survey","Misleading geological survey","Can observations overturn a confident but mistaken survey?"),
  preset("reliable","Reliable geological survey","What changes when the survey centres agree with truth?",[2,5],[2,5]),
  preset("variable","High observation variability","How does nine times the noise variance affect learning?",[2,5],[4,2],9),
  preset("short","Limited operation budget","How much can ten operations reveal?",[2,5],[4,2],1,[100,100],10),
  preset("finite","Finite reserves","What happens when the richer block runs out?",[2,5],[4,2],1,[100,20]),
  preset("oracle","Capacity-aware oracle","How should a perfectly informed strategy divide 100 operations?",
    [4,5,2],[4,5,2],1,[40,80,50]),
])

export function defaults(origin=0): Draft {
  const source = presets[origin] ?? presets[0]
  return { origin, matched:false, seed:"42", replications:"1", tonnes:"100", budget:source.budget,
    blocks: structuredClone(source.blocks) }
}

export function changes(draft:Draft) {
  const initial = defaults(draft.origin)
  const changed:string[] = []
  for (const key of ["matched","seed","replications","tonnes","budget"] as const) {
    if (initial[key]!==draft[key]) changed.push(key==="matched"?"Normal baseline":key)
  }
  if (initial.blocks.length!==draft.blocks.length) changed.push("block count")
  draft.blocks.forEach((block,i)=>{
    const original = initial.blocks.find(b=>b.id===block.id)
    if (!original) changed.push("added "+block.name)
    else for (const key of Object.keys(block) as (keyof BlockDraft)[]) {
      if (JSON.stringify(block[key])!==JSON.stringify(original[key])) changed.push("Block "+(i+1)+" "+key)
    }
  })
  return changed
}

export function numeric(s:string) {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim()) &&
    !(Number(s)===0 && /[1-9]/.test(s.split(/e/i)[0])) ? Number(s) : NaN
}

export const blockPath = (i:number) => "config.blocks["+i+"]"
export const truthPath = (id:string) => "truth.trueMeanByBlock["+JSON.stringify(id)+"]"

export function inspect(draft:Draft) {
  const settings={seed:numeric(draft.seed), replications:numeric(draft.replications)}
  const blocks=draft.blocks.map(b=>({
    id:b.id, name:b.name, reserveTonnes:numeric(b.reserve), observationVariance:numeric(b.noise),
    priorMeanGradeBelief:{mean:numeric(b.mean),variance:numeric(b.variance)},
    hypotheses:b.hypotheses.map(h=>({...h,variance:numeric(h.variance),weight:numeric(h.weight)})),
  }))
  const scenario={config:{blocks,operationBudget:numeric(draft.budget),tonnesPerOperation:numeric(draft.tonnes)},
    truth:{trueMeanByBlock:Object.fromEntries(draft.blocks.map(b=>[b.id,numeric(b.truth)]))}}
  // Validate the original inputs before deriving a separate effective Normal.
  let prepared=prepareScenario(scenario,settings)
  if (draft.matched && prepared.valid) {
    prepared.config.blocks.forEach((b,i)=>{
      blocks[i].priorMeanGradeBelief.variance=beliefVariance(initializeMixtureBelief(b))
    })
    prepared=prepareScenario(scenario,settings)
  }
  const owner=(field:string)=>draft.blocks.findIndex((b,i)=>field.startsWith(blockPath(i)+".") || field===truthPath(b.id))
  const statuses=draft.blocks.map((b,i)=>{
    const count=prepared.errors.filter(issue=>owner(issue.field)===i).length
    const incomplete=[b.name,b.reserve,b.mean,b.truth,b.noise,b.variance,
      ...b.hypotheses.flatMap(h=>[h.name,h.weight,h.variance])].some(s=>!s.trim())
    return count ? (incomplete?"Incomplete":"Invalid")+" ("+count+")" : "Ready"
  })
  return {scenario,settings,prepared,statuses,owner}
}

export function launch(draft:Draft, prediction?:Prediction) {
  const snapshot=freezeSnapshot(structuredClone({draft,prediction}))
  const {scenario,settings,prepared}=inspect(snapshot.draft)
  if (!prepared.valid) throw new Error(prepared.errors[0].message)
  const created=createExperiment(scenario,settings)
  if (!created.valid) throw new Error(created.errors[0].message)
  return { ...snapshot, runner:created.runner }
}
export type Run = ReturnType<typeof launch>
