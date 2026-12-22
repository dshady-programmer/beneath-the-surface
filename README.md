# Beneath the Surface

*Bayesian decision-making under geological uncertainty*

**[Open the interactive laboratory](https://beneath-the-surface-roan.vercel.app/)**

During my undergraduate training in Mining Engineering, I was introduced to the role of mineral exploration in estimating the quantity and quality of a mineral resource. I became particularly interested in how much reliance to place on these estimates when the information obtained as mining progresses differs from what the initial investigation suggested.

Suppose a geological survey suggests that the rock in one section of a mine, Block A, contains an average of 4 grams of a valuable mineral per metric ton of rock. For Block B, the estimate is 2 grams per metric ton. This concentration is referred to as the *grade* and is expressed here in grams per metric ton (g/t).

**If the first 100 metric tons extracted from A have a grade of 1.93 g/t, would you continue extracting from A or try B?**

![A drilling rig, excavator and haul truck above a cross-section of rock formations at a fictional mine](app/ore-section.webp)

*Figure 1. Geological cross-section from the laboratory. The illustration provides context for the extraction problem. All grades and reserves in the experiments are simulated.*

I may have extracted rock from a relatively low-grade portion of A, or the survey may have overestimated the average grade of the entire block. I could continue extracting from A to get a better estimate. In doing so, however, I would be using up the very opportunities I have to investigate B.

I developed **Beneath the Surface** to investigate how the reliability of prior information, the variability of observed grades and the limited opportunities for extraction influence this choice between exploration and exploitation.

## Investigating the decision

Open **Guide** from the application's navigation menu for help configuring an experiment, working through the guided investigations and interpreting the results. **Quick start** opens the *Misleading geological survey* scenario described above. You can record a prediction before running the experiment and revisit it alongside the results.

Try pausing after the first extraction. Switch between Standard and Hierarchical Thompson sampling and compare the estimates before and after observing the same grade. As you step through the subsequent decisions, notice how a strategy’s choice determines which block it learns about.

## What does an extraction tell us?

For each block $i$, I specify a fixed underlying mean grade $\theta_i^*$ which is known to the simulator and hidden from the strategies. The observed grade $X_{ir}$ on the $r$th extraction from that block follows a Normal distribution with known variance $\sigma_i^2$.

$$
X_{ir}\mid\theta_i^* \sim \mathcal{N}(\theta_i^*,\sigma_i^2).
$$

There are two sources of uncertainty to consider. Even if I knew the average grade of a block, the grade of the rock extracted on different occasions would vary. This is what $\sigma_i^2$ describes. My uncertainty about the average grade itself is represented by a probability distribution, initially referred to as the *prior*.

With a Normal prior of mean $m$ and variance $V$, an observation $x$ revises the estimate of the mean to

$$
m' = m + \frac{V}{V+\sigma^2}(x-m).
$$

The fraction determines how much of the difference between the observed and estimated grades is reflected in the revised estimate. If the survey is considered very reliable, $V$ is small relative to $\sigma^2$ and an individual observation has little influence.

### How reliable is the survey?

In adopting a single Normal prior, I still had to decide how much confidence to place in the survey. This led me to consider whether I could account for uncertainty in that decision as well.

In the hierarchical model, each block has several possible levels of survey reliability. They share the same initial estimate of grade but assign different variances to it. As observations become available, each hypothesis gains or loses weight according to how well it predicted the observation. The estimate within each hypothesis is also updated. Both calculations use the information available immediately before the extraction.

![Prior and posterior density curves for the mean grade of Block A, showing a wider distribution after the first observation](app/manual-density.png)

*Figure 2. Following the first extraction from A, the single Normal estimate falls from 4 to 3.9796 g/t. The hierarchical estimate shown here falls to 3.794 g/t. The probability assigned to the less reliable survey hypothesis rises from 10% to 18.34%.*

In this instance, obtaining more information actually increased the uncertainty about the mean grade. Within each hypothesis the variance decreased, but the two estimates moved apart and the more dispersed component gained weight. The overall variance increased from 0.109 to approximately 0.2532 (g/t)².

The [mathematical formulation and derivations](MATHEMATICS.md) cover the sequential updates, the probability assigned to each hypothesis, the variance of the resulting mixture and the evaluation of extraction decisions.

## Choosing the next block

Each operation removes a fixed quantity of rock. A block remains available only while it contains enough rock for another operation. Each strategy stops when the operation budget is exhausted or no block can supply that quantity.

| Strategy | Basis for selecting a block |
|---|---|
| Random | Select any available block with equal probability. |
| Greedy | Select the block with the highest current estimate of mean grade under the single Normal model. |
| Standard Thompson sampling | Draw a possible mean grade from each available block's current Normal distribution and select the block with the highest draw. |
| Hierarchical Thompson sampling | For each available block, draw a reliability hypothesis according to its current probability, then draw a possible mean grade under that hypothesis. Select the block with the highest draw. |

Both Thompson sampling strategies draw possible **block averages**. The grade of the rock extracted is observed only after the choice has been made. It provides evidence about the selected block alone.

## An illustrative experiment

In the *Misleading geological survey* scenario, the underlying means reverse the ordering suggested by the survey. This is deliberate. It allows me to examine what happens when a strategy starts with a precise but inaccurate estimate.

| Parameter | Block A | Block B |
|---|---:|---:|
| Survey estimate (g/t) | 4 | 2 |
| Underlying mean grade (g/t) | 2 | 5 |
| Observation variance (g/t)² | 1 | 1 |
| Available rock (metric tons) | 10,000 | 10,000 |

Each strategy had 100 operations of 100 metric tons each. I compared two prior specifications using **200 paired simulations per comparison**, with the preset seed **42**. Within each simulation, the strategies had access to the same sequence of observations for each block. For example, the first extraction from B gave the same grade to every strategy that tried B, irrespective of when it did so.

- **Original priors.** The single Normal prior had variance 0.01. The hierarchical prior assigned probabilities of 0.9 and 0.1 to variances of 0.01 and 1, respectively.
- **Moment-matched priors.** Since the components shared a mean, the mixture's starting variance was $0.9(0.01)+0.1(1)=0.109$. I used this variance for the single Normal prior while retaining the same mean. The hierarchical prior was unchanged.

### How I assessed the decisions

**Realized reward** measures the mineral contained in the extracted rock, in grams, before processing. It is calculated using the observed grades. To assess the allocation of operations separately from chance variation in those grades, the simulator also evaluates the same choices using the blocks' underlying means. **Pseudo-regret** is the difference between the highest expected reward attainable with knowledge of those means and the expected reward of the actual choices, subject to the same extraction constraints.

All 200 simulations in each comparison completed successfully. Each entry below is an average per simulation.

| Prior setup | Strategy | Operations in B | Realized reward (g) | Pseudo-regret (g) |
|---|---|---:|---:|---:|
| Original | Random | 49.86 | 35,049.63 | 15,042.00 |
| Original | Greedy | 0.00 | 20,100.34 | 30,000.00 |
| Original | Standard Thompson sampling | 0.00 | 20,100.34 | 30,000.00 |
| Original | Hierarchical Thompson sampling | 91.63 | 47,427.17 | 2,511.00 |
| Matched | Random | 49.86 | 35,049.63 | 15,042.00 |
| Matched | Greedy | 0.60 | 20,290.86 | 29,820.00 |
| Matched | Standard Thompson sampling | 66.86 | 40,093.55 | 9,942.00 |
| Matched | Hierarchical Thompson sampling | 91.63 | 47,427.17 | 2,511.00 |

### What changed when I matched the starting uncertainty?

What I found particularly interesting was that Standard Thompson sampling, despite allowing for exploration, never selected B in the original 200 simulations. To put this into perspective, suppose the 100 observations from A averaged exactly 2 g/t. With the original prior, the survey estimate carries as much weight as those 100 observations combined. Even after using up the entire budget, the revised estimate for A would be 3 g/t, still higher than the estimate of 2 g/t for the untested block B.

With the larger starting variance, Standard Thompson sampling allocated an average of 66.86 operations to B. The mean realized reward difference favoring hierarchical sampling fell from 27,326.83 g to 7,333.62 g. The corresponding paired standard errors were 172.27 g and 212.40 g, calculated from the reward differences within each simulation.

These standard errors describe the precision of the estimated mean differences under the stated conditions. They say little about what to expect in a different geological setting. Matching the initial means and variances also leaves differences in distribution shape and in how each model responds to subsequent observations. The remaining difference cannot be attributed solely to the updating of the hypothesis weights.

## Limitations and further investigation

These illustrative runs use simulated data and a preset seed. They provide no independent validation against an operating mine. The Normal model permits negative grades, which have no physical meaning. The model treats blocks independently, assumes a constant extraction quantity and excludes operating costs and mineral recovery. A greater quantity of contained mineral does not necessarily translate to a more profitable operation.

I would like to investigate how an observation from one block could inform estimates for neighboring blocks, and how the quantity of rock extracted affects the variability of the grade measured. Both questions would require geological measurements to assess how well the assumptions represent conditions at an actual mine.

## Implementation and reproducibility

The [simulation engine](app/simulation/) is written in TypeScript and runs independently of the React interface. It separates the geological environment from the information available to the strategies. A single simulation retains the sequence of decisions and belief updates for playback. Repeated simulations summarize performance across successful runs and preserve the pairing between strategies.

The seed, simulation index, stream purpose and block or strategy identifier determine separate random streams. **Rerun with the same settings** retains the configuration, block identifiers and ordering. Presets retain stable identifiers. Rebuilding a custom scenario after reloading can assign new identifiers to added blocks, so matching the visible settings and seed alone may give different results.

### Running locally

Use Node.js 24 and npm from the repository root. The local development server uses Vite.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. In a separate terminal, run the [automated tests](tests/) and TypeScript checks.

```sh
npm test
npm run typecheck
```

The tests include comparisons of sequential and batch Bayesian updates, reserve constraints, strategy decisions, paired summaries and reproducibility.

## Project background and acknowledgments

Beneath the Surface began as my final project for Stanford’s [Probability for AI](https://pai.stanford.edu/) course. I used the website starter provided by the course, developed the research question and mathematical framework, designed the experiments and reviewed the implementation.

I used ChatGPT and Codex for mathematical discussions, implementation, visual design, testing and documentation. The geological illustration was created with OpenAI's image generation tools. The [design guidelines](DESIGN_GUIDELINES.md) draw on Koladele Olaitan's [Unvibe](UNVIBE.md) recommendations.

**Peter Erinfolami**
