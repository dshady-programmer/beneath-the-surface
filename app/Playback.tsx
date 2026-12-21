import { useEffect, useMemo, useState, useRef, useLayoutEffect } from "react"
import { inspectedBlocks } from "./inspection.ts"
import { grams } from "./labels.ts"
import { STRATEGIES } from "./simulation/campaign.ts"
import { beliefMean, beliefVariance, initializeStandardBelief, initializeMixtureBelief } from "./simulation/posterior.ts"
import { estimationError } from "./simulation/estimation.ts"
import type { Detail, ExperimentResult } from "./simulation/experiments.ts"
import type { StrategyId, MixtureBelief } from "./simulation/types.ts"
import { historyLimits, playback } from "./timing.ts"
import { moments, Plot, Table } from "./Figures.tsx"
import { densityGrid } from "./densityGrid.ts"
import { rewards, RewardExplanation } from "./Rewards.tsx"
import { names, fmt, rules, weight } from "./labels.ts"

// Round only the overview. Technical tables retain the original display
// precision, including scientific notation and underflowed probabilities.
function short(value:number|null,digits=2) {
  if(value===null || Math.abs(value)>=1e9 || (value!==0 && Math.abs(value)<10**-digits)) return fmt(value)
  return value.toLocaleString("en-US",{maximumFractionDigits:digits})
}

function parameters(belief:Parameters<typeof beliefMean>[0]) {
  try {
    return "μ = "+short(beliefMean(belief),4)+"   σ² = "+short(beliefVariance(belief),4)
  } catch {
    return "Mean or variance too large to display"
  }
}

function Reliability({before,after,names}:{before:MixtureBelief,after:MixtureBelief,names:string[]}) {
  // Compare this operation's recorded components even when the chart is pinned
  // elsewhere or shows the original prior. Never infer reliability from a name.
  let wider=false
  try { wider=beliefVariance(after)>beliefVariance(before) } catch { return null }
  const gains=after.components.map((c,i)=>Math.exp(c.logWeight)-Math.exp(before.components[i].logWeight))
  const largest=Math.max(...gains)
  const i=gains.indexOf(largest)
  const show=(log:number)=>Math.exp(log)>=.001 && Math.exp(log)<.999 ? short(100*Math.exp(log))+"%" : weight(log)
  const from=show(before.components[i].logWeight), to=show(after.components[i].logWeight)
  return <>
    {wider && <p>This observation increased uncertainty about the block’s average grade. Estimates under different survey assumptions can move apart or change in weight even as each individual estimate becomes more precise.</p>}
    {largest>0 && from!==to && <p>The observation gave more support to “{names[i]}”. Its probability rose from {from} to {to}.</p>}
  </>
}

function progression(detail:Detail,t:number,result:ExperimentResult,view:string) {
  const points=detail.transitions.slice(0,t)
  const xs=Array.from({length:t+1},(_,i)=>i)
  if (view==="RMSE") {
    const errors=[detail.initialState,...points.map(p=>p.state)].map(s=>estimationError(s,result.metadata.snapshot.truth))
    if (errors.includes(null)) return <p>The estimation error was too large or too small to represent at one of these operations.</p>
    return <Plot title="Root mean square error (g/t)" xs={xs} series={[{name:"RMSE",values:errors as number[],style:2}]}/>
  }
  return view==="Regret" ? <Plot title="Allocation pseudo-regret (g)" xs={xs}
    series={[{name:"G · expected grams forgone",values:[0,...points.map(p=>p.evaluation.pseudoRegret)],style:1}]}/> :
    <Plot title="Cumulative rewards (g)" xs={xs} series={[
      {name:rewards.realizedReward,values:[0,...points.map(p=>p.state.cumulativeReward)],style:3},
      {name:rewards.expectedAllocationReward,values:[0,...points.map(p=>p.evaluation.expectedAllocationReward)],style:2},
      {name:rewards.oracle,values:[0,...points.map(p=>p.evaluation.oracleExpectedReward)],style:4},
    ]}/>
}

