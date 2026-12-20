import { useState } from "react"
import { compareStrategies } from "./simulation/experiments.ts"
import type { ExperimentResult, ScalarSummary } from "./simulation/experiments.ts"
import type { Diagnostic } from "./simulation/diagnostics.ts"
import { STRATEGIES } from "./simulation/campaign.ts"
import { createOracle } from "./simulation/oracle.ts"
import type { StrategyId } from "./simulation/types.ts"
import { Conditions, contextFor } from "./Briefing.tsx"
import { presets } from "./scenarios.ts"
import { names, fmt, grams } from "./labels.ts"
import { Table, Plot } from "./Figures.tsx"
import type { Run } from "./scenarios.ts"

const metrics={realizedReward:"Realized reward",expectedAllocationReward:"Expected allocation reward",pseudoRegret:"Pseudo-regret"}
function stats(s:ScalarSummary|null,grade=false) { return [grade?fmt(s?.mean):grams(s?.mean),fmt(s?.sampleSD),fmt(s?.estimatedSE)] }

export function Diagnostics({items}:{items:readonly Diagnostic[]}) {
  const [limit,more]=useState(5)
  if(!items.length) return null
  return <section><h2>Failure diagnostics</h2>{items.slice(0,limit).map((f,i)=><details key={i}>
    <summary className="error">{f.replicationIndex===undefined?"Experiment":"Simulation "+(f.replicationIndex+1)} · {f.stage} · {f.code}</summary>
    <p>{f.quantity}</p><p>{f.suggestion}</p>
    {f.strategyId && <p>{names[f.strategyId]} · Attempted operation {f.operationNumber} · Last valid operation {f.lastSuccessfulOperation}</p>}
    {f.blockId && <p>{f.blockName} ({f.blockId}) · Observation variance {fmt(f.observationVariance)} (g/t)²</p>}
    {f.hypothesisId && <p>{f.hypothesisName} ({f.hypothesisId}) · Hypothesis variance {fmt(f.hypothesisVariance)} (g/t)²</p>}
    {f.observationIndex!==undefined && <p>Observation index {f.observationIndex}</p>}
    {Object.entries(f.values??{}).map(([k,v])=><div key={k}><code>{k} = {String(v)}</code></div>)}
    <p>Cause · {String(f.cause)}</p>
    <code>{[f.experimentId,f.simulationId,f.campaignId].filter(Boolean).join(" / ")}</code>
  </details>)}{items.length>limit && <button onClick={()=>more(limit+10)}>Show more failures ({items.length-limit} remaining)</button>}</section>
}

