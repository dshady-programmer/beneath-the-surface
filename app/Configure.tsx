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
  return <><p>{presets[draft.origin]?.name ?? "Custom"} · {draft.budget} operations · {draft.tonnes} t each · Seed <code>{draft.seed}</code> · {draft.replications} {numeric(draft.replications)===1?"simulation":"simulations"} · {draft.matched?"Normal spread matched to the mixture":"Normal spread entered separately"}</p>
    {prepared.valid && <p>Observed grades vary around the true mean, which is hidden from all four strategies. The survey mean is the starting estimate. Variances are in (g/t)².</p>}
    {prepared.valid && <Table label="Scenario inputs" heads={["Block","True mean (g/t)","Survey mean (g/t)","Normal prior variance","Observation variance","Maximum operations","Reliability hypotheses"]}
      rows={prepared.config.blocks.map(b=>[b.name,fmt(prepared.truth.trueMeanByBlock[b.id]),fmt(b.priorMeanGradeBelief.mean),
        fmt(b.priorMeanGradeBelief.variance),fmt(b.observationVariance),b.extractionCapacity,
        b.hypotheses.map(h=>h.name+" (weight "+fmt(h.weight)+", variance "+fmt(h.variance)+")").join(", ")])}/>}</>
}

// Keep the validator’s bounds, field targets and original diagnostic data intact.
function inputHelp(message:string) {
  return message
    .replace("Enter a nonblank display name.", "Enter a name that contains more than spaces.")
    .replace("Enter variance in (g/t)^2", "Enter a variance in (g/t)²")
    .replace("Use a positive finite variance with finite precision.", "Use a positive variance within the limits above.")
    .replace("Enter a finite mean.", "Enter the survey’s estimate in grams per tonne.")
    .replace("Supply a finite true mean for this block.", "Enter a number for this block’s true average grade in g/t.")
    .replace("Enter a finite nonnegative weight.", "Enter a number between 0 and 1 for this hypothesis.")
    .replace("Give at least one hypothesis positive weight.", "Give at least one hypothesis a weight greater than zero.")
    .replace("Adjust weights to sum to 1 within 1e-10.", "Adjust weights so their total is 1, allowing a rounding difference of 10⁻¹⁰.")
    .replace("Provide enough ore for at least one extraction.", "Increase one block’s reserve or reduce tonnes per operation so at least one operation is possible.")
    .replace("This block cannot supply one full operation.", "This block has too little rock for one operation and will be skipped.")
    .replace("Reserves will run out before the budget.", "Available rock supports fewer operations than the budget allows.")
    .replace("Reduce grade magnitude or tonnage to keep reward differences finite.", "The rewards are too large to compare. Reduce the size of the true mean grade or the tonnes per operation.")
    .replace("Predictive calculation exceeds numeric range. Rescale grades and variances.", "These grades are too far apart for a reliable calculation. Check the survey estimate, true mean and variances.")
    .replace("to shorten observation streams", "to generate fewer grade observations")
    .replace("Reduce replications or total extraction capacity", "Reduce the number of simulations or the available tonnes")
    .replace("Reduce the budget or replications to run fewer operations across all four campaigns", "Reduce the operation budget or number of simulations to run fewer operations across the four strategies")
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
  // Keep the validator's individual probabilities and block identities visible.
  // Only the explanation shared by all negative-grade warnings is grouped.
  const gradeWarnings=warnings.filter(issue=>issue.field.startsWith("truth.trueMeanByBlock["))
  const otherWarnings=warnings.filter(issue=>!gradeWarnings.includes(issue))

  const mutate=(fn:(d:Draft,b:typeof draft.blocks[number])=>void)=>{
    const copy=structuredClone(draft)
    fn(copy,copy.blocks[i])
    edit(copy)
  }
  function replace(origin:number) {
    if (changesMade.length && !confirm("Replace your edits with the starting settings for this scenario? This keeps your last result.")) return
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
      {issues.map((e,j)=><span key={j} className="error">Error · {inputHelp(e.message)}</span>)}</label>
  }
  const variance="variance (g/t)²"
  const ready=prepared.valid?prepared.config.blocks[i]:null
  const q=numeric(draft.tonnes)
  // Capacity is calculated separately for each block. Leftover rock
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
    <details><summary>Original scenario settings</summary><div className="annotation"><Settings draft={defaults(draft.origin)}/></div></details>
    <div className="planning">
    <h2>Plan the extractions</h2>
    <div className="fields">
      {field("Operation budget (1–1,000)","config.operationBudget",draft.budget,x=>edit({...draft,budget:x}))}
      {field("Tonnes per operation","config.tonnesPerOperation",draft.tonnes,x=>edit({...draft,tonnes:x}))}
      {field("Random seed","settings.seed",draft.seed,x=>edit({...draft,seed:x}))}
      {field("Simulations (1–1,000)","settings.replications",draft.replications,x=>edit({...draft,replications:x}))}
    </div>
    <p className="note">Each operation extracts a fixed number of tonnes from one block. Choose one simulation for playback or several to compare runs.</p>
    <details><summary>Tonnes per operation and capacity</summary><div className="annotation">
      <p>The budget limits how many operations each strategy can complete. Use whole tonnes, up to 100,000 per operation and 1,000,000 per block. Taking more tonnes per operation uses up reserves faster.</p>
      <p>Divide each block’s available tonnes by the tonnes per operation and round down. This gives the maximum operations that block supports before applying the budget. Leftovers from different blocks cannot be combined. Each strategy starts with its own copy of the same reserves.</p>
    </div></details>
    <details><summary>Random seed and reproducibility</summary><div className="annotation"><p>The seed and each block’s internal identifier determine which random draws generate its grades. Use a whole number from 0 to 4,294,967,295. Change it to try a different sequence.</p>
      <p>For an exact repeat, choose <strong>Rerun with the same settings</strong> in Execute. This keeps the seed, all settings, and the internal identifiers and order of the blocks.</p>
      <p>After reloading, manually rebuilding a custom scenario can give added blocks new identifiers. Results may differ even with identical visible settings and seed.</p></div></details>
    </div>
    <label className="follow"><input type="checkbox" checked={draft.matched} onChange={e=>edit({...draft,matched:e.target.checked})}/>Match the Normal model’s starting mean and variance to the mixture</label>
    <details><summary>How the two starting beliefs compare</summary><div className="annotation">
      <p>A single bell curve (Normal) describes uncertainty about a block’s average grade. A mixture combines curves for different levels of trust in the survey. Matching keeps the same starting average and spread so you can compare the shapes.</p>
      <p>Greedy and Standard Thompson sampling (TS) use the single curve. Hierarchical TS uses the mixture. Random tracks the single curve for display only. Clear the checkbox to use the variance you entered again.</p>
    </div></details>
    <div className="panel" id="config.blocks" tabIndex={-1}>
      <strong aria-live="polite">{statuses.filter(s=>s==="Ready").length} of {statuses.length} {statuses.length===1?"block":"blocks"} ready{errors.length>0 && <> · {errors.length} {errors.length===1?"error":"errors"}</>}{warnings.length>0 && <> · {warnings.length} {warnings.length===1?"warning":"warnings"}</>}</strong>
      {prepared.valid && <div className="capacity">
        <p>Available rock · <strong>{fmt(available)} {available===1?"tonne":"tonnes"}</strong> · {fmt(capacity)} possible {capacity===1?"operation":"operations"} at {fmt(q)} {q===1?"tonne":"tonnes"}</p>
        {residual>0 && <p>{fmt(residual)} {residual===1?"tonne":"tonnes"} cannot be extracted. The blocks can supply {fmt(capacity*q)} {capacity*q===1?"tonne":"tonnes"} in whole operations.</p>}
        <p>Per strategy · <strong>{fmt(planned*q)} {planned*q===1?"tonne":"tonnes"} in {fmt(planned)} {planned===1?"operation":"operations"}</strong> per simulation</p>
      </div>}
      {errors.map((e,j)=><div key={j}><button className="error link" onClick={()=>jump(e.field)}>{draft.blocks[owner(e.field)]?.name && draft.blocks[owner(e.field)].name+" · "}{inputHelp(e.message)}</button></div>)}
      {gradeWarnings.length>0 && <p className="warning">The Normal model allows negative grades. Real mineral concentrations cannot be negative.<br/>
        Estimated chance of a negative grade per operation · {gradeWarnings.map(issue=>{
          const index=owner(issue.field)
          const probability=issue.message.match(/[\d.]+%/)?.[0]
          return (index+1)+". "+(draft.blocks[index]?.name||"Unnamed")+" "+(probability??issue.message)
        }).join(" · ")}</p>}
      {otherWarnings.map((e,j)=><p className="warning" key={j}>Warning · {draft.blocks[owner(e.field)]?.name && draft.blocks[owner(e.field)].name+" · "}{inputHelp(e.message)}
        {e.field.endsWith("hypotheses") && " Hierarchical TS then uses one bell curve. Different starting beliefs or random draws can still lead to different choices."}</p>)}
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
      <h3>Rock and measurements</h3>
      <div className="fields">
        {field("Block name",path+".name",b.name,x=>mutate((_,b)=>b.name=x))}
        {field("Reserve (t)",path+".reserveTonnes",b.reserve,x=>mutate((_,b)=>b.reserve=x))}
        {field("Observation "+variance,path+".observationVariance",b.noise,x=>mutate((_,b)=>b.noise=x))}
      </div>
      <p className="note">Reserve is the available rock in tonnes (t). Observation variance measures how much grades vary between extractions.</p>
      <details><summary>How observed grades vary</summary><div className="annotation">
        <p>Grade is the concentration of valuable mineral in grams per tonne (g/t). Equal amounts of rock from this block can have different grades. More variation makes one measurement less informative about the block’s average.</p>
        <p>Enter variances from 10⁻¹² to 10¹² (g/t)² inclusive. The square root of variance is the standard deviation (SD), in g/t.</p>
      </div></details>
      <details><summary>Reveal or edit the simulated true mean</summary><div className="annotation">
        <p>The true mean is the fixed average around which observed grades vary. Changing it affects simulated grades and the benchmark for decisions. The strategies cannot see it.</p>
        {field("True mean grade (g/t)",truthPath(b.id),b.truth,x=>mutate((_,b)=>b.truth=x))}
      </div></details>
      <h3>Survey estimates</h3>
      <div className="fields">
        {field("Shared prior mean (g/t)",path+".priorMeanGradeBelief.mean",b.mean,x=>mutate((_,b)=>b.mean=x))}
        {field("Normal prior "+variance,path+".priorMeanGradeBelief.variance",b.variance,x=>mutate((_,b)=>b.variance=x))}
      </div>
      <p className="note">The prior mean is the survey’s estimate of average grade. Prior variance measures your uncertainty about that estimate.</p>
      <details><summary>How survey reliability and weights affect learning</summary><div className="annotation">
        <p>Each hypothesis starts at the same survey mean. A smaller variance expresses more trust in that estimate. A larger variance gives the next observation more influence.</p>
        <p>Hierarchical Thompson sampling updates these probabilities after each extraction from this block. Zero weight stays at zero. A rounding difference up to 10⁻¹⁰ is allowed in the total.</p>
      </div></details>
      <h3>Reliability hypotheses · {b.hypotheses.length}</h3>
      <p className="note">Each weight is the starting probability of one level of trust in the survey.</p>
      {b.hypotheses.map((h,j)=>{
        const p=path+".hypotheses["+j+"]"
        return <div className="row hypothesis" key={h.id}>
          {field("Name",p+".name",h.name,x=>mutate((_,b)=>b.hypotheses[j].name=x))}
          {field("Weight",p+".weight",h.weight,x=>mutate((_,b)=>b.hypotheses[j].weight=x))}
          {field("Variance (g/t)²",p+".variance",h.variance,x=>mutate((_,b)=>b.hypotheses[j].variance=x))}
          <button aria-label={"Remove hypothesis "+(j+1)} disabled={b.hypotheses.length===1} onClick={()=>mutate((_,b)=>b.hypotheses.splice(j,1))}>Remove</button>
        </div>
      })}
      <p id={path+".hypotheses"} tabIndex={-1}>Weight sum {b.hypotheses.every(h=>Number.isFinite(numeric(h.weight)))?fmt(b.hypotheses.reduce((s,h)=>s+numeric(h.weight),0)):"incomplete"} · {b.hypotheses.filter(h=>numeric(h.weight)>0).length} active. Weights must be zero or more and add to 1.</p>
      <button disabled={b.hypotheses.length>=10} onClick={()=>mutate((_,b)=>b.hypotheses.push({id:newExperimentId(),name:"Alternative",weight:"0",variance:"1"}))}>+ Add hypothesis</button>
      {ready && <><h3 style={{marginTop:24}}>Effective Normal variance · {fmt(ready.priorMeanGradeBelief.variance)} (g/t)²</h3>
        <Density a={initializeStandardBelief(ready)} b={initializeMixtureBelief(ready)}/></>}
    </div></div>
    <h2>Compare blocks</h2>
    <Table label="Block readiness" heads={["Block","State","Maximum operations","Leftover tonnes","Prior g/t","Effective variance"]}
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
  return <div className="reading prediction">{guided?<h2>Make your prediction</h2>:<><h1>Make your prediction</h1><Briefing draft={draft} expanded/></>}
    {!guided && <p>Record a prediction before seeing results, or skip this exercise. Changing the draft clears this prediction. Edit seed and simulation count in Configure.</p>}
    <p>Choose realized reward for the most mineral in the rock before processing, or pseudo-regret for the fewest expected grams forgone.</p>
    <details><summary>What makes a good decision?</summary><div className="annotation">
      <p>One unusually high grade can raise reward by chance. Pseudo-regret compares the expected mineral total from a strategy’s choices with the best plan from someone who knows the true average grades and faces the same limits.</p>
    </div></details>
    <div className="fields">
      <label>Metric<select value={value.metric} onChange={e=>change({...value,metric:e.target.value as Prediction["metric"]})}>
        <option value="">Choose a metric</option><option value="realizedReward">Highest realized reward</option><option value="pseudoRegret">Lowest pseudo-regret</option></select></label>
      <label>Expected strategy<select value={value.strategy} onChange={e=>change({...value,strategy:e.target.value as Prediction["strategy"]})}>
        <option value="">Choose a strategy</option>{STRATEGIES.map(id=><option value={id} key={id}>{names[id]}</option>)}</select></label>
      <label>Confidence (0–100%)<input value={value.confidence} onChange={e=>change({...value,confidence:e.target.value})}/></label>
    </div>
    <label>Which features of the survey or reserves led to your prediction?<textarea rows={4} value={value.rationale} onChange={e=>change({...value,rationale:e.target.value})}/></label>
    <p className="note">Complete all four fields to record your prediction. Confidence is how sure you are about your choice. For repeated simulations, predict which strategy leads on average.</p>
    <div className="row"><button className="primary" disabled={!valid} onClick={()=>start(value)}>Record and run</button>
      <button onClick={()=>start()}>Skip and run</button></div></div>
}
