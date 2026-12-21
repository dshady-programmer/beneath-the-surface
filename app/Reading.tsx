import { useState } from "react"
import { defaults, inspect } from "./scenarios.ts"
import { beliefVariance, initializeMixtureBelief, updateMixture, updateNormal } from "./simulation/posterior.ts"
import { rootMeanSquareError } from "./simulation/estimation.ts"
import { fmt, weight } from "./labels.ts"
import { Density } from "./Figures.tsx"

function Matched() {
  const [x,set]=useState(2)
  const p=inspect(defaults()).prepared
  if(!p.valid) return <p>Example unavailable</p>
  const mix=initializeMixtureBelief(p.config.blocks[0])
  const variance=beliefVariance(mix)
  const posterior=updateMixture(mix,x,1)
  const normal=updateNormal({mean:4,variance},x,1)
  return <section><h2>Can two beliefs start with the same mean and spread but respond differently?</h2>
    <p>Suppose the survey suggests 4 g/t. Give a precise estimate (Strong) a 90% chance and a less precise one (Weak) a 10% chance. Both centre on 4, so the mixture of N(4, 0.01) and N(4, 1) has variance 0.9 × 0.01 + 0.1 × 1 = 0.109. Move the slider to compare its response to one load with that of a single N(4, 0.109) belief.</p>
    <label>Illustrative observation {x} g/t · observation variance 1 (g/t)²<input type="range" min="-2" max="8" step=".1" value={x} onChange={e=>set(Number(e.target.value))}/></label>
    <button onClick={()=>set(2)}>Use 2 g/t</button>
    <p>Updated survey probabilities · Strong {weight(posterior.components[0].logWeight)} / Weak {weight(posterior.components[1].logWeight)}</p>
    <Density a={{kind:"normal",distribution:normal}} b={posterior} labels={["Normal posterior","Mixture posterior"]}/>
    <p>For the 2 g/t example, a load this far below 4 g/t fits the less precise survey better. Its probability rises and the two estimates move apart. Uncertainty about the block average increases for the mixture (variance about 0.2331) and decreases for the single Normal (about 0.0983). Equal starting means and variances can hide different assumptions.</p>
  </section>
}

function ErrorExercise() {
  const truth=[2,5,3]
  const examples=[[3.8,4.5,3.2],[3.8,5,3],[2.3,4.7,3.2]]
  const [estimates,set]=useState(examples[0])
  return <section><h2>How close are the estimates?</h2>
    <p>Suppose three blocks have true average grades of 2, 5 and 3 g/t. An overestimate in one block could cancel an underestimate elsewhere. Root mean square error (RMSE) avoids that cancellation by squaring each error. The first set of estimates gives errors of 1.8, −0.5 and 0.2 g/t. Their squares sum to 3.53. Divide by three and take the square root to return to g/t. Try your own estimates below.</p>
    <div className="fields">{estimates.map((v,i)=><label key={i}>{"ABC"[i]} · estimate {v} g/t<input type="range" min="0" max="7" step=".1" value={v}
      onChange={e=>set(estimates.map((old,j)=>j===i?Number(e.target.value):old))}/></label>)}</div>
    <div className="row">{examples.map((a,i)=><button key={i} onClick={()=>set(a)}>{a.join(", ")}</button>)}</div>
    <p className="lead">RMSE = {fmt(rootMeanSquareError(estimates,truth))} g/t</p>
    <p>Zero means exact agreement. Lower is closer, with no universal threshold. Error can increase after an observation. A better estimate need not yield a larger reward.</p>
  </section>
}

