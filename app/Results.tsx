import { rewards, RewardExplanation } from "./Rewards.tsx"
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

const metrics={realizedReward:"Realized reward",expectedAllocationReward:"Expected reward",pseudoRegret:"Pseudo-regret"}
const metricLabels={...metrics,realizedReward:rewards.realizedReward,expectedAllocationReward:rewards.expectedAllocationReward}
function stats(s:ScalarSummary|null,grade=false) { return [grade?fmt(s?.mean):grams(s?.mean),fmt(s?.sampleSD),fmt(s?.estimatedSE)] }

export function Diagnostics({items}:{items:readonly Diagnostic[]}) {
  const [limit,more]=useState(5)
  if(!items.length) return null
  return <section><h2>Failure diagnostics</h2><p>Open a failed run to find the last valid step and the settings to check. If any strategy fails, that run is excluded for all four strategies.</p>{items.slice(0,limit).map((f,i)=><details key={i}>
    <summary className="error">{f.replicationIndex===undefined?"Experiment":"Simulation "+(f.replicationIndex+1)} · {f.stage} · {f.code}</summary><div className="annotation">
    <p>{f.quantity}</p><p>{f.code==="summary"?"Check for extremely large outcomes. Their average or spread may be too large to calculate reliably.":
      f.code==="evidence"?"Check the gap between the survey estimate and the true average, then review how much variation you allowed in the survey and observed grades.":f.suggestion}</p>
    {f.strategyId && <p>{names[f.strategyId]} · Attempted operation {f.operationNumber} · Last valid operation {f.lastSuccessfulOperation}</p>}
    {f.blockId && <p>{f.blockName} ({f.blockId}) · Observation variance {fmt(f.observationVariance)} (g/t)²</p>}
    {f.hypothesisId && <p>{f.hypothesisName} ({f.hypothesisId}) · Hypothesis variance {fmt(f.hypothesisVariance)} (g/t)²</p>}
    {f.observationIndex!==undefined && <p>Observation index {f.observationIndex}</p>}
    {Object.entries(f.values??{}).map(([k,v])=><div key={k}><code>{k} = {String(v)}</code></div>)}
    <p>Cause · {String(f.cause)}</p>
    <code>{[f.experimentId,f.simulationId,f.campaignId].filter(Boolean).join(" / ")}</code>
  </div></details>)}{items.length>limit && <button onClick={()=>more(limit+10)}>Show more failures ({items.length-limit} remaining)</button>}</section>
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
    lines.push({name:rewards.oracle,style:4,values:xs.map(t=>oracle.optimalPrefix(t).oracleExpectedReward)})
  }
  const headers=["Strategy","Mean","Sample SD","Estimated SE","n"]
  function swap() { setReference(candidate);setCandidate(reference) }
  return <>
    <h2>Paired simulations</h2>
    <p>Each block offers the same sequence of grades to all four strategies. Their choices determine which grades they see. Each line averages cumulative grams across all blocks over the same successful runs.</p>
    <div className="switches">{(Object.keys(metrics) as (keyof typeof metrics)[]).map(k=>
      <button aria-pressed={k===metric} key={k} onClick={()=>pick(k)}>{metricLabels[k]}</button>)}</div>
    <p>{metric==="realizedReward"?"Realized reward adds up the mineral contained in the rock taken, before any processing. For each operation, multiply tonnes extracted by measured grade.":
      metric==="expectedAllocationReward"?"Expected reward uses each block’s true average grade for the tonnes taken there. Oracle reward (O) shows the best expected total possible under the same limits.":
      "Pseudo-regret measures expected grams forgone compared with the best plan that knows the true average grades. Smaller values mean the choices came closer to that plan."}</p>
    <Table label={metrics[metric]+" in grams"} heads={headers} rows={STRATEGIES.map(id=>[names[id],...stats(summaries[id][metric]),summaries[id].count])}/>
    <Uncertainty count={result.replications.length}/>
    <Plot title={"Mean "+metrics[metric].toLowerCase()+" (g)"} xs={xs} series={lines}/>
    <RewardExplanation/>
    <details><summary>Allocation by block · mean operations and tonnes</summary><div className="annotation">
      <Table label="Mean allocation" heads={["Strategy","Block","Operations","Tonnes"]}
        rows={STRATEGIES.flatMap(id=>summaries[id].allocations.map((a,i)=>[names[id],config.blocks[i].name,fmt(a.meanOperations),fmt(a.meanTonnes)]))}/>
    </div></details>
    <details><summary>Learning · final RMSE (g/t)</summary><div className="annotation">
      <Table label="Final root mean square error" heads={headers} rows={STRATEGIES.map(id=>[names[id],...stats(summaries[id].rmse,true),summaries[id].count])}/>
      <p>Root mean square error (RMSE) combines the final errors in estimated average grade across all blocks, giving large errors more influence. The table averages one RMSE per successful simulation. Lower error need not mean higher reward. If an error cannot be represented, the summary for that strategy is unavailable.</p>
    </div></details>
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
  return <>
    {count<2 && <p className="warning">Only one run succeeded. At least two successful runs are needed to estimate SD, SE and paired SE.</p>}
    <details><summary>How to read SD and SE</summary><div className="annotation"><p>Sample standard deviation (SD) describes how much individual results vary across the successful runs. Standard error (SE) estimates how much their mean would vary if you repeated the experiment with fresh draws. It is the sample SD divided by the square root of the number of successful runs. With few runs these estimates can be unstable.</p></div></details></>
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
    const operationCounts=STRATEGIES.map(key=>summary?.[key].allocations[i].meanOperations??0)
    const high=Math.max(...operationCounts),low=Math.min(...operationCounts)
    return {block,high,low,spread:high-low,more:names[STRATEGIES[operationCounts.indexOf(high)]],less:names[STRATEGIES[operationCounts.indexOf(low)]]}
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
      <details><summary>Reproduce the experiment</summary><div className="annotation">Random seed {draft.seed}. Requested simulations {draft.replications}. The single bell curve (Normal model) used {draft.matched?"the mixture’s starting variance":"the separately entered variance"}. Open Execute for the full settings. Rebuilding a custom scenario after reloading may assign new identifiers to added blocks and change the results, even with the same visible settings and seed.</div></details>
      {summary && result && <p>{result.failures.length?result.disclosure:repeated?"All "+count+" simulations were completed successfully.":"The simulation was completed successfully."}</p>}
    </section>
    {summary && result ? <>
      <section><h2>Strategy performance</h2>
        <p>Each strategy’s totals include all blocks.{repeated && " Entries summarize the same successful simulations."} Realized reward measures contained mineral. Lower pseudo-regret means fewer expected grams forgone.</p>
        <Table label="Observed outcomes" heads={repeated?["Strategy","Mean realized reward (R), g","Mean pseudo-regret (g)","SD of "+metrics[metric].toLowerCase()+" (g)","SE of mean (g)","Runs"]:["Strategy",rewards.realizedReward+", g","Pseudo-regret (g)"]}
          rows={STRATEGIES.map(k=>[names[k],grams(summary[k].realizedReward.mean),grams(summary[k].pseudoRegret.mean),
            ...(repeated?[fmt(summary[k][metric].sampleSD),fmt(summary[k][metric].estimatedSE),count]:[])])}/>
        <RewardExplanation>
          <p>Reward and regret are shown to two decimals. Rankings use unrounded values.{repeated && " SD and SE refer to "+metrics[metric].toLowerCase()+"."}</p>
        </RewardExplanation>
      </section>
      <section><h2>What do the results tell us?</h2>
        <p>{leaders.map(k=>names[k]).join(", ")} {leaders.length>1?"shared":"recorded"} the {lower?"lowest":"highest"} {repeated?"mean ":""}{metrics[metric].toLowerCase()} here at {grams(best)} g.</p>
        <p>{focus.spread>0?<>{focus.more} completed {fmt(focus.high)} {focus.high===1?"operation":"operations"} in {focus.block.name}{repeated?" on average":""}, compared with {fmt(focus.low)} for {focus.less}.
          Each strategy saw grades only where it dug. A particularly high measured grade can raise reward even when another plan had a higher expected total.</>:
          (repeated?"For each block, the strategies completed the same number of operations on average. Individual runs can still differ.":"For each block, all four strategies completed the same number of operations. They may have visited blocks in different orders.")}</p>
        <p>{repeated?"In Execute, compare mean operations per block with mean reward and pseudo-regret. Averages do not show the order of choices in any one run.":<>Return to Execute. {story.watch}</>}</p>
      </section>
      <section><h2>How reliable are these results?</h2>
        {repeated?<><p>These results apply to this scenario. A different survey or operation budget could change the ranking.</p>
          <Uncertainty count={count}/>
          <details><summary>Comparing two strategies in Execute</summary><div className="annotation"><p>The paired standard error estimates uncertainty in their mean difference using the gap within each run. It accounts for the shared sequence of grades available to both strategies.</p></div></details></>:
          <p>One run shows only one sequence of grades and choices. A strategy that led here may perform differently on another sequence.</p>}
      </section>
      <section><h2>Explore further</h2><p>{story.reflection}</p>
        <div className="row"><button onClick={repeat}>Repeat with the same settings</button>
          <button className="primary" onClick={customize}>Customize this scenario</button></div>
        <p>Repeating here preserves the seed, settings and internal block identifiers, so you get the same results. Change the random seed to try a new sequence of grades. More simulations help estimate average performance more reliably and show how much results vary across runs.</p>
      </section>
    </>:<section><h2>Comparison unavailable</h2><p>The strategies cannot be assessed without a complete set of results. Return to Execute to check whether the experiment was cancelled or a calculation failed.</p>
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
      ...fields.map((key,i)=>[metricLabels[key]+", g",grams(a[key].mean),grams(b[key].mean),signed(differences[i].mean)]),
      ["Estimation RMSE (g/t)",fmt(a.rmse?.mean),fmt(b.rmse?.mean),a.rmse&&b.rmse?fmt(a.rmse.mean-b.rmse.mean):"Unavailable"]
    ]}/>
    <h3>Operations and tonnes by block</h3>
    <p>Change compares the candidate with the reference. Share is the percentage of all operations carried out in that block. Its change is measured in percentage points (pp).</p>
    <Table label="Allocation differences" heads={["Mean by block",...title,"Change"]} rows={blocks.flatMap((block,i)=>{
      const x=a.allocations[i],y=b.allocations[i]
      const share=(n:number)=>100*n/a.meanOperations
      return [
        [block.name+" · operations",grams(x.meanOperations),grams(y.meanOperations),signed(shifts[i])],
        [block.name+" · tonnes",grams(x.meanTonnes),grams(y.meanTonnes),signed(y.meanTonnes-x.meanTonnes)],
        [block.name+" · share",grams(share(x.meanOperations))+"%",grams(share(y.meanOperations))+"%",signed(share(shifts[i]))+" pp"]
      ]
    })}/>
    <h3>Statistical comparison</h3><p>Each pair compares the two strategies in the same run. Paired SE estimates uncertainty in their mean difference.</p>
    <Table label="Paired differences" heads={["Improvement (g)","Mean","SD of differences","Paired SE"]}
      rows={differences.map((d,i)=>[i===2?"Regret reduction":metricLabels[fields[i]],signed(d.mean),fmt(d.sampleSD),fmt(d.estimatedSE)])}/>
    <h3>What changed between the strategies?</h3>
    <p>{names[candidate]} {reward.mean===0?"matched the average realized reward of": "averaged "+(Math.abs(reward.mean)<.005?"less than 0.005":grams(Math.abs(reward.mean)))+" g "+(reward.mean>0?"more":"less")+" in realized reward per simulation than"} {names[reference]}.
      {reward.estimatedSE===null?" One pair cannot tell us how variable that difference is.":" The paired standard error of this difference was "+fmt(reward.estimatedSE)+" g."}</p>
    <p>{movement===0?"Both strategies averaged the same number of operations in each block.":names[candidate]+" completed "+fmt(Math.abs(movement))+(movement>0?" more":" fewer")+(Math.abs(movement)===1?" operation":" operations")+" on average in "+blocks[largest].name+"."} The measured grades also matter. These results apply to this experiment.</p>
    <details><summary>How are these differences calculated?</summary><div className="annotation">
      <p>Within each run, subtract reference from candidate for rewards and candidate from reference for pseudo-regret. For estimation error, subtract the candidate’s mean RMSE from the reference’s. Lower regret and error are better. Allocation uses candidate minus reference. A change from 20% to 25% adds 5 percentage points.</p>
      <p>For reward and regret, average the paired differences. Their sample SD describes how they vary between runs. Divide that SD by the square root of the number of successful pairs to obtain the paired SE. This keeps the shared observations in the comparison. At least two pairs are required to estimate uncertainty.</p>
    </div></details>
  </div>
}