export function Playback({result,snapshot,visible,interpret,reveal,preparationPaused,cancel,resume}:{
  result?:ExperimentResult,snapshot:ExperimentResult["metadata"]["snapshot"],visible:boolean,
  interpret:()=>void,reveal:()=>void,preparationPaused:boolean,cancel:()=>void,resume:()=>void
}) {
  const histories=result?.details ?? result?.incomplete
  const [strategy,choose]=useState<StrategyId>("random")
  const id=histories && !histories[strategy]?STRATEGIES.find(key=>histories[key])!:strategy
  const [individual,setIndividual]=useState(false)
  const [manual,inspect]=useState<string|null>(null)
  const [comparison,compare]=useState("")
  const [sinceStart,setSinceStart]=useState(false)
  const [view,change]=useState("Beliefs")
  const [speed,setSpeed]=useState(1)
  const [cursor,setCursor]=useState({n:0,playing:false})
  const [waiting,setWaiting]=useState(false)
  const [intro,setIntro]=useState(()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  const timeline=useRef<HTMLDivElement>(null)
  const clock=useMemo(()=>playback((n,playing)=>setCursor({n,playing}),undefined,undefined,(position,last)=>{
    const shown=window.matchMedia("(prefers-reduced-motion: reduce)").matches?Math.floor(position):position
    timeline.current?.style.setProperty("--played",100*shown/(last||1)+"%")
  }),[])
  const {config,truth}=snapshot
  const limits=result?historyLimits(result,id):{common:Math.min(config.operationBudget,config.totalExtractionCapacity),individual:0}
  const last=individual?limits.individual:limits.common
  const t=Math.min(cursor.n,last)
  const detail=histories?.[id]
  const current=detail?.transitions[t-1]
  // Before the records arrive, show only the immutable starting beliefs.
  // These constructors consume no randomness and never advance a campaign.
  const initial=useMemo(()=>detail?.initialState??{
    cumulativeReward:0,blocks:config.blocks.map(b=>({id:b.id,extractionCount:0,
      currentMeanGradeBelief:id==="hierarchicalTS"?initializeMixtureBelief(b):initializeStandardBelief(b)}))
  },[detail,config,id])
  const state=current?.state ?? initial
  const previous=detail?.transitions[t-2]?.state ?? initial
  useEffect(()=>()=>{
    clock.stop()
  },[clock])
  useLayoutEffect(()=>{
    if(!visible) {clock.pause();setIntro(false)}
  },[visible,clock])
  useLayoutEffect(()=>{
    if(result?.details && t===last) reveal()
  },[result,t,last,reveal])
  useEffect(()=>{
    if(result || !visible) return
    const timer=window.setTimeout(()=>setWaiting(true),300)
    return ()=>window.clearTimeout(timer)
  },[result,visible])
  useEffect(()=>{
    if(!intro || !visible || !result?.details || !last) return
    const timer=window.setTimeout(()=>{
      setIntro(false)
      clock.play(0,last,speed)
    },850)
    return ()=>window.clearTimeout(timer)
  },[intro,visible,result,last,clock,speed])
  const starting=intro && !result?.incomplete
  const status=!result?(preparationPaused?"Preparation paused":waiting?"Preparing experiment…":"Initial conditions"):
    result.incomplete?"Incomplete · inspection only":t===last?"Experiment complete":cursor.playing?"Running":starting?"Initial conditions":"Paused"
  const op=current?.operation
  const decision=op?.decision
  const selected=decision?.chosenBlockId
  const q=config.tonnesPerOperation
  const shown=inspectedBlocks(config.blocks.map(b=>b.id),selected,manual,comparison)
  const [first,second]=shown
  const positions=shown.map(key=>config.blocks.findIndex(b=>b.id===key))
  const pairs=positions.map(i=>{
    const prior=initial.blocks[i].currentMeanGradeBelief
    return {prior,from:sinceStart?prior:previous.blocks[i].currentMeanGradeBelief,to:state.blocks[i].currentMeanGradeBelief}
  })
  const grid=view==="Beliefs"?densityGrid(pairs):null
  const labels=t===0?["Initial prior","Current at 0"]:sinceStart?
    ["Initial prior","Posterior at "+t]:["Before "+t,"After "+t]
  function pin(key:string) {
    // Swapping which panel is first must not duplicate an inspected block.
    if(second) compare(second===key?first:second)
    inspect(key)
  }
  const seek=(n:number)=>{setIntro(false);clock.seek(n,last)}
  const rmse=detail?estimationError(current?.state??detail.initialState,truth):null
  const chosen=config.blocks.find(b=>b.id===selected)
  const metrics:[string,number|null,string][]=[
    [rewards.realizedReward,state.cumulativeReward,"g"],
    [rewards.expectedAllocationReward,current?.evaluation.expectedAllocationReward??0,"g"],
    [rewards.oracle,current?.evaluation.oracleExpectedReward??0,"g"],
    ["Pseudo-regret",current?.evaluation.pseudoRegret??0,"g"],
    ["RMSE",rmse,"g/t"]
  ]
  return <div className={"replay"+(cursor.playing?" playing":"")}>
    {result?.incomplete && histories && <div className="panel"><h3>Incomplete simulation · inspection only</h3>
      <p>Common history ends at operation {limits.common}. No final comparison is available.</p>
      <label><input type="checkbox" checked={individual} onChange={e=>{seek(0);setIndividual(e.target.checked)}}/>Inspect individual campaign to its last valid step</label>
      {STRATEGIES.map(key=><p key={key}>{names[key]} — {!histories[key]?"not started":key===result.failures[0].strategyId?"failed":"completed"} {histories[key] && "· "+histories[key].transitions.length+" valid operations"}</p>)}
    </div>}
    <div className="transport">
      <div><strong>Operation {t} of {last}</strong><div role="status">{status}</div></div>
      <div className="controls">
        <button aria-label="First" title="Return to the survey before the first operation" disabled={!t} onClick={()=>seek(0)}>│◀</button>
        <button aria-label="Previous" title="Go back one operation" disabled={!t} onClick={()=>seek(t-1)}>◀</button>
        <button className="primary" title={cursor.playing||starting?"Pause at the current operation":"Play recorded decisions"} disabled={t===last || (!result && !starting)} aria-label={cursor.playing||starting?"Pause playback":"Play"}
          onClick={()=>{
            if(starting || cursor.playing) {setIntro(false);clock.pause()}
            else clock.play(t,last,speed)
          }}>{starting||cursor.playing?"Pause":"Play"}</button>
        <button aria-label="Next" title="Advance one operation" disabled={!result || t===last} onClick={()=>seek(t+1)}>▶</button>
        <button aria-label="Last" title="Jump to the last recorded operation" disabled={!result || t===last} onClick={()=>seek(last)}>▶│</button>
        <select aria-label="Playback speed" value={speed} onChange={e=>{
          const next=Number(e.target.value)
          setSpeed(next)
          if(cursor.playing) clock.play(t,last,next)
        }}>{[1,2,4].map(k=><option key={k} value={k}>{k}×</option>)}</select>
      </div>
      <div className="timeline" ref={timeline}>
        <span aria-hidden="true"><i/></span>
        <input aria-label="Recorded operation" type="range" value={t} min={0} max={last} disabled={!last || !result} onChange={e=>seek(Number(e.target.value))}/>
      </div>
    </div>
    {!result && (waiting||preparationPaused) && <div className="row">{preparationPaused && <button onClick={resume}>Resume preparation</button>}<button onClick={cancel}>Cancel</button></div>}
    <div className="switches" role="group" aria-label="Strategy">
      {STRATEGIES.map(key=><button key={key} disabled={!!histories && !histories[key]} aria-pressed={id===key}
        onClick={()=>{if(individual && result) clock.seek(t,historyLimits(result,key).individual);choose(key)}}>{names[key]}</button>)}
    </div>
    <div className="workspace">
      <div className={op?"decision observed":"decision"}>
        <h2>{op?"Decision at operation "+t:"Before the first extraction"}</h2>
        {op && chosen ? <>
          <p><strong>{names[id]}</strong> chose <strong>{chosen.name}</strong>.</p>
          <dl className="observation">
            <div><dt>Observed grade</dt><dd>{short(op.observedMeanGrade)} g/t</dd></div>
            <div><dt>Reward from {fmt(q)} t</dt><dd>{grams(op.reward)} g</dd></div>
          </dl>
        </>:<p>The survey estimates each block’s average grade. Watch where the strategy digs and how the measured grade changes that estimate.</p>}
        {op && <div className="note">
          Before digging, the estimated average for this block was {short(beliefMean(op.beliefBefore),4)} g/t.
          After this extraction, the estimate is {short(beliefMean(op.beliefAfter),4)} g/t. Reward counts grams in the rock before processing.
          {op.observedMeanGrade<0 && " A negative grade is a mathematical outcome of the model. Real mineral content cannot be negative."}
          {op.beliefBefore.kind==="mixture" && op.beliefAfter.kind==="mixture" &&
            <Reliability before={op.beliefBefore} after={op.beliefAfter} names={chosen!.hypotheses.map(h=>h.name)}/>}
        </div>}
        {decision && <details>
          <summary>Why this choice?</summary><div className="annotation">
          <p className="note">{rules[id]}</p>
          <Table label="Feasible blocks before extraction" heads={["Available block",id==="random"?"Chance":id==="greedy"?"Estimate (g/t)":"TS draw (g/t)"]}
            rows={previous.blocks.flatMap((b,i)=>b.extractionCount>=config.blocks[i].extractionCapacity?[]:[
              [config.blocks[i].name+(b.id===selected?" · chosen":""),id==="random"?"Equal":fmt(id==="greedy"?beliefMean(b.currentMeanGradeBelief):decision.sampledMeans?.[b.id])]
            ])}/>
          <p className="note">{id==="random"?"Each block listed had enough rock for this operation.":"If the highest values tie exactly, each tied block has an equal chance."} {decision.sampledMeans && "A draw is a possible block average before digging. The observed grade is measured after extraction."}</p>
        </div></details>}
        {t===last && result?.details && <p>Stopped · {{budget:"Operation limit reached",reserves:"No block has enough rock for another operation",both:"Operation limit reached and no further extraction possible"}[result.replications[0].outcomes[id].stopReason]} <button onClick={interpret}>Interpret results →</button></p>}
      </div>
      <div className="reserves">
        <div className="between"><h3>Rock remaining</h3>
</div>
        <div className="tracks">{config.blocks.map((b,i)=>{
          const used=state.blocks[i].extractionCount
          const left=b.extractionCapacity-used
          const residual=b.reserveTonnes%q
          const width=(tonnes:number)=>100*tonnes/(b.reserveTonnes||1)+"%"
          return <button key={b.id} aria-pressed={positions.includes(i)} onClick={()=>{pin(b.id);change("Beliefs")}}>
            <strong>{b.name}</strong>{b.id===selected && " · chosen"}{positions.includes(i) && " · shown"}
            <span className="track" aria-hidden="true"><i style={{width:width(q*used)}}/><span style={{width:width(q*left)}}/><b style={{width:width(residual)}}/></span>
            <span>Operations · {used} completed · {left} remaining</span><br/>
            {fmt(left*q+residual)} t left{residual>0 && " · "+fmt(residual)+" t left over after all possible operations"}
          </button>
        })}</div>
        <p className="note">Select a block to inspect it. Orange shows rock extracted, green shows usable rock and grey marks too little rock for another operation.</p>
        <details><summary>How remaining operations are counted</summary><div className="annotation">
          <p>Each block’s remaining rock can support one operation per {fmt(q)} {q===1?"tonne":"tonnes"}. Grey marks rock below that amount. You cannot combine leftovers from different blocks. The timeline shows the overall limit, which may be lower than the combined capacity.</p>
        </div></details>
      </div>
      <div className="evidence">
        <div className="switches" role="group" aria-label="Chart">
          {["Beliefs","Outcomes","Regret","RMSE"].map(v=><button key={v} aria-pressed={view===v} onClick={()=>change(v)}>{v}</button>)}
        </div>
        {view==="Beliefs"?<>
          <div className="between chartControls">
            <select aria-label="Belief comparison" value={sinceStart?"prior":"step"} onChange={e=>setSinceStart(e.target.value==="prior")}>
              <option value="step">Before vs after</option>
              <option value="prior">Prior vs posterior</option>
            </select>
            <label className="follow"><input type="checkbox" checked={manual===null} onChange={e=>{
              inspect(e.target.checked?null:first)
              if(second) compare(second)
            }}/>Follow chosen block</label>
            {config.blocks.length>1 && <button aria-pressed={!!second} onClick={()=>{
              if(second) compare("")
              else {
                compare(config.blocks.find(b=>b.id!==first)!.id)
              }
            }}>{second?"Show one block":"Compare blocks"}</button>}
          </div>
          <div className={second?"plots paired":"plots"}>
            {pairs.map(({from,to},j)=>{
              const i=positions[j]
              const b=config.blocks[i]
              const other=j?first:second
              const unchanged=t>0 && b.id!==selected
              return <div key={j}>
                <div className="blockTitle">
                  {second?<select aria-label={j?"Second block":"First block"} value={b.id} onChange={e=>{if(j){inspect(first);compare(e.target.value)}else pin(e.target.value)}}>
                    {config.blocks.map((option,k)=><option key={option.id} disabled={option.id===other} value={option.id}>{k+1}. {option.name}</option>)}
                  </select>:<h3>{b.name}</h3>}
                  <span>{t===0?"Initial belief":unchanged?"Unchanged this step":"Chosen at "+t}</span>
                </div>
                {grid?<Plot title="Probability density" axis="Mean grade μ (g/t)" xs={grid.xs}
                  ceiling={grid.ceiling} animationKey={cursor.playing?t:undefined}
                  series={grid.curves[j].map((values,k)=>({
                    values,style:5+k,name:labels[k],annotation:parameters(k?to:from)
                  }))}/>:
                  <p className="warning">A peak is too narrow to draw reliably at this scale. Use the table of estimates below{second?" or inspect one block at a time":""}.</p>}
                <p className="mean">Estimated mean <strong>{short(beliefMean(from),4)} → {short(beliefMean(to),4)} g/t</strong></p>
                <details open={!grid || undefined}>
                  <summary>Belief moments and evidence</summary><div className="annotation">
                  <Table label="Belief moments" heads={["Belief","Mean (g/t)","Variance (g/t)²","SD (g/t)"]}
                    rows={[[labels[0],...moments(from)],[labels[1],...moments(to)]]}/>
                  <p>True block average {fmt(truth.trueMeanByBlock[b.id])} g/t · Absolute error {fmt(Math.abs(beliefMean(to)-truth.trueMeanByBlock[b.id]))} g/t.
                    The error is the distance from the current estimate to the true average, which the strategy cannot see.</p>
                  {to.kind==="mixture" && from.kind==="mixture" && <>
                    <p>For each extraction here, compare how well each survey hypothesis predicted its grade. The two time columns show probabilities. The last two columns describe the current estimate under each hypothesis.</p>
                    <Table label="Hypothesis changes" heads={["Hypothesis",...labels,"Mean g/t","Variance (g/t)²"]} rows={to.components.map((c,k)=>[
                      b.hypotheses[k].name,weight(from.components[k].logWeight),weight(c.logWeight),fmt(c.distribution.mean),fmt(c.distribution.variance)
                    ])}/>
                  </>}
                </div></details>
              </div>
            })}
          </div>
          <p className="note">The area under a curve between two grades is the probability that the block’s average lies in that range.
            {t===0?" Both curves coincide before any evidence.":" Only the chosen block’s belief updates this turn."}</p>
          <details><summary>How to read the scales</summary><div className="annotation">
            The horizontal axis shows possible average grades. Each legend gives the estimated mean μ and its variance σ² in (g/t)². The range extends four standard deviations each way for every active bell curve, including the starting belief (prior).
            Scales are shared between panels and can change with the evidence. Very small probabilities may be hard to see.
            A narrower distribution means less uncertainty about the average. A mixture can widen when evidence favours a less reliable survey.
          </div></details>
        </>:<>
          {detail && result && progression(detail,t,result,view)}
          <p>{view==="RMSE"?"Root mean square error (RMSE) measures how far estimates are from the true block averages. It gives more weight to large errors. Each block counts equally, even if untouched. A smaller error need not yield more mineral.":
            view==="Regret"?"Pseudo-regret is the gap in expected grams between the best possible plan and these choices at the same operation count. The gap can shrink if the strategy takes richer rock later.":<>Cumulative grams across all blocks through operation {t}. R and M track {names[id]}’s choices. O shows the best expected total over the same number of operations. Inspecting a block leaves these totals unchanged.</>}</p>
          {view!=="RMSE" && <RewardExplanation/>}
        </>}
      </div>
    </div>
    <dl className="totals">{metrics.map(([label,value,unit])=>
      <div key={label}><dt>{label}</dt><dd>{unit==="g"?grams(value):short(value,4)} {unit}</dd></div>)}</dl>
    <details>
      <summary>Recorded values through operation {t}</summary><div className="annotation">
      <p>Playback reads the saved decisions and grades. The operation budget can end the run while usable rock remains. Reward is the simulated mineral content of the rock before processing. The oracle uses hidden block averages to find the highest expected reward within the same limits.</p>
      {op && <p>Observed {fmt(op.observedMeanGrade)} g/t · Reward {q} × {fmt(op.observedMeanGrade)} ≈ {fmt(op.reward)} g</p>}
      <Table label="Cumulative values" heads={["Measure","Value"]} rows={metrics.map(([label,value,unit])=>[label,fmt(value)+" "+unit])}/>
    </div></details>
  </div>
}