export function Repeated({result}:{result:ExperimentResult}) {
  const [metric,pick]=useState<keyof typeof metrics>("realizedReward")
  const [reference,setReference]=useState<StrategyId>("random")
  const [candidate,setCandidate]=useState<StrategyId>("greedy")
  const summaries=result.summaries!
  const {config,truth}=result.metadata.snapshot
  const xs=summaries.random.meanPrefixes.map(p=>p.operationNumber)
  const lines=STRATEGIES.map((id,style)=>({name:names[id],style,values:summaries[id].meanPrefixes.map(p=>p[metric])}))
  if(metric==="expectedAllocationReward") {
    const oracle=createOracle(config,truth)
    lines.push({name:"Oracle expected",style:4,values:xs.map(t=>oracle.optimalPrefix(t).oracleExpectedReward)})
  }
  const headers=["Strategy","Mean","Sample SD","Estimated SE","n"]
  function swap() { setReference(candidate);setCandidate(reference) }
  return <>
    <h2>Paired simulations</h2>
    <p>Each run gives the four strategies the same simulated geology. Choose a measure to compare the average across successful runs.</p>
    <div className="switches">{(Object.keys(metrics) as (keyof typeof metrics)[]).map(k=>
      <button aria-pressed={k===metric} key={k} onClick={()=>pick(k)}>{metrics[k]} (g)</button>)}</div>
    <Table label={metrics[metric]+" in grams"} heads={headers} rows={STRATEGIES.map(id=>[names[id],...stats(summaries[id][metric]),summaries[id].count])}/>
    <Uncertainty count={result.replications.length}/>
    <h3>How the average changes with each load</h3>
    <Plot title={"Mean "+metrics[metric].toLowerCase()+" (g)"} xs={xs} series={lines}/>
    <details><summary>Allocation by block · mean operations and tonnes</summary>
      <Table label="Mean allocation" heads={["Strategy","Block","Operations","Tonnes"]}
        rows={STRATEGIES.flatMap(id=>summaries[id].allocations.map((a,i)=>[names[id],config.blocks[i].name,fmt(a.meanOperations),fmt(a.meanTonnes)]))}/>
    </details>
    <details><summary>Learning · final RMSE (g/t)</summary>
      <Table label="Final root mean square error" heads={headers} rows={STRATEGIES.map(id=>[names[id],...stats(summaries[id].rmse,true),summaries[id].count])}/>
      <p>Each simulation contributes one equally weighted block RMSE. A smaller error means closer estimates overall. It need not yield a greater reward. Unrepresentable errors make the affected statistic unavailable for the entire sample.</p>
    </details>
    <section><h2>Compare two strategies</h2>
      <div className="fields">{["Reference","Candidate"].map((label,i)=><label key={label}>{label}
        <select value={i?candidate:reference} onChange={e=>{
          const next=e.target.value as StrategyId
          if(next===(i?reference:candidate)) swap()
          else (i?setCandidate:setReference)(next)
        }}>
          {STRATEGIES.map(id=><option key={id} value={id}>{names[id]}</option>)}</select></label>)}</div>
      <button onClick={swap}>Swap strategies</button>
      <Comparison result={result} candidate={candidate} reference={reference}/>
    </section>
  </>
}

function Uncertainty({count}:{count:number}) {
  return <p>Sample standard deviation (SD) describes how much outcomes vary across runs. The standard error (SE) estimates uncertainty in their mean.
    {count<2 && " Only one run succeeded. Without a second outcome, neither spread nor standard error can be estimated."}</p>
}

