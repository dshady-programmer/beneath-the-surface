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
        <li>Open Quick start. Compare the two estimates of grade, the concentration of valuable mineral in grams per tonne of rock (g/t).</li>
        <li>Choose Make a prediction to explain which strategy you expect to do best, or select Run without prediction.</li>
        <li>Pause after the first operation. Compare the measured grade with the survey estimate. Did the estimate move towards the measurement?</li>
        <li>Choose Interpret to see how much mineral each strategy’s rock contained. The simulation ends at extraction and does not model recovery during processing.</li>
      </ol><div className="row"><button className="primary" onClick={()=>open(0)}>Quick start →</button><button onClick={configure}>Configure experiment</button></div></>],
      ["Finding your way",<p>Use Experiment to return to your current step. On a phone, open the menu beside the title. Back and Forward revisit sections within the session. Reloading clears the experiment.</p>]
    ]},
    {title:"Understanding each simulated scenario",topics:presets.map((p,i)=>[p.name,
      <><p>{investigations[i].situation}</p><button onClick={()=>open(i)}>Open {p.name}</button></>])},
    {title:"Configuring an experiment",topics:[
      ["Choose a starting point",<p>In Experiment → Configure, select a scenario. Read the question and open Full scenario briefing to compare reserves and estimates. Open Original scenario settings to check the unedited values, including the true average grades hidden from the strategies. Use Customize scenario to jump to the selected block.</p>],
      ["Set limits and edit blocks",<p>Each operation takes a fixed number of tonnes from one block. Divide its available rock (reserve) by the tonnes per operation and round down. For example, 250 tonnes allow two operations at 100 tonnes each. The last 50 tonnes cannot be combined with another block’s rock. Choose a block by name, edit a value and check the updated capacity in Compare blocks. Use Add block for another choice. Remove block discards its inputs.</p>],
      ["Describe uncertainty",<p>Increase observation variance to make grades vary more between extractions. Increase prior variance to express less certainty about the block’s average grade. In Reliability hypotheses, add a possible survey reliability and give it a share of the total weight. Reduce another weight so the sum stays at one. Compare the two curves below the fields. Matching the starting spread helps isolate differences in shape.</p>]
    ]},
    {title:"Making predictions",topics:[
      ["Choose a measure",<p>Open Predict before running. For realized reward, predict whose extracted rock will contain the most mineral in total. For pseudo-regret, predict whose choices will come closest in expected grams to a plan that knows every block’s true average grade. With several simulations, compare averages.</p>],
      ["State your reasoning",<p>Select a strategy, say how sure you are from 0% to 100% and give a reason. Record and run saves it with this experiment. Skip and run leaves the question open. Changing settings clears a pending prediction.</p>]
    ]},
    {title:"Running a simulation",topics:[
      ["Start and pause",<p>Set Simulations to 1 and choose Run experiment. At operation zero, no rock has been taken. The curves show the starting beliefs about the blocks’ average grades. The app computes four histories in short background steps, then plays the recorded choices. Pause holds your place. With reduced motion, press Play to begin.</p>],
      ["Return or restart",<p>Leaving Execute pauses playback. Resume with Play. First returns to operation zero. Rerun with the same settings preserves the seed, block order and internal block identifiers, reproducing the results. The new run replaces the old one after confirmation.</p>],
      ["Rebuild a scenario",<p>Presets keep their block identifiers. Blocks you add receive new ones, which affect their simulated grades. If you rebuild a custom scenario after reloading, matching the visible settings and seed may therefore give different results.</p>]
    ]},
    {title:"Reading the simulation workspace",topics:[
      ["Control the timeline",<><p>Choose a strategy below the timeline. Use 1× for one operation per second, 2× or 4× to move faster. Drag the slider or press the arrow keys for a particular operation. The moving indicator shows elapsed time. The number shows the last complete operation.</p><figure><div className="excerpt" tabIndex={0} role="region" aria-label="Recorded controls example"><img src={timeline} alt="Playback at operation one, with controls to pause, step through recorded operations and change speed."/></div><figcaption>From left to right, jump to the start, step back, play or pause, step forward and jump to the end. The dot shows position.</figcaption></figure></>],
      ["Read a decision",<p>Open Why this choice? to see the information available before extraction. Thompson sampling (TS) draws one possible average grade per available block. Compare that draw with Observed grade, measured only after extraction. Multiply that grade by the tonnes extracted to find how many grams of mineral the rock contains.</p>],
      ["Inspect reserves",<p>Under Rock remaining, compare the tonnes left with the number of operations each block can still support. Select a block to keep its chart in view even when the strategy digs elsewhere. Switch Follow chosen block back on to track decisions again.</p>]
    ]},
    {title:"Understanding and comparing charts",topics:[
      ["Read a belief",<><p>In Beliefs, use Before vs after to isolate one observation. Choose Prior vs posterior to compare the starting belief (prior) with the updated belief (posterior) after all operations so far. The horizontal axis is a possible average grade. Compare where the curves concentrate and how widely they spread.</p><figure><div className="excerpt" tabIndex={0} role="region" aria-label="Recorded chart example"><img src={density} alt="Hierarchical TS in the misleading survey. The blue prior centres on 4 g/t. The updated mean is about 3.79 g/t."/></div><figcaption>First extraction in the simulated survey. The blue dashed line shows the belief before extraction. The shaded curve has more spread after it. Look at the variance beside each mean.</figcaption></figure></>],
      ["Compare two blocks",<p>Choose Compare blocks. Pick two different blocks using the selectors. Their axes match at that operation. Switch strategies without moving the timeline. A block that was untouched this turn can still differ from its initial prior. Expand Belief moments and evidence for more precise values.</p>],
      ["Check the numbers",<p>Use View numerical table for plotted samples. On narrow screens, focus the table and scroll sideways. A very narrow peak can exceed the chart’s resolution. Check the mean and variance in the table or switch to one block.</p>]
    ]},
    {title:"Interpreting results and performance metrics",topics:[
      ["Follow mineral and opportunity cost",<p>Open Outcomes to compare totals across all blocks. Realized reward (R) uses measured grades. Expected reward (M) evaluates those same choices using true block averages. Oracle reward (O) shows the highest expected total under the same limits. Expand “How are these rewards calculated?” for a worked example.</p>],
      ["Compare learning and reward",<p>Select RMSE to see how far the estimated grades are from the true block averages. Large errors count more because they are squared. In Interpret, check whether the strategy with the smallest error also chose rock containing the most mineral.</p>]
    ]},
    {title:"Running repeated simulations",topics:[
      ["Test consistency",<p>In Configure, raise Simulations above one. If only the count changes, the earlier simulations are reproduced before additional ones are generated. In Execute, the bar tracks computational work. The count shows successfully completed simulations. Use Pause execution and Resume to continue the same experiment. Cancel stops the calculation without a final comparison. Read the successful count before comparing averages. Open How to read SD and SE to distinguish variation across runs from uncertainty in the average.</p>],
      ["Compare strategies in pairs",<p>In Compare two strategies choose Reference and Candidate. Both strategies face the same sequence of grades for each block in each run. Positive improvement favours the candidate. The paired standard error estimates how much the average improvement would vary across fresh batches of runs. It cannot predict which strategy will lead in the next run.</p>]
    ]},
    {title:"Guided investigations",topics:[...investigations.map((story,i)=>[story.question,
      <><p>{story.watch} {story.prediction}</p><button onClick={()=>open(i)}>Investigate {presets[i].name}</button></>]),
      ["Change one thing",<p>Copy settings to draft after a run. Adjust one observation variance, keep the blocks, order and seed, then run again. Switching to a different preset also changes the random draws.</p>],
      ["Try the worked examples",<><p>Move the observation slider to see two beliefs with equal starting spread respond differently. Then adjust three estimates to see how large errors affect RMSE.</p><button onClick={math}>Open Mathematics</button></>]
    ]},
    {title:"Troubleshooting",topics:[
      ["Run is unavailable",<p>Choose Review first error in Configure. Follow the highlighted field, including errors on another block. Complete missing entries, check the variance bounds and make the weights sum to one. A warning allows a run. An error requires a correction.</p>],
      ["Missing results or failed simulations",<p>In Execute open Failure diagnostics. Check for extremely large grades, very small variances or a large gap between the survey estimate and the true average. A failed comparison excludes all four strategies for that run. Remaining results may be biased. With no successful runs there is no ranking.</p>],
      ["Playback ended early",<p>Check whether any block can support another operation. For a failed single run, the common timeline stops at the last shared valid step. Enable individual inspection to see how far each strategy got.</p>]
    ]},
    {title:"Glossary",topics:[
      ["Rock and evidence",<p><strong>Grade</strong> is the concentration of a valuable mineral or element in rock, expressed here in grams per tonne. A <strong>block</strong> is one area of the mine. Its <strong>reserve</strong> is the available rock in tonnes. A <strong>prior</strong> is a belief before evidence. A <strong>posterior</strong> is the updated belief. A <strong>hypothesis</strong> here is a possible level of survey reliability.</p>],
      ["Variation and comparisons",<p><strong>Variance</strong> measures spread using squared distances from the mean. Its square root, the standard deviation (SD), gives spread in the original units. <strong>Standard error (SE)</strong> estimates uncertainty in an average. <strong>Paired SE</strong> applies to the average of differences within runs. <strong>TS</strong> means Thompson sampling. <strong>RMSE</strong> means root mean square error.</p>]
    ]}
  ]
  function jump(id:string) {
    if(menu.current) menu.current.open=false
    document.getElementById(id)?.focus()
    document.getElementById(id)?.scrollIntoView({block:"start"})
  }
  function contents(mobile=false) {
    return <nav aria-label="Guide contents">{sections.map(({title,topics},i)=><div key={title}>
    <button onClick={()=>jump("chapter"+i)}>{title}</button>
    {mobile ? topics.map(([name],j)=><button className="topic" key={j} onClick={()=>jump("topic"+i+"-"+j)}>{name}</button>) :
      <details><summary aria-label={"Topics in "+title}>Topics</summary><div className="annotation">
        {topics.map(([name],j)=><button key={j} onClick={()=>jump("topic"+i+"-"+j)}>{name}</button>)}
      </div></details>}
  </div>)}</nav>
  }
  return <article className="manual">
    <aside><h2>Contents</h2>{contents()}</aside>
    <div><h1>Guide</h1>
      <p>A block is an area of the mine where you can take rock. A survey estimates how much valuable mineral a tonne contains on average. Your task is to choose where to dig before you know the grade of the rock you will extract.</p>
      <details className="mobileContents" ref={menu}><summary>Guide contents</summary><div className="annotation">{contents(true)}</div></details>
      {sections.map(({title,topics},i)=><section key={title}>
        <h2 id={"chapter"+i} tabIndex={-1}>{title}</h2>
        {topics.map(([name,body],j)=><div key={j}>
          <h3 id={"topic"+i+"-"+j} tabIndex={-1}>{name}</h3>{body}
        </div>)}
      </section>)}
    </div>
  </article>
}
