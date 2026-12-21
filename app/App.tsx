import { useEffect, useRef, useState } from "react"
import { Introduction } from "./Introduction.tsx"
import { Configure, Predict, Settings } from "./Configure.tsx"
import { Playback } from "./Playback.tsx"
import { Repeated, Diagnostics, Interpret } from "./Results.tsx"
import { Guide } from "./Guide.tsx"
import { Reading } from "./Reading.tsx"
import { blankPrediction, changes, defaults, inspect, launch, presets } from "./scenarios.ts"
import type { Draft, Prediction, Run } from "./scenarios.ts"
import { computeSlice } from "./timing.ts"
import { fmt } from "./labels.ts"
import "./Laboratory.css"
import "./Preview.css"

const pages=["Introduction","Experiment","Mathematics","Guide","About"] as const
const stages=["Configure","Predict","Execute","Interpret"] as const
type Page=typeof pages[number]
type Stage=typeof stages[number]

export default function App() {
  const [page,setPage]=useState<Page>("Introduction")
  const [stage,setStage]=useState<Stage>("Configure")
  const [brief,showBrief]=useState<number|null>(null)
  const [menu,toggle]=useState(false)
  const menuButton=useRef<HTMLButtonElement>(null)
  const [draft,setDraft]=useState(defaults)
  const [prediction,predict]=useState<Prediction>(blankPrediction)
  const [run,save]=useState<Run>()
  const revealed=useRef<string|undefined>(undefined)
  const [suggest,suggestEdit]=useState(false)
  const [problem,report]=useState("")
  const [progress,update]=useState<Run["runner"]["progress"]>()
  const [paused,pause]=useState(false)
  const generation=useRef(0)
  const main=useRef<HTMLElement>(null)
  const visible=page==="Experiment" && stage==="Execute"
  const active=progress?.status==="running"
  const result=run?.runner.result
  const id=run?.runner.experimentId

  const single=progress?.requested===1
  function interpret() { go("Experiment","Interpret") }

  // Store only the view in browser history. Existing recordings and drafts
  // stay in memory. Old result entries cannot reveal a replacement run.
  function route(next:Page,step:Stage,scenario:number|null,experiment=id) {
    return {laboratory:true,next,step,scenario,experiment}
  }
  useEffect(()=>{
    history.replaceState({...history.state,...route(page,stage,brief)},"")
  },[])
  useEffect(()=>{
    function back(event:PopStateEvent) {
      const entry=event.state
      if(!entry?.laboratory) return
      let step=entry.step
      if((step==="Execute"||step==="Interpret") && entry.experiment!==id) step=run?"Execute":"Configure"
      if(step==="Predict" && !inspect(draft).prepared.valid) step="Configure"
      if(step==="Interpret" && active) step="Execute"
      go(entry.next,step,entry.scenario,true)
    }
    window.addEventListener("popstate",back)
    return ()=>window.removeEventListener("popstate",back)
  })
  useEffect(()=>{
    if(!menu) return
    function escape(e:KeyboardEvent) {
      if(e.key==="Escape") {toggle(false);menuButton.current?.focus()}
    }
    document.addEventListener("keydown",escape)
    return ()=>document.removeEventListener("keydown",escape)
  },[menu])
  function suspend() {
    generation.current++
    if(run) update(run.runner.progress)
    pause(true)
  }
  function go(next:Page,step:Stage=stage,scenario:number|null=null,fromHistory=false,experiment=id) {
    if(next==="Experiment" && step==="Interpret" && result?.details && revealed.current!==id) {
      if(!confirm("Show the final results before playback ends?")) {
        if(fromHistory) history.replaceState(route(page,stage,brief),"")
        return
      }
      revealed.current=id
    }
    if(!fromHistory && (page!==next || stage!==step || brief!==scenario || experiment!==id))
      history.pushState(route(next,step,scenario,experiment),"")
    toggle(false)
    if(active && (next!=="Experiment" || step!=="Execute")) suspend()
    showBrief(scenario)
    setPage(next)
    setStage(step)
    main.current?.focus()
    window.scrollTo(0,0)
  }
  function edit(next:Draft) {
    setDraft(next)
    predict(blankPrediction)
  }
  function customize() {
    if(!run || (changes(draft).length && !confirm("Replace your draft with the settings used for this experiment?"))) return
    report("")
    edit(structuredClone(run.draft))
    suggestEdit(false)
    go("Experiment","Configure")
  }
  function begin(d:Draft,p?:Prediction,quick=false,replay=false) {
    if(active) {
      report("Resume or cancel the current experiment in Execute before starting another.")
      return
    }
    if(run && !confirm("Start a new experiment and replace the previous results?")) return
    try {
      const next=replay && run ? {...run,runner:run.runner.reset()} : launch(d,p)
      generation.current++
      save(next)
      update(next.runner.progress)
      report("")
      revealed.current=undefined
      pause(false)
      suggestEdit(quick)
      go("Experiment","Execute",null,false,next.runner.experimentId)
    } catch(error) {report(String(error))}
  }

  // A callback owns both an execution generation and an expected work token.
  // Pause and cleanup invalidate even callbacks already queued by the browser.
  useEffect(()=>{
    if(!run || !visible || paused || !active) return
    const runner=run.runner
    const token=++generation.current
    let frame=0, published=0, expected=runner.progress.work
    function tick() {
      if(token!==generation.current || expected!==runner.progress.work) return
      try { computeSlice(runner) }
      catch(error) {report(String(error))}
      const next=runner.progress
      expected=next.work
      if(next.status!=="running" || performance.now()-published>=80) {
        update(next)
        published=performance.now()
      }
      if(next.status==="running") frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return ()=>{ generation.current++; cancelAnimationFrame(frame) }
  },[run,visible,paused,active])

  return <>
    <header className="edition"><div><strong className="brand"><svg width="36" height="32" viewBox="0 0 36 32" aria-hidden="true">
      <path fill="#3f5942" d="M0 14L13 0l7 7 6-4 10 11-15-3Z"/>
      <path fill="#935921" d="M0 17l21-3 15 3v5l-15-3-21 4Z"/>
      <path fill="#623d28" d="M0 26l21-4 15 3v5L21 27 0 32Z"/></svg>Beneath the Surface</strong>
      <button ref={menuButton} className="menuButton" aria-label="Navigation menu" aria-controls="primary" aria-expanded={menu} onClick={()=>toggle(!menu)}>{menu?"×":"☰"}</button>
      <nav id="primary" className={menu?"expanded":""} aria-label="Main" onBlur={e=>{
        if(menu && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget!==menuButton.current) toggle(false)
      }}>{pages.map(p=><button key={p} aria-current={page===p?"page":undefined} onClick={()=>go(p)}>{p}</button>)}</nav>
    </div></header>
    <main className="edition" tabIndex={-1} ref={main}>
      {problem && <p role="alert" className="error">{problem} <button onClick={()=>report("")}>Dismiss</button></p>}
      {page==="Introduction" && <Introduction key={brief??"home"} brief={brief} showBrief={open=>go("Introduction",stage,open?0:null)} start={p=>begin(defaults(brief??0),p,true)} configure={()=>go("Experiment","Configure")}/>}
      {page==="Experiment" && <nav className="stages" aria-label="Experiment stages">
        {stages.map(s=><button key={s} aria-current={stage===s?"step":undefined}
          disabled={s==="Predict"?!inspect(draft).prepared.valid:s==="Execute"?!run:s==="Interpret"?(!run||active):false}
          onClick={()=>s==="Interpret"?interpret():go("Experiment",s)}>{s}</button>)}
      </nav>}
      {page==="Experiment" && stage==="Configure" && <Configure draft={draft} edit={edit} predict={()=>go("Experiment","Predict")} start={d=>begin(d)}/>}
      {page==="Experiment" && stage==="Predict" && <Predict draft={draft} value={prediction} change={predict} start={p=>begin(draft,p)}/>}
      {run && progress && <div hidden={!visible} key={id}>
        <div className={single?"runHead":undefined}>
        <h1>{run.runner.snapshot.settings.replications===1?"Single simulation":"Repeated experiment"}</h1>
        <p>{presets[run.draft.origin]?.name ?? "Custom"} {changes(run.draft).length?"· Modified":""}</p>
        </div>
        <div className={single?"runInfo":undefined}>
        <details><summary>{single?"Scenario and settings":"Executed settings"}</summary><div className="annotation">
          <Settings draft={run.draft}/>
        </div></details>
        <details><summary>Advanced reproduction details</summary><div className="annotation">
          <p>Experiment <code>{id}</code></p>
          {result && <p>Stream key v{result.metadata.streamKeyVersion} · Uniform v{result.metadata.uniformVersion} · Indices start at 0</p>}
          {run.draft.blocks.map(b=><p key={b.id}>{b.name} · <code>{b.id}</code> · {b.hypotheses.map(h=>h.id).join(", ")}</p>)}
        </div></details>
        {(!single || (!active && !result?.details && !result?.incomplete)) && <p role="status"><strong>{active?(paused?"Execution paused":"Computing…"):result?"Finished":progress.status==="failed"?"Experiment stopped":"Cancelled"}</strong>{active && !single ? <> · {progress.successful} of {progress.requested} simulations completed{progress.failed>0 && <> · {progress.failed} failed</>}</> : (!result || progress.failed>0) && <> · {progress.requested} requested · {progress.attempted} attempted · {progress.successful} successful · {progress.failed} failed</>}</p>}
        {(result || (single && active)) && progress.failed===0 && <details><summary>{single?"Work details":"Completed work"}{!single && <> · {fmt(progress.generated)} observations and {fmt(progress.operations)} operations</>}</summary><div className="annotation">
          {!active && <p>{progress.requested} requested · {progress.attempted} attempted · {progress.successful} successful · {progress.failed} failed</p>}
          <p>Planned {fmt(progress.totalObservations)} grade observations and {fmt(progress.totalOperations)} extractions in total. Each simulation runs all four strategies.</p>
        </div></details>}
        </div>
        {((!result && (!single || !active))||progress.failed>0) && <>
          <progress aria-label="Simulation progress including work skipped after failures" value={progress.work} max={progress.planned}/>
          <p>Generated observations {fmt(progress.generated)} / {fmt(progress.totalObservations)} · Completed operations {fmt(progress.operations)} / {fmt(progress.totalOperations)} · Skipped calculations {fmt(progress.abandoned)} · Incomplete {progress.incomplete} · Unstarted {progress.notAttempted}</p>
        </>}
        {active && !single && <div className="row"><button onClick={()=>paused?pause(false):suspend()}>{paused?"Resume":"Pause execution"}</button>
          <button onClick={()=>{suspend();run.runner.cancel();update(run.runner.progress)}}>Cancel</button></div>}
        {result && (progress.failed>0 || progress.requested>1) && <p className={progress.failed?"warning":""}>{progress.failed?result.disclosure:"All "+progress.successful+" simulations were completed successfully."}</p>}
        <Diagnostics items={[...run.runner.failures,...(run.runner.fatal?[run.runner.fatal]:[])]}/>
        {single && (active || result?.details || result?.incomplete) &&
          <Playback result={result??undefined} snapshot={run.runner.snapshot} visible={visible} interpret={interpret}
            reveal={()=>{revealed.current=id}} preparationPaused={paused} resume={()=>pause(false)}
            cancel={()=>{suspend();run.runner.cancel();update(run.runner.progress)}}/>}
        {result?.summaries && progress.requested>1 && <Repeated result={result}/>}
        {!active && <section>
          {suggest && <h3>How would a different survey estimate affect the choices?</h3>}
          <div className="row">
            <button onClick={customize}>{suggest?"Customize this scenario":"Copy settings to draft"}</button>
            {suggest && <button onClick={()=>suggestEdit(false)}>Maybe later</button>}
            <button onClick={()=>begin(run.draft,run.prediction,false,true)}>Rerun with the same settings</button>
            <button onClick={interpret}>Interpret</button>
          </div>
        </section>}
      </div>}
      {page==="Experiment" && stage==="Interpret" && run && <Interpret run={run} customize={customize} repeat={()=>begin(run.draft,run.prediction,false,true)}/>}
      {page==="Guide" && <Guide configure={()=>go("Experiment","Configure")} open={index=>go("Introduction",stage,index)} math={()=>go("Mathematics")}/>}
      {(page==="About" || page==="Mathematics") && <Reading page={page}/>}
    </main>
    <footer>
      <button className="link" onClick={()=>go("About")}>Sources and assumptions</button>
    </footer>
  </>
}
