import { Briefing } from "./Briefing.tsx"
import { useState } from "react"
import { initializeMixtureBelief, initializeStandardBelief } from "./simulation/posterior.ts"
import { STRATEGIES } from "./simulation/campaign.ts"
import { newExperimentId } from "./simulation/identities.ts"
import { fmt, names } from "./labels.ts"
import { Density, Table } from "./Figures.tsx"
import { defaults, presets, blockDraft, changes, blockPath, truthPath, inspect, numeric } from "./scenarios.ts"
import type { Draft, Prediction } from "./scenarios.ts"

export function Settings({draft}:{draft:Draft}) {
  const {prepared}=inspect(draft)
  return <><p>{presets[draft.origin]?.name ?? "Custom"} · {draft.budget} operations · {draft.tonnes} t each · Seed <code>{draft.seed}</code> · {draft.replications} simulation(s) · {draft.matched?"Normal spread matched to the mixture":"Normal spread entered separately"}</p>
    {prepared.valid && <Table label="Scenario inputs" heads={["Block","Truth g/t","Prior g/t","Normal variance","Noise variance","Capacity","Hypotheses (weight × variance)"]}
      rows={prepared.config.blocks.map(b=>[b.name,fmt(prepared.truth.trueMeanByBlock[b.id]),fmt(b.priorMeanGradeBelief.mean),
        fmt(b.priorMeanGradeBelief.variance),fmt(b.observationVariance),b.extractionCapacity,
        b.hypotheses.map(h=>h.name+" "+fmt(h.weight)+" × "+fmt(h.variance)).join(", ")])}/>}</>
}

function Readiness({status}:{status:string}) {
  return <span className={status==="Ready"?"ready":"needsInput"}>{status}</span>
}

