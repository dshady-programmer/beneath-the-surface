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
    <details><summary>Reproduce this example</summary><div className="annotation">One simulated run using random seed {scenario.seed}. Each strategy gets the same sequence of grades for each block.</div></details>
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
        <p>Where should you dig next? A survey suggests which area of the mine holds more valuable mineral per tonne. Each area is called a block. You learn the grade of the extracted rock only after digging.</p>
        <p>With a limited number of operations, when is it worth trying another block? Compare four strategies and see how each new measurement changes the estimates.</p>
        <div className="row">
          <button className="primary" onClick={()=>showBrief(true)}>Quick start →</button>
          <button onClick={configure}>Configure experiment</button>
        </div>
        <p className="note">Explore a simulated mine and make an optional prediction.</p>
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
      <p><strong>Grade</strong> is the concentration of a valuable mineral or element in rock. Here we express it in grams per tonne (g/t).
        For example, {scenario.tonnes} tonnes of rock at {a.mean} g/t contain <strong>{Number(scenario.tonnes)*Number(a.mean)} grams</strong> of mineral.
        The simulation counts the mineral in the rock. It does not model how much processing would recover.</p>
      <p>Grade can vary within a block. <strong>Bayesian learning</strong> uses each measured grade to update what you believe about the block’s unknown average.
        Do you <em>exploit</em> the most promising block or <em>explore</em> another one?</p>
    </section>
    <h2>Four ways to choose</h2>
    <div className="approaches">
      <div><h3>Random</h3>Give each block with enough rock for one operation an equal chance.</div>
      <div><h3>Greedy</h3>Among blocks with enough rock, choose the one with the highest estimated average grade.</div>
      <div><h3>Standard TS</h3>Thompson sampling (TS) draws a possible average grade for each available block and picks the highest draw.</div>
      <div><h3>Hierarchical TS</h3>For each available block, first sample how reliable its survey estimate might be. Then draw and compare possible averages as in Standard TS.</div>
    </div>
  </>
}
