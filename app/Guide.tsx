import timeline from "./manual-timeline.png"
import density from "./manual-density.png"
import { useRef } from "react"
import { investigations } from "./Briefing.tsx"
import { presets } from "./scenarios.ts"

export function Guide({configure,open,math}:{configure:()=>void,open:(index:number)=>void,math:()=>void}) {
  const menu=useRef<HTMLDetailsElement>(null)
  const sections=[
    {title:"Getting started",topics:[
      ["Your first experiment",<><ol>
        <li>Open Quick start. Compare the two survey estimates in grams of mineral per tonne of rock.</li>
        <li>Choose Make a prediction or Run without prediction. Nothing runs until you choose.</li>
        <li>Watch the first extraction. Pause to compare the grade observed with the estimate before the load.</li>
        <li>Choose Interpret when you are ready to see the final totals.</li>
      </ol><div className="row"><button className="primary" onClick={()=>open(0)}>Quick start →</button><button onClick={configure}>Configure experiment</button></div></>],
      ["Finding your way",<p>Use Experiment to return to your current step. On a phone, open the menu beside the title. Back and Forward revisit sections within the session. Reloading clears the experiment.</p>]
    ]},
    {title:"Understanding each simulated scenario",topics:presets.map((p,i)=>[p.name,
      <><p>{investigations[i].situation}</p><button onClick={()=>open(i)}>Open {p.name}</button></>])},
    {title:"Configuring an experiment",topics:[
      ["Choose a starting point",<p>In Experiment → Configure, select a scenario. Read the question and open Full scenario briefing to compare reserves and estimates. Original scenario settings lets you check the unedited values. Use Customize scenario to jump to the selected block.</p>],
      ["Set limits and edit blocks",<p>Set the number of operations and tonnes per operation. Divide a block’s reserve by the load size and discard the fraction to find its capacity. Choose a block by name, edit a value and check the updated capacity in Compare blocks. Use Add block for another choice. Remove block discards its inputs.</p>],
      ["Describe uncertainty",<p>Change observation variance to vary the scatter of loads. Change prior variance to vary trust in the survey. In Reliability hypotheses, add a possible survey reliability and give it a share of the total weight. Reduce another weight so the sum stays at one. Compare the two curves below the fields. Matching the starting spread helps isolate differences in shape.</p>]
    ]},
    {title:"Making predictions",topics:[
      ["Choose a measure",<p>Open Predict before running. For realized reward, choose the strategy you think will collect the most mineral. For pseudo-regret, choose the one you think will come closest to the best informed allocation. With several simulations, compare averages.</p>],
      ["State your reasoning",<p>Select a strategy, enter confidence from 0 to 100 and give a reason. Record and run saves it with this experiment. Skip and run leaves the question open. Changing settings clears a pending prediction.</p>]
    ]},
    {title:"Running a simulation",topics:[
      ["Start and pause",<p>Set Simulations to 1 and choose Run experiment. At operation zero the survey is all you have. The app computes four histories in short background steps, then plays the recorded choices. Pause holds your place. With reduced motion, press Play to begin.</p>],
      ["Return or restart",<p>Leaving Execute pauses playback. Resume with Play. First returns to operation zero. Rerun frozen settings calculates the same draws again and replaces the previous result after confirmation.</p>]
    ]},
    {title:"Reading the simulation workspace",topics:[
      ["Control the timeline",<><p>Choose a strategy below the timeline. Use 1× for one operation per second, 2× or 4× to move faster. Drag the slider or press the arrow keys for a particular operation. The moving indicator shows elapsed time. The number shows the last complete operation.</p><figure><div className="excerpt" tabIndex={0} role="region" aria-label="Recorded controls example"><img src={timeline} alt="At operation one, transport controls and a speed selector sit beside the timeline."/></div><figcaption>From left to right, jump to the start, step back, play or pause, step forward and jump to the end. The dot shows position.</figcaption></figure></>],
      ["Read a decision",<p>Open Why this choice? to see the information available before extraction. A Thompson draw is one possible average. Compare it with Observed grade, measured only after choosing. Multiply that grade by tonnes to get the load’s contained mineral in grams.</p>],
      ["Inspect reserves",<p>Under Ore reserves, compare remaining tonnes and full loads. Select any block to pin its belief even when another is chosen. Switch Follow chosen block back on to track decisions again.</p>]
    ]},
    {title:"Understanding and comparing charts",topics:[
      ["Read a belief",<><p>In Beliefs, use Before vs after to isolate one observation. Choose Prior vs posterior to see all learning since the survey. The horizontal axis is a possible average grade. Compare where the curves concentrate and how widely they spread.</p><figure><div className="excerpt" tabIndex={0} role="region" aria-label="Recorded chart example"><img src={density} alt="Hierarchical TS in the misleading survey. The blue prior centres on 4 g/t. The updated mean is about 3.79 g/t."/></div><figcaption>First extraction in the simulated survey. The blue dashed line shows the belief before the load. The shaded curve has more spread after it. Look at the variance beside each mean.</figcaption></figure></>],
      ["Compare two blocks",<p>Choose Compare blocks. Pick two different blocks using the selectors. Their axes match at that operation. Switch strategies without moving the timeline. A block that was untouched this turn can still differ from its initial prior. Expand Belief moments and evidence for exact comparisons.</p>],
      ["Check the numbers",<p>Use View numerical table for plotted samples. On narrow screens, focus the table and scroll sideways. A very narrow peak can exceed the chart’s resolution. Read the numerical moments or switch to one block.</p>]
    ]},
    {title:"Interpreting results and performance metrics",topics:[
      ["Follow mineral and opportunity cost",<p>In Outcomes compare realized grams with the expected grams for the chosen loads. The oracle is the best allocation with knowledge of the simulated means and the same capacity limits. Regret compares expected amounts, so a lucky load can exceed the oracle without creating negative regret.</p>],
      ["Compare learning and reward",<p>Select RMSE to check average estimation error across blocks. Lower means closer to the true means. In Interpret compare your prediction with the table. The strategy that learned the most may have given up some reward to do so.</p>]
    ]},
    {title:"Running repeated simulations",topics:[
      ["Test consistency",<p>In Configure, raise Simulations above one. Keep the random seed to reproduce the same experiment. Watch progress in Execute. Pause and resume as needed. Cancel stops the calculation without a final comparison. Read the successful count before comparing averages.</p>],
      ["Compare strategies in pairs",<p>In Compare two strategies choose Reference and Candidate. Each pair shares the available observations. Positive improvement favours the candidate. Compare the size of the average difference with its paired standard error. Small differences can be hard to distinguish from run-to-run variation.</p>]
    ]},
    {title:"Guided investigations",topics:[...investigations.map((story,i)=>[story.question,
      <><p>{story.watch} {story.prediction}</p><button onClick={()=>open(i)}>Investigate {presets[i].name}</button></>]),
      ["Change one thing",<p>Copy settings to draft after a run. Adjust one observation variance, keep the blocks, order and seed, then run again. Switching to a different preset also changes the random draws.</p>],
      ["Try the worked examples",<><p>Move the observation slider to see two beliefs with equal starting spread respond differently. Then adjust three estimates to see how large errors affect RMSE.</p><button onClick={math}>Open Mathematics</button></>]
    ]},
    {title:"Troubleshooting",topics:[
      ["Run is unavailable",<p>Choose Review first error in Configure. Follow the highlighted field, including errors on another block. Complete missing entries, check the variance bounds and make the weights sum to one. A warning allows a run. An error requires a correction.</p>],
      ["Missing results or failed simulations",<p>In Execute open Failure diagnostics. Check grade magnitudes, very small variances and the distance between the survey and the simulated truth. Keep the settings for reproduction. A failed comparison excludes all four strategies for that run. Remaining results may be biased. With no successful runs there is no ranking.</p>],
      ["Playback ended early",<p>Check whether any full loads remain. For a failed single run, the common timeline stops at the last shared valid step. Enable individual inspection to see how far each strategy got.</p>]
    ]},
    {title:"Glossary",topics:[
      ["Rock and evidence",<p><strong>Grade</strong> is grams of mineral per tonne. A <strong>block</strong> is one source of rock. A <strong>prior</strong> is a belief before evidence. A <strong>posterior</strong> is the updated belief. A <strong>hypothesis</strong> here is a possible level of survey reliability.</p>],
      ["Variation and comparisons",<p><strong>Variance</strong> describes squared spread. Its square root is the standard deviation (SD). <strong>SE</strong> estimates uncertainty in an average. <strong>Paired SE</strong> applies to the average difference. <strong>TS</strong> means Thompson sampling. <strong>RMSE</strong> means root mean square error.</p>]
    ]}
  ]
  function jump(id:string) {
    if(menu.current) menu.current.open=false
    document.getElementById(id)?.focus()
    document.getElementById(id)?.scrollIntoView({block:"start"})
  }
  const contents=<nav aria-label="Guide contents">{sections.map(({title,topics},i)=><div key={title}>
    <button onClick={()=>jump("chapter"+i)}>{title}</button>
    <details><summary aria-label={"Topics in "+title}>Topics</summary>
      {topics.map(([name],j)=><button key={j} onClick={()=>jump("topic"+i+"-"+j)}>{name}</button>)}
    </details>
  </div>)}</nav>
  return <article className="manual">
    <aside><h2>Contents</h2>{contents}</aside>
    <div><h1>Guide</h1>
      <p className="lead">Start with a survey, follow one load and compare the decisions behind it.</p>
      <details className="mobileContents" ref={menu}><summary>Guide contents</summary>{contents}</details>
      {sections.map(({title,topics},i)=><section key={title}>
        <h2 id={"chapter"+i} tabIndex={-1}>{title}</h2>
        {topics.map(([name,body],j)=><div key={j}>
          <h3 id={"topic"+i+"-"+j} tabIndex={-1}>{name}</h3>{body}
        </div>)}
      </section>)}
    </div>
  </article>
}