type Props = {draft:Draft, edit:(d:Draft)=>void, predict:()=>void, start:(d:Draft)=>void}
export function Configure({draft,edit,predict,start}:Props) {
  const [index,select]=useState(0)
  const i=Math.min(index,draft.blocks.length-1)
  const b=draft.blocks[i]
  const path=blockPath(i)
  const {prepared,statuses,owner}=inspect(draft)
  const {errors,warnings}=prepared
  const changesMade=changes(draft)

  const mutate=(fn:(d:Draft,b:typeof draft.blocks[number])=>void)=>{
    const copy=structuredClone(draft)
    fn(copy,copy.blocks[i])
    edit(copy)
  }
  function replace(origin:number) {
    if (changesMade.length && !confirm("Replace the edited draft with original values? Your last result will remain available.")) return
    edit(defaults(origin))
    select(0)
  }
  function jump(field:string) {
    const block=owner(field)
    if (block>=0) select(block)
    requestAnimationFrame(()=>{
      const input=document.getElementById(field)
      const group=input?.closest("details")
      if(group) group.open=true
      input?.focus()
    })
  }
  function field(label:string,id:string,value:string,change:(x:string)=>void) {
    const issues=errors.filter(e=>e.field===id)
    return <label>{label}<input id={id} value={value} aria-invalid={!!issues.length}
      onChange={e=>change(e.target.value)}/>
      {issues.map((e,j)=><span key={j} className="error">Error · {e.message}</span>)}</label>
  }
  const variance="variance (g/t)²"
  const ready=prepared.valid?prepared.config.blocks[i]:null
  const q=numeric(draft.tonnes)
  // Capacity is calculated separately for each block. A partial load
  // cannot be pooled with the remainder of a different block.
  const capacity=prepared.valid?prepared.config.totalExtractionCapacity:0
  const available=prepared.valid?prepared.config.blocks.reduce((sum,b)=>sum+b.reserveTonnes,0):0
  const residual=available-capacity*q
  const planned=prepared.valid?Math.min(capacity,prepared.config.operationBudget):0
  return <>
    <h1>Configure an experiment</h1>
    <div className="row scenarioActions">
      <select aria-label="Simulated scenario" value={draft.origin} onChange={e=>replace(Number(e.target.value))}>
        {presets.map((p,i)=><option key={i} value={i}>{p.name}</option>)}<option value={-1}>Custom</option>
      </select>
      <button onClick={()=>replace(draft.origin)}>Restore original defaults</button>
      <button onClick={()=>jump(path+".name")}>Customize scenario</button>
      <button className="primary" disabled={!prepared.valid} onClick={()=>start(draft)}>Run experiment →</button>
    </div>
    <Briefing draft={draft}/>
    <details><summary>Original scenario settings</summary><Settings draft={defaults(draft.origin)}/></details>
    <h2>Plan the extractions</h2>
    <div className="fields">
      {field("Operation budget (1–1,000)","config.operationBudget",draft.budget,x=>edit({...draft,budget:x}))}
      {field("Tonnes per operation","config.tonnesPerOperation",draft.tonnes,x=>edit({...draft,tonnes:x}))}
      {field("Random seed","settings.seed",draft.seed,x=>edit({...draft,seed:x}))}
      {field("Simulations (1–1,000)","settings.replications",draft.replications,x=>edit({...draft,replications:x}))}
    </div>
    <p className="note">The operation budget limits how many loads each strategy can take. Larger loads use reserves faster. Use whole tonnes, up to 100,000 per operation and 1,000,000 per block. One simulation gives recorded playback. More than one gives paired comparisons.</p>
    <details><summary>How do I reproduce a run?</summary><p>A random seed allows you to reproduce an experiment. Keeping the same seed and configuration produces the same simulation results. Change the seed to explore a different realization of the same scenario.</p>
      <p>Use a whole number from 0 to 4,294,967,295. To compare one change, keep the same blocks in the same order. Recreating a block can change the random draws even if you reuse its name.</p></details>
    <label className="follow"><input type="checkbox" checked={draft.matched} onChange={e=>edit({...draft,matched:e.target.checked})}/>Give the Normal model the same starting mean and variance as the mixture</label>
    <p className="note">Use this to compare different belief shapes with the same starting spread. Greedy and Standard TS use a single bell curve. Random tracks that curve without using it to choose. Your original variance is kept.</p>
    <div className="panel" id="config.blocks" tabIndex={-1}>
      <strong aria-live="polite">{statuses.filter(s=>s==="Ready").length} of {statuses.length} blocks ready · {errors.length} errors · {warnings.length} warnings</strong>
      {prepared.valid && <div className="capacity">
        <p>The blocks hold <strong>{fmt(available)} tonnes</strong> of rock. At {fmt(q)} tonnes per extraction, there is enough for <strong>{fmt(capacity)} full {capacity===1?"extraction":"extractions"}</strong> ({fmt(capacity*q)} tonnes).</p>
        {residual>0 && <p>{fmt(residual)} tonnes cannot be extracted because the rock left in each block must be enough for a full load. Leftovers from different blocks cannot be combined.</p>}
        <p>With a limit of {draft.budget} {prepared.config.operationBudget===1?"operation":"operations"}, each strategy can extract <strong>{fmt(planned*q)} tonnes in {fmt(planned)} {planned===1?"operation":"operations"}</strong> per simulation. Each strategy starts with its own copy of the same reserves.</p>
      </div>}
      {errors.map((e,j)=><div key={j}><button className="error link" onClick={()=>jump(e.field)}>{draft.blocks[owner(e.field)]?.name} {e.message}</button></div>)}
      {warnings.map((e,j)=><p className="warning" key={j}>Warning · {draft.blocks[owner(e.field)]?.name} {e.message.replace("Signed grades are allowed in this laboratory.","The Normal model allows negative grades. These are mathematical outcomes, not physical mineral content.")}
        {e.field.endsWith("hypotheses") && " Hierarchical TS then follows a Normal model. Other priors and independent draws can still differ."}</p>)}
    </div>
    <div className="inspector"><aside className="blocks"><h2>Mining blocks</h2>
      {draft.blocks.map((block,j)=><button key={block.id} aria-pressed={j===i} onClick={()=>select(j)}>
        {j+1}. {block.name || "Unnamed"}<br/><Readiness status={statuses[j]}/></button>)}
      <button disabled={draft.blocks.length>=20} onClick={()=>{
        const next=blockDraft(newExperimentId(),"Block "+(draft.blocks.length+1))
        mutate(d=>d.blocks.push(next))
        select(draft.blocks.length)
      }}>+ Add block</button>
      <p className="note">Up to 20 blocks. Select a block to edit its estimates. Renaming it preserves the simulated draws.</p>
    </aside>
    <div><div className="between"><h2>{b.name || "Unnamed block"}</h2>
      <button disabled={draft.blocks.length===1} onClick={()=>{if(confirm("Remove this block from the draft?")) mutate(d=>d.blocks.splice(i,1))}}>Remove block</button></div>
      <h3>Ore and measurements</h3>
      <div className="fields">
        {field("Block name",path+".name",b.name,x=>mutate((_,b)=>b.name=x))}
        {field("Reserve (t)",path+".reserveTonnes",b.reserve,x=>mutate((_,b)=>b.reserve=x))}
        {field("Observation "+variance,path+".observationVariance",b.noise,x=>mutate((_,b)=>b.noise=x))}
      </div>
      <p>Reserve is the available rock in tonnes. Observation variance describes how much the average grade varies between loads. Higher values make a single observation less informative.</p>
      <details><summary>Reveal or edit the simulated true mean</summary>
        <p>This reveals information hidden from the strategies. It determines the centre of the simulated grades and the benchmark used to evaluate decisions.</p>
        {field("True mean grade (g/t)",truthPath(b.id),b.truth,x=>mutate((_,b)=>b.truth=x))}
      </details>
      <h3>Geological beliefs</h3>
      <div className="fields">
        {field("Shared prior mean (g/t)",path+".priorMeanGradeBelief.mean",b.mean,x=>mutate((_,b)=>b.mean=x))}
        {field("Normal prior "+variance,path+".priorMeanGradeBelief.variance",b.variance,x=>mutate((_,b)=>b.variance=x))}
      </div>
      <p>The prior mean is the survey estimate shared by all hypotheses. Prior variance describes uncertainty in that estimate. A larger value lets new evidence move the estimate further. SD is its square root in g/t. Enter all variances from 10⁻¹² to 10¹² (g/t)² inclusive.</p>
      <details open key={b.id}><summary>Reliability hypotheses · {b.hypotheses.length}</summary>
      <p>Give each explanation of survey reliability a name. Its weight is its starting probability. Smaller variance means greater confidence in the estimate. Hierarchical TS updates these probabilities with each new load from this block.</p>
      {b.hypotheses.map((h,j)=>{
        const p=path+".hypotheses["+j+"]"
        return <div className="row" key={h.id}>
          {field("Name",p+".name",h.name,x=>mutate((_,b)=>b.hypotheses[j].name=x))}
          {field("Weight",p+".weight",h.weight,x=>mutate((_,b)=>b.hypotheses[j].weight=x))}
          {field("Variance (g/t)²",p+".variance",h.variance,x=>mutate((_,b)=>b.hypotheses[j].variance=x))}
          <button aria-label={"Remove hypothesis "+(j+1)} disabled={b.hypotheses.length===1} onClick={()=>mutate((_,b)=>b.hypotheses.splice(j,1))}>Remove</button>
        </div>
      })}
      <p id={path+".hypotheses"} tabIndex={-1}>Weight sum {b.hypotheses.every(h=>Number.isFinite(numeric(h.weight)))?fmt(b.hypotheses.reduce((s,h)=>s+numeric(h.weight),0)):"incomplete"} · {b.hypotheses.filter(h=>numeric(h.weight)>0).length} active. Use nonnegative weights summing to 1 within 10⁻¹⁰. Zero stays inactive.</p>
      <button disabled={b.hypotheses.length>=10} onClick={()=>mutate((_,b)=>b.hypotheses.push({id:newExperimentId(),name:"Alternative",weight:"0",variance:"1"}))}>+ Add hypothesis</button></details>
      {ready && <><h3 style={{marginTop:24}}>Effective Normal variance · {fmt(ready.priorMeanGradeBelief.variance)} (g/t)²</h3>
        <Density a={initializeStandardBelief(ready)} b={initializeMixtureBelief(ready)}/></>}
    </div></div>
    <h2>Compare blocks</h2>
    <Table label="Block readiness" heads={["Block","State","Full extractions","Leftover tonnes","Prior g/t","Effective variance"]}
      rows={draft.blocks.map((b,j)=>{
        const r=numeric(b.reserve),valid=Number.isSafeInteger(q)&&q>0&&Number.isSafeInteger(r)&&r>=0
        return [<button className="link" onClick={()=>jump(blockPath(j)+".name")}>{j+1}. {b.name}</button>,
          <Readiness status={statuses[j]}/>,valid?Math.floor(r/q):"—",valid?r%q:"—",b.mean,prepared.valid?fmt(prepared.config.blocks[j].priorMeanGradeBelief.variance):"—"]
      })}/>
    <div className="row"><button className="primary" onClick={()=>errors.length?jump(errors[0].field):predict()}>{errors.length?"Review first error":"Continue to prediction →"}</button>
      <button disabled={!prepared.valid} onClick={()=>start(draft)}>Run without prediction</button></div>
  </>
}

