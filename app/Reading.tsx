import { useState } from "react"
import { defaults, inspect, presets } from "./scenarios.ts"
import { beliefVariance, initializeMixtureBelief, updateMixture, updateNormal } from "./simulation/posterior.ts"
import { rootMeanSquareError } from "./simulation/estimation.ts"
import { fmt, names, rules, weight } from "./labels.ts"
import { STRATEGIES } from "./simulation/campaign.ts"
import { Density, Table } from "./Figures.tsx"

function Matched() {
  const [x,set]=useState(2)
  const p=inspect(defaults()).prepared
  if(!p.valid) return <p>Example unavailable</p>
  const mix=initializeMixtureBelief(p.config.blocks[0])
  const variance=beliefVariance(mix)
  const posterior=updateMixture(mix,x,1)
  const normal=updateNormal({mean:4,variance},x,1)
  return <section><h2>Do matching moments imply matching beliefs?</h2>
    <p>Two surveys can agree on an average and its uncertainty yet disagree about how likely a surprising load is. Move the slider to compare them. Start with 90% N(4, 0.01) and 10% N(4, 1). The shared centre gives mean 4 and variance 0.9 × 0.01 + 0.1 × 1 = 0.109. Compare N(4, 0.109). The second parameter is variance.</p>
    <label>Illustrative observation {x} g/t · noise variance 1 (g/t)²<input type="range" min="-2" max="8" step=".1" value={x} onChange={e=>set(Number(e.target.value))}/></label>
    <button onClick={()=>set(2)}>Use 2 g/t</button>
    <p>Updated probabilities · Strong {weight(posterior.components[0].logWeight)} / Weak {weight(posterior.components[1].logWeight)}</p>
    <Density a={{kind:"normal",distribution:normal}} b={posterior} labels={["Normal posterior","Mixture posterior"]}/>
    <p>At 2 g/t, the weak component assigns more density to the observation. Its probability rises. The two updated means separate, so total mixture variance rises to about 0.2331 while Normal variance falls to 0.0983. Matching the first two moments controls initial spread without matching shape or guaranteeing a better decision.</p>
  </section>
}

function ErrorExercise() {
  const truth=[2,5,3]
  const examples=[[3.8,4.5,3.2],[3.8,5,3],[2.3,4.7,3.2]]
  const [estimates,set]=useState(examples[0])
  return <section><h2>How close are the estimates?</h2>
    <p>These three sliders are a worked exercise, independent of extraction history. For truth (2, 5, 3) the first example gives signed errors (1.8, −0.5, 0.2). Their squares sum to 3.53. Divide by three, then take the square root.</p>
    <div className="fields">{estimates.map((v,i)=><label key={i}>{"ABC"[i]} · estimate {v} g/t<input type="range" min="0" max="7" step=".1" value={v}
      onChange={e=>set(estimates.map((old,j)=>j===i?Number(e.target.value):old))}/></label>)}</div>
    <div className="row">{examples.map((a,i)=><button key={i} onClick={()=>set(a)}>{a.join(", ")}</button>)}</div>
    <p className="lead">RMSE = {fmt(rootMeanSquareError(estimates,truth))} g/t</p>
    <p>Zero means exact agreement. Lower is closer, with no universal threshold. Error can increase after an observation. A better estimate need not yield a larger reward.</p>
  </section>
}

function Sources() {
  return <section><h2>Sources and assumptions</h2>
    <p>Data: Simulated Normal observations from hypothetical settings chosen by Peter Erinfolami. No field dataset or calibration. The AI-assisted geological illustration shows a conceptual survey. It encodes no depth or spatial dependence.</p>
    <p>A Normal distribution can produce negative grades. These are possible in the simulation even though a real mineral content cannot be negative. Tonnage and operation cost are fixed. Reward describes simulated contained grams, before processing or recovery, with no monetary interpretation.</p>
    <p>Open questions include how spatial dependence and sampling scale affect variability, how to model barren ore and positive grades, and how costs, voluntary stopping, variable productivity and real mine validation might change the analysis.</p>
    <p>Random streams use <a href="https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp">MurmurHash3</a> and <a href="https://prng.di.unimi.it/xoshiro128starstar.c">xoshiro128**</a>. The negative-grade warning uses <a href="https://personal.math.ubc.ca/~cbm/aands/page_299.htm">Abramowitz and Stegun 7.1.26</a>.</p>
    <p><a href="https://pai.stanford.edu/">Probability for AI</a> · <a href="https://doi.org/10.1002/zamm.19740540106">Neumaier summation</a> · <a href="https://www.randomservices.org/random/sample/Variance.html">Sample variance, Kyle Siegrist</a></p>
  </section>
}

