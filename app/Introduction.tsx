import { useEffect, useRef, useState } from "react"
import { Briefing } from "./Briefing.tsx"
import { Predict } from "./Configure.tsx"
import { blankPrediction, defaults, presets } from "./scenarios.ts"
import type { Prediction } from "./scenarios.ts"
import section from "./ore-section.webp"

// This teaching example owns its prediction. Viewing it never overwrites a
// customized draft or starts a campaign on the learner's behalf.
export function Introduction({brief,showBrief,configure,start}:{
  brief:number|null,showBrief:(open:boolean)=>void,configure:()=>void,start:(p?:Prediction)=>void
}) {
  const [prediction,edit]=useState(blankPrediction)
  const [predict,setPredict]=useState(false)
  const title=useRef<HTMLHeadingElement>(null)
  const scenario=defaults(brief??0)
  const [a]=scenario.blocks
  useEffect(()=>{
    if(brief!==null) title.current?.focus()
  },[brief])
  if(brief!==null) return <div className="brief">
    <button className="link" onClick={()=>{setPredict(false);showBrief(false)}}>← Introduction</button>
    <h1 ref={title} tabIndex={-1}>{presets[brief].name}</h1>
    <Briefing draft={scenario} expanded/>
    <details><summary>Reproduce this example</summary>One simulated run using random seed {scenario.seed}. Each strategy gets the same sequence of grades for each block.</details>
    {predict ? <Predict draft={scenario} value={prediction} change={edit} start={start} guided/> :
      <div className="row">
        <button className="primary" onClick={()=>setPredict(true)}>Make a prediction</button>
        <button onClick={()=>start()}>Run without prediction</button>
      </div>}
  </div>
  return <>
    <div className="frontispiece">
      <div>
        <h1>Beneath the Surface</h1>
        <p className="lead">An interactive exploration of Bayesian decision-making under geological uncertainty</p>
        <p>Explore how Bayesian learning and Thompson sampling guide sequential mining decisions when the true ore grades are unknown.</p>
        <p>Simulate extractions, watch beliefs change and compare four strategies by the mineral they collect and the opportunities they miss.</p>
        <div className="row">
          <button className="primary" onClick={()=>showBrief(true)}>Quick start →</button>
          <button onClick={configure}>Configure experiment</button>
        </div>
        <p className="note">Preview the simulated scenario and predict before you run.</p>
      </div>
      <figure>
        <div className="cutaway">
          <img src={section} alt="A survey rig drills through exposed rock layers between two mining blocks. A haul truck and excavator work above ground."/>
          <div>{scenario.blocks.map(block=><strong key={block.id}>{block.name}
            <span>μ₀ = {Number(block.mean).toFixed(2)} g/t</span></strong>)}</div>
        </div>
        <figcaption>μ₀ is the survey’s starting estimate. The model treats the blocks independently and ignores depth.</figcaption>
      </figure>
    </div>
    <section className="primer">
      <h2>What can one extraction tell you?</h2>
      <p><strong>Grade</strong> measures grams of mineral per tonne of rock (g/t).
        An extraction of {scenario.tonnes} tonnes at {a.mean} g/t contains <strong>{Number(scenario.tonnes)*Number(a.mean)} grams</strong>.
        That tells you about this batch. The block’s average is still uncertain.</p>
      <p>Bayesian learning combines a starting belief with each observation.
        You can <em>exploit</em> the best estimate so far or <em>explore</em> another block to learn more.</p>
    </section>
    <h2>Four ways to choose</h2>
    <div className="approaches">
      <div><h3>Random</h3>Give every block with enough ore an equal chance, regardless of earlier grades.</div>
      <div><h3>Greedy</h3>Always choose the block with the highest current estimate of average grade.</div>
      <div><h3>Standard TS</h3>Thompson sampling draws one possible average from each block’s belief and picks the highest draw.</div>
      <div><h3>Hierarchical TS</h3>First sample how reliable each survey might be. Then draw a possible average and compare as in Standard TS.</div>
    </div>
  </>
}