export function Interpret({run,repeat,customize}:{run:Run,repeat:()=>void,customize:()=>void}) {
  const {prediction:p,draft}=run
  const result=run.runner.result
  const summary=result?.summaries
  const repeated=run.runner.snapshot.settings.replications>1
  const story=contextFor(draft)
  const metric=p?.metric||"realizedReward"
  const lower=metric==="pseudoRegret"
  const scores=summary?STRATEGIES.map(key=>summary[key][metric].mean):[]
  const best=lower?Math.min(...scores):Math.max(...scores)
  const leaders=STRATEGIES.filter((_,i)=>scores[i]===best)
  const choice=p?.strategy
  const count=result?.replications.length??0
  // Pick the block whose allocation varied most across strategies. This
  // illustrates what actually differed without claiming that it caused a win.
  const ranges=draft.blocks.map((block,i)=>{
    const loads=STRATEGIES.map(key=>summary?.[key].allocations[i].meanOperations??0)
    const high=Math.max(...loads),low=Math.min(...loads)
    return {block,high,low,spread:high-low,more:names[STRATEGIES[loads.indexOf(high)]],less:names[STRATEGIES[loads.indexOf(low)]]}
  })
  const focus=ranges.sort((a,b)=>b.spread-a.spread)[0]
  return <article className="reading results"><h1>Interpret the evidence</h1>
    {choice && <section><h2>Your original prediction</h2>
      <p>You chose {names[choice]} for the {lower?"lowest pseudo-regret":"highest realized reward"} with {p.confidence}% confidence.</p>
      <blockquote>{p.rationale}</blockquote>
      {summary && <p>Its {repeated?"mean ":""}{metrics[metric].toLowerCase()} was {grams(summary[choice][metric].mean)} g.
        {leaders.includes(choice)?leaders.length>1?" Your choice tied for the best value on this measure.":" Your choice led on this measure.":" Another strategy achieved a better value on this measure."}</p>}
    </section>}
    <section><h2>Experiment summary</h2>
      <h3>{presets[draft.origin]?.name??"Custom scenario"}</h3>
      <p>{story.question}</p>
      {!choice && <p className="note">You ran this experiment without a prediction.</p>}
      <Conditions draft={draft}/>
      <details><summary>Reproduce the experiment</summary>Random seed {draft.seed}. Requested simulations {draft.replications}. The Normal model used {draft.matched?"the mixture’s starting variance":"the separately entered variance"}. Open Execute for the full settings.</details>
      {summary && result && <p>{result.failures.length?result.disclosure:repeated?"All "+count+" simulations were completed successfully.":"The simulation was completed successfully."}</p>}
    </section>
    {summary && result ? <>
      <section><h2>Strategy performance</h2>
        <p>Realized reward counts the mineral contained in the extracted rock, before processing. Pseudo-regret measures the expected grams forgone compared with the best feasible allocation. Lower regret is better.</p>
        <Table label="Observed outcomes" heads={repeated?["Strategy","Mean reward (g)","Mean pseudo-regret (g)","SD of "+metrics[metric]+" (g)","SE of mean (g)","Runs"]:["Strategy","Realized reward (g)","Pseudo-regret (g)"]}
          rows={STRATEGIES.map(k=>[names[k],grams(summary[k].realizedReward.mean),grams(summary[k].pseudoRegret.mean),
            ...(repeated?[fmt(summary[k][metric].sampleSD),fmt(summary[k][metric].estimatedSE),count]:[])])}/>
        <p className="note">Values are rounded to two decimals for reward and regret. Rankings use the unrounded values.</p>
      </section>
      <section><h2>What do the results tell us?</h2>
        <p>{leaders.map(k=>names[k]).join(", ")} {leaders.length>1?"shared":"recorded"} the {lower?"lowest":"highest"} {repeated?"mean ":""}{metrics[metric].toLowerCase()} here at {grams(best)} g.</p>
        <p>{focus.spread>0?<>{focus.more} took {fmt(focus.high)} loads from {focus.block.name}{repeated?" on average":""}, compared with {fmt(focus.low)} for {focus.less}.
          Different choices change the evidence available later. The observed grades also vary, so the largest reward need not coincide with the smallest regret.</>:
          "The strategies allocated the same number of loads per block on this measure. Equal totals alone do not tell you in which order they chose the blocks."}</p>
        <p>Return to Execute. {story.watch}</p>
      </section>
      <section><h2>How reliable are these results?</h2>
        {repeated?<><Uncertainty count={count}/><p>In Execute, compare two strategies to see the paired standard error. It uses their differences within each run. These estimates describe this scenario and cannot establish a universal ranking.</p></>:
          <p>One run gives one sequence of grades and decisions. Repeat across different draws to see how consistently the strategies perform. Replaying the same seed reproduces this example.</p>}
      </section>
      <section><h2>What would happen if…?</h2><p className="lead">{story.reflection}</p>
        <div className="row"><button onClick={repeat}>Repeat with the same settings</button>
          <button className="primary" onClick={customize}>Customize this scenario</button></div>
        {!repeated && <p>To explore variation, increase Simulations in Configure before running again.</p>}
      </section>
    </>:<section><h2>Comparison unavailable</h2><p>No complete set of outcomes is available. The prediction cannot be assessed. Return to Execute to inspect progress or failure details.</p>
      <button onClick={customize}>Customize this scenario</button></section>}
  </article>
}