export function Reading({page}:{page:string}) {
  if(page==="About") return <article className="reading"><h1>About the project</h1>
    <p className="lead">Beneath the Surface · Peter Erinfolami</p>
    <p>A final project for Stanford’s Probability for AI course. How do uncertainty, misleading survey information and finite resources affect sequential decisions?</p>
    <p>Peter developed the question and mathematical model, chose the experiments and reviewed the design and implementation. AI assistance included technical discussion, implementation, illustration, testing and documentation. Peter approved the warm editorial direction using an AI-generated reference.</p>
    <Sources/></article>
  return <article className="reading"><h1>{page}</h1>
      <p className="lead">What can one extraction tell us about a hidden mean?</p>
      <h2>One observation per operation</h2>
      <p>Two loads from the same block can have different grades. A single load only hints at what the next one might contain. Each block has a fixed true mean θ* and known observation variance σ². Conditional on truth, successive average grades X follow independent Normal draws. Each strategy sees the same nth observation from that block, wherever it falls in the campaign.</p>
      <p className="formula">X | θ* ∼ N(θ*, σ²) · θ ∼ N(m, V)</p>
      <p>A noisy load should influence your estimate less than a precise measurement. Multiplying the prior density by the likelihood adds precision, the reciprocal of variance. The posterior mean is a precision-weighted average.</p>
      <p className="formula">V′ = 1 / (1/V + 1/σ²)<br/>m′ = V′ (m/V + x/σ²)</p>
      <p>What if the survey itself is unreliable? Give each explanation a weight based on how well it predicted the grade. For reliability hypothesis j, the predictive observation has variance Vⱼ + σ². Calculate every likelihood and component update from the same old beliefs. Normalize the new weights together.</p>
      <p className="formula">w′ⱼ ∝ wⱼ N(x | mⱼ, Vⱼ + σ²)<br/>μ = Σ wⱼ mⱼ<br/>Var(θ) = Σ wⱼ [Vⱼ + (mⱼ − μ)²]</p>
      <p>Hierarchical Thompson sampling draws a component according to its probability, then one mean from that Normal. Averaging component draws would change the distribution.</p>
    <Matched/>
    <section><h2>Reward and opportunity cost</h2>
      <p>A rich load can come from a poor choice by chance. To judge the allocation, compare what you would expect from the chosen blocks with what an informed planner could obtain. Each operation extracts q tonnes. Capacity is the whole part of reserve divided by q. A block’s true mean stays fixed. The oracle fills the highest grades first, even when the remaining grades are negative. Exchanging an operation for available higher grade improves the objective by q times the grade difference.</p>
      <p className="formula">R = Σ qx · M = Σ qnᵢθᵢ* · G = O − M</p>
      <p>R is realized, M is expected for the actual allocation and O is optimal expected reward at the same operation count. Noise can lift R above O. Matched allocation differences preserve small regret lost in rounded subtraction. Regret can fall as the allocation catches up.</p>
    </section>
    <ErrorExercise/>
    <>
      <p className="formula">RMSE = √[Σ (mᵢ − θᵢ*)² / B]</p>
      <p>All configured blocks receive equal weight. Scale signed errors by their largest magnitude before squaring and restore scale after the root. For opposite extremes halve operands before subtracting if necessary. Repeated runs summarize individual final RMSE values.</p>
      <h2>Paired comparisons</h2>
      <p>Would the difference persist across new sequences of loads? Compare strategies on the same simulated conditions before averaging. Form candidate minus reference rewards or reference minus candidate regret inside each successful pair. Positive covariance can reduce variance of differences. For S successful simulations estimate spread and uncertainty separately.</p>
      <p className="formula">s = √[Σ (yᵢ − ȳ)² / (S − 1)] · SE = s / √S</p>
      <p>Subtract a common origin and scale deviations before computing spread. For differences 10, 5, 15 g the mean is 10 g, SD 5 g and SE 5/√3 g. These are descriptive estimates. Excluding even one numerical failure can introduce selection bias.</p>
      <details><summary>Numerical reliability</summary>
      <p>Configured variances give Vₙ ≥ 10⁻¹²/(1+n). No posterior floor is applied. Log weights are normalized after subtracting common offsets. Exact zero has log −∞. A finite log weight can remain meaningful even when conversion to ordinary probability underflows. Unrepresentable evidence stops the simulation. Compensated sums retain small signed rewards where possible.</p></details>
    </>
    <Sources/>
  </article>
}