function Sources() {
  return <section className="sources">
    <h2>Model assumptions</h2>
    <p><strong>Data:</strong> All experiments use simulated grades. The presets use hypothetical values chosen by Peter Erinfolami. No measurements come from an actual mine.</p>
    <p>Each operation removes a fixed quantity of rock from one area of the mine, called a block. The rock available there is its reserve. A block must have enough rock for a full load.</p>
    <p>Grade is the concentration of a valuable mineral or element in the rock, expressed in grams per tonne (g/t). Each block has a constant mean grade that the strategies do not know. Individual load grades follow a Normal distribution around that mean, with a known observation variance for each block.</p>
    <p>Reward measures the valuable mineral or element contained in the rock before processing. Multiply the load’s grade by its mass in tonnes to get grams. The model does not estimate how much mineral processing would recover or how much profit a mine would make.</p>
    <h2>Limitations and further questions</h2>
    <p>The Normal distribution permits negative grades, which have no physical meaning. The model also does not account for spatial relationships between mining blocks, variable extraction quantities, processing recovery or operational costs.</p>
    <p>Further investigations could explore whether nearby blocks tend to have similar grades, how extraction quantities influence observation variability and how alternative probability distributions might better represent geological conditions.</p>
    <p>Real geological measurements would be necessary to assess these assumptions in practice.</p>
    <h2>Sources and references</h2>
    <p><strong>Course.</strong> Stanford’s <a href="https://pai.stanford.edu/">Probability for AI</a>.</p>
    <p><strong>Random numbers.</strong> <a href="https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp">MurmurHash3</a> sets up separate random streams. <a href="https://prng.di.unimi.it/xoshiro128starstar.c">xoshiro128**</a> generates reproducible draws.</p>
    <p><strong>Calculations.</strong> The formula from <a href="https://personal.math.ubc.ca/~cbm/aands/page_299.htm">Abramowitz and Stegun, 7.1.26</a> estimates the chance of a negative grade. <a href="https://doi.org/10.1002/zamm.19740540106">Neumaier summation</a> reduces rounding errors in totals.</p>
    <p><strong>Variation across runs.</strong> Kyle Siegrist’s <a href="https://www.randomservices.org/random/sample/Variance.html">The Sample Variance</a> explains how to estimate spread from a sample.</p>
    <h3>Geological illustration</h3>
    <p>The cutaway was created with OpenAI image generation for this project. It illustrates exploration at a fictional mine. The survey estimates come from the simulated scenario, independently of the artwork.</p>
  </section>
}