function Comparison({result,candidate,reference}:{result:ExperimentResult,candidate:StrategyId,reference:StrategyId}) {
  const a=result.summaries![reference], b=result.summaries![candidate]
  const title=[names[reference],names[candidate]]
  const blocks=result.metadata.snapshot.config.blocks
  // All paired summaries use the successful rows from this same execution.
  // Neither endpoint rounding nor a subtraction of SEs enters the calculation.
  let pair
  try { pair=compareStrategies(result,candidate,reference) }
  catch {return <p className="error">The differences exceed the numerical range. Review the original grades and tonnage in the executed settings.</p>}
  const reward=pair.realizedRewardDifference
  const differences=[reward,pair.expectedRewardDifference,pair.regretReduction]
  const shifts=b.allocations.map((row,i)=>row.meanOperations-a.allocations[i].meanOperations)
  const largest=shifts.reduce((i,x,j)=>Math.abs(x)>Math.abs(shifts[i])?j:i,0)
  const movement=shifts[largest]
  const count=result.replications.length
  const signed=(x:number)=>x===0?"0.00":Math.abs(x)<.005?(x>0?"+<0.005":"−<0.005"):(x>0?"+":"")+grams(x)
  const fields=Object.keys(metrics) as (keyof typeof metrics)[]
  return <div className="compare">
    <h3>Performance comparison</h3>
    <p>Means across {count} successful {count===1?"pair":"pairs"}. Positive improvement favours {names[candidate]}.</p>
    <Table label="Performance comparison" heads={["Metric",...title,"Improvement"]} rows={[
      ...fields.map((key,i)=>[metrics[key]+" (g)",grams(a[key].mean),grams(b[key].mean),signed(differences[i].mean)]),
      ["Estimation RMSE (g/t)",fmt(a.rmse?.mean),fmt(b.rmse?.mean),a.rmse&&b.rmse?fmt(a.rmse.mean-b.rmse.mean):"Unavailable"]
    ]}/>
    <h3>Where the loads came from</h3>
    <p>Changes in allocation describe different choices. Taking more from a block is not necessarily better.</p>
    <Table label="Allocation differences" heads={["Mean by block",...title,"Change"]} rows={blocks.flatMap((block,i)=>{
      const x=a.allocations[i],y=b.allocations[i]
      const share=(n:number)=>100*n/a.meanOperations
      return [
        [block.name+" · loads",grams(x.meanOperations),grams(y.meanOperations),signed(shifts[i])],
        [block.name+" · tonnes",grams(x.meanTonnes),grams(y.meanTonnes),signed(y.meanTonnes-x.meanTonnes)],
        [block.name+" · share",grams(share(x.meanOperations))+"%",grams(share(y.meanOperations))+"%",signed(share(shifts[i]))+" pp"]
      ]
    })}/>
    <h3>Statistical comparison</h3>
    <Table label="Paired differences" heads={["Improvement (g)","Mean","SD of differences","Paired SE"]}
      rows={differences.map((d,i)=>[i===2?"Regret reduction":metrics[fields[i]],signed(d.mean),fmt(d.sampleSD),fmt(d.estimatedSE)])}/>
    <h3>What changed between the strategies?</h3>
    <p>{names[candidate]} {reward.mean===0?"matched the average realized reward of": "averaged "+grams(Math.abs(reward.mean))+" g "+(reward.mean>0?"more":"less")+" contained mineral per simulation than"} {names[reference]}.
      {reward.estimatedSE===null?" One pair cannot tell us how variable that difference is.":" The paired standard error of this difference was "+fmt(reward.estimatedSE)+" g."}</p>
    <p>{movement===0?"The mean allocation was the same across all blocks.":names[candidate]+" took "+fmt(Math.abs(movement))+(movement>0?" more":" fewer")+" loads on average from "+blocks[largest].name+"."} The allocation alone cannot explain the full reward difference. These comparisons describe this experiment.</p>
    <details><summary>How are these differences calculated?</summary>
      <p>For each run subtract reference from candidate for rewards. Reverse the order for regret and estimation error because smaller is better. Allocation uses candidate minus reference. A change in share is in percentage points (pp), so moving from 20% to 25% adds 5 pp.</p>
      <p>Average the paired differences. Their sample SD describes how they vary between runs. Divide that SD by the square root of the number of successful pairs to obtain the paired SE. This keeps the shared observations in the comparison. At least two pairs are required to estimate uncertainty.</p>
    </details>
  </div>
}