export function Predict({draft,value,change,start,guided=false}:{guided?:boolean,draft:Draft,value:Prediction,change:(p:Prediction)=>void,start:(p?:Prediction)=>void}) {
  const confidence=numeric(value.confidence)
  const valid=!!value.strategy && !!value.metric && confidence>=0 && confidence<=100 && !!value.rationale.trim()
  return <div className="reading prediction">{guided?<h2>What do you expect?</h2>:<><h1>What do you expect?</h1><Briefing draft={draft} expanded/></>}
    {!guided && <p>Record a prediction before seeing results, or skip this exercise. Changing the draft clears this prediction. Edit seed and simulation count in Configure.</p>}
    <p>Will you favour the most mineral in the extracted rock, or the smallest expected shortfall from a fully informed plan? Think about how many turns you can afford to spend learning.</p>
    <div className="fields">
      <label>Metric<select value={value.metric} onChange={e=>change({...value,metric:e.target.value as Prediction["metric"]})}>
        <option value="">Choose a metric</option><option value="realizedReward">Highest realized reward</option><option value="pseudoRegret">Lowest pseudo-regret</option></select></label>
      <label>Expected strategy<select value={value.strategy} onChange={e=>change({...value,strategy:e.target.value as Prediction["strategy"]})}>
        <option value="">Choose a strategy</option>{STRATEGIES.map(id=><option value={id} key={id}>{names[id]}</option>)}</select></label>
      <label>Confidence (0–100%)<input value={value.confidence} onChange={e=>change({...value,confidence:e.target.value})}/></label>
    </div>
    <label>Which features of the survey or reserves led to your prediction?<textarea rows={4} value={value.rationale} onChange={e=>change({...value,rationale:e.target.value})}/></label>
    <p className="note">Complete all four fields to record a prediction. For repeats, predict the mean outcome.</p>
    <div className="row"><button className="primary" disabled={!valid} onClick={()=>start(value)}>Record and run</button>
      <button onClick={()=>start()}>Skip and run</button></div></div>
}