export function Reading({page}:{page:string}) {
  if(page==="About") return <article className="reading"><h1>About the project</h1>
    <p className="lead byline">Beneath the Surface <span>Peter Erinfolami</span></p>
    <p>Developed as a capstone project for Stanford’s Probability for AI course, Beneath the Surface is an interactive exploration of Bayesian learning and sequential decision-making under geological uncertainty.</p>
    <p>The project investigates how the reliability of prior information, observation variability and limited mining resources influence the balance between exploration and exploitation.</p>
    <p>I developed the research question and mathematical framework, designed the experiments and reviewed the application’s implementation. AI assistance was used for technical discussions, implementation, visual design, testing and documentation.</p>
    <Sources/></article>
  return <article className="reading"><h1>{page}</h1>
      <h2>What can one load tell us about a block?</h2>
      <p>A block is one area of the mine. Taking one load of rock reveals its grade, the concentration of valuable mineral in grams per tonne (g/t). Loads vary, so a single measurement cannot tell you the block’s exact average.</p>
      <p>The simulator fixes that average at θ*. Each load grade X is an independent draw from a bell-shaped Normal distribution centred on θ*, with known variance σ². The first load from a block has the same grade for every strategy that takes it, even if they reach it at different times. The same rule applies to each later load.</p>
      <p>The strategies cannot see θ*. A starting belief, or prior, describes plausible values θ for the block average. In the single Normal model its mean m is the survey estimate and its variance V measures uncertainty about that estimate. In N(mean, variance) the second number is always a variance.</p>
      <p className="formula">X | θ* ∼ N(θ*, σ²) · θ ∼ N(m, V)</p>
      <p>If loads differ widely, one measurement should move the estimate less. After a load of grade x, Bayesian updating weights each possible average by how well it predicts x (its likelihood). For this Normal model, the new belief, or posterior, combines m and x in proportion to their precisions. Precision is the reciprocal of variance. The primes mark updated values.</p>
      <p className="formula">V′ = 1 / (1/V + 1/σ²)<br/>m′ = V′ (m/V + x/σ²)</p>
      <p>How much should we trust the survey? A mixture gives each possible level of reliability j its own probability wⱼ, estimate mⱼ and variance Vⱼ. Predicting a load involves both uncertainty about the block average and variation between loads, so the variances add. Multiply each weight by the predicted density at x, then divide by the sum to get probabilities totalling one. Use the same pre-load beliefs for every prediction and update.</p>
      <p className="formula">w′ⱼ ∝ wⱼ N(x | mⱼ, Vⱼ + σ²)<br/>μ = Σ wⱼ mⱼ<br/>Var(θ) = Σ wⱼ [Vⱼ + (mⱼ − μ)²]</p>
      <p>The combined mean μ averages the estimates using their weights. Total variance includes uncertainty within each hypothesis and disagreement between them. To choose where to dig, hierarchical Thompson sampling draws one hypothesis per available block using its current probability, then one possible average grade under that hypothesis. It chooses the block with the highest draw.</p>
    <Matched/>
    <section><h2>Reward and opportunity cost</h2>
      <p>A lucky load can make a risky choice look good. To separate the choice from the luck, multiply the tonnes taken from each block by its true average grade. Compare this expected total with the best possible plan for the same number of loads.</p>
      <p>Each operation takes q tonnes. A block can supply only as many full loads as fit in its reserve. The informed planner (oracle) takes the highest available true average grade first. Replacing one load with a richer available alternative increases expected grams by q times the difference in grades. Even if all remaining averages are negative, the model requires the same number of operations.</p>
      <p className="formula">R = Σ qx · M = Σ qnᵢθᵢ* · G = O − M</p>
      <p>R adds up the mineral contained in the loads before processing, using each measured grade x. M uses the number of loads nᵢ from each block i and its true average θᵢ*. O is the oracle’s expected total. The gap G is pseudo-regret, the expected grams forgone. R can exceed O by chance. G can shrink as the strategy catches up. The calculation compares differences in load counts directly to preserve small gaps.</p>
    </section>
    <ErrorExercise/>
    <>
      <p className="formula">RMSE = √[Σ (mᵢ − θᵢ*)² / B]</p>
      <p>Here mᵢ is the current estimate for block i. Each of the B blocks counts equally, including blocks that were never selected or ran out of rock. Repeated simulations average the final RMSE values, one per successful run.</p>
      <h2>Paired comparisons</h2>
      <p>How much does the difference between two strategies vary across runs? For each successful run, subtract the reference reward from the candidate reward. Reverse the order for pseudo-regret so a positive difference still favours the candidate. Pairing preserves the effect of using the same sequences of grades. Let yᵢ be one such difference and ȳ the average of S differences.</p>
      <p className="formula">s = √[Σ (yᵢ − ȳ)² / (S − 1)] · SE = s / √S</p>
      <p>For differences of 10, 5 and 15 g, the mean is 10 g. The sample standard deviation (SD), s, measures variation across pairs and equals 5 g. The paired standard error (SE) estimates uncertainty in the average difference and equals 5/√3 g. Both estimates require at least two pairs. They can be unstable with few runs. If some runs fail, the remaining runs may give a biased picture.</p>
      <details><summary>Numerical reliability</summary><div className="annotation">
      <p>To keep large errors from overflowing when squared, the calculation rescales them and restores the scale after taking the root. For a single Normal belief or mixture component, the allowed variances give Vₙ ≥ 10⁻¹²/(1+n) after n observations. The model lets uncertainty fall below the minimum starting variance. It stores hypothesis probabilities as logarithms so a tiny probability can grow again with new evidence, even when conversion to an ordinary probability rounds it to zero. A starting probability of exactly zero stays zero. If an update exceeds the numerical range, that simulation stops. The calculation tracks rounding errors when adding rewards to help preserve small contributions.</p></div></details>
    </>
    <Sources/>
  </article>
}
