# Beneath the Surface • User guide

Peter Erinfolami’s Probability for AI laboratory explores extraction under geological uncertainty. All scenarios and observations are simulated. None are calibrated to a field site. This guide accompanies the integrated Guide and Mathematics pages. Those pages run locally without fetching this file.

## Start an investigation

1. Read **Introduction**. A block is an area of the mine. Each operation takes a fixed number of tonnes of rock from one block and reveals its grade. Grade is the concentration of a valuable mineral or element, expressed here in grams per tonne of rock (g/t). The simulation counts grams in the rock before processing. It does not estimate the amount recovered.
2. **Quick start** opens a briefing for the misleading survey. Select Make a prediction or Run without prediction. The example uses one run with the specified Normal baseline and preserves your custom draft. Seed 42 is for teaching.
3. Alternatively, open **Experiment → Configure**. Choose a scenario. Read Original scenario settings, edit a draft or run directly.
   Configure keeps the controls, units, capacity, invalid entries and warnings visible. Select **Tonnes per operation and capacity** for the maximum number of operations or **Random seed and reproducibility** for replay guidance. **How the two starting beliefs compare** explains matching. At the block editor, open **How observed grades vary** or **How survey reliability and weights affect learning**. Press Enter or Space on a focused heading to show or hide its explanation.
4. **Predict** records a metric, strategy, confidence from 0 through 100 and rationale. Skip to run without one. Changing an input clears an unsubmitted prediction. A submitted prediction stays with its execution. These exercises are separate from the owner's research predictions.
5. **Execute** runs all four campaigns. **Interpret** shows final outcomes and a question to consider. An early visit asks before revealing the outcome. Once you reach the end or accept the prompt, rewinding never asks again for that experiment.

In-app navigation preserves the current experiment in memory. Browser Back and Forward move between visited sections within this session. Going back beyond your first visit can leave the app. Leaving Execute pauses an active computation or playback. Return through Experiment and resume explicitly. Closing or refreshing the page clears this session. Starting another execution replaces the previous result after confirmation.

## Simulated scenarios

All preset operations use 100 tonnes. The Normal prior has variance 0.01. The two hypotheses start with probabilities 0.9 and 0.1 and variances 0.01 and 1. Each block shares its centre across these beliefs. Grade is measured in g/t and variances in (g/t)².

| Scenario | Truth | Prior centres | Noise variance | Capacity in operations | Budget |
|---|---|---|---:|---|---:|
| Misleading geological survey | 2, 5 | 4, 2 | 1 | 100, 100 | 100 |
| Reliable geological survey | 2, 5 | 2, 5 | 1 | 100, 100 | 100 |
| High observation variability | 2, 5 | 4, 2 | 9 | 100, 100 | 100 |
| Limited operation budget | 2, 5 | 4, 2 | 1 | 100, 100 | 10 |
| Finite reserves | 2, 5 | 4, 2 | 1 | 100, 20 | 100 |
| Capacity-aware oracle | 4, 5, 2 | 4, 5, 2 | 1 | 40, 80, 50 | 100 |

Investigate misleading beliefs, accurate beliefs, noisier evidence, fewer learning opportunities and early depletion. The oracle exercise is separate. Its optimal 20 operations from A and 80 from B yield 48,000 g in expectation. This is a mathematical benchmark.

Custom begins with editable misleading-survey settings. Preset IDs are stable and specific to the preset. To hold the streams fixed while changing a parameter, edit the same draft and keep the seed, IDs and order. Restore original defaults replaces edits. The previous execution remains available until another run begins. Customize this scenario copies executed inputs into the draft.

## Configure and validate

- Enter whole tonnes per operation (1–100,000), whole reserve tonnes (0–1,000,000 per block), operation budget (1–1,000), unsigned integer seed (0–4,294,967,295) and simulation count (1–1,000).
- Use block buttons or the comparison table to choose a block. Add up to 20 blocks and 10 reliability hypotheses per block. Display names may repeat. A newly created item gets a fresh ID.
- **Truth** is the fixed underlying grade used for simulation and evaluation. Strategies see only the allowed projections. The **prior** describes the starting belief about the block’s average grade. **Observation variance** describes variability of an extraction average. **Prior variance** describes uncertainty in the mean. SD is the square root of variance.
- All entered variances must be from 1e-12 through 1e12 inclusive. This includes inactive hypotheses. Computed posterior variance can be smaller.
- Give hypotheses nonnegative weights summing to 1 within 1e-10. One positive weight is valid. The hierarchical belief then reduces to one Normal. Differently configured priors or independent streams can still produce different decisions. An exact zero remains zero.
- Each block shows Ready, Incomplete or Invalid. Review every error, including unopened blocks. Follow a message to the input. Empty values are never silently set to zero. Correct errors before running. Warnings explain negative grades, one active hypothesis, unusable ore or early exhaustion.
- Each operation removes a fixed tonnage from one block. For example, with 1,050 and 2,050 tonnes in separate blocks, taking 100 tonnes at a time gives 10 + 20 full extractions. The two 50-tonne remainders cannot be pooled. A budget of 10 operations limits each strategy to 1,000 tonnes even though 3,000 tonnes are extractable. Ready appears in green. Incomplete and invalid entries are marked in rust and identified by text. Maximum work is 100,000 observations per simulation, 10 million per experiment and 2 million operations across all four strategies.

### Compare prior beliefs

The preview uses a shared grade axis. Probability is area under the density. The plot omits distant tails and may be unavailable when the grid cannot resolve the spread. The moment table remains useful. Very small positive probabilities can require log notation.

Moment matching gives Random's diagnostic Normal, Greedy and Standard TS the mixture's initial mean and variance. The specified Normal remains in the draft. For 90% N(4, 0.01) and 10% N(4, 1), the matching Normal is N(4, 0.109). Use the slider in Mathematics. With observation 2 and noise variance 1 the updated Normal has mean 3.80343 and variance 0.09829. The mixture has mean 3.80980 and variance 0.23309. The weaker hypothesis gains probability under the old predictive densities. Its updated mean separates from the stronger component. Initial moment matching cannot guarantee identical learning.

## Decision rules

| Strategy | How a feasible block is chosen |
|---|---|
| Random | Give each block that can support one operation an equal chance. Belief updates support inspection only. |
| Greedy | Highest current Normal posterior mean. |
| Standard TS | Highest sampled mean from the feasible Normal beliefs. |
| Hierarchical TS | Sample one hypothesis and then one mean per feasible block. Take the highest sampled mean. |

TS means Thompson sampling. Exact maximum ties use uniform selection. A sampled mean represents a possible underlying mean. The observed grade comes from the shared simulated environment. Exploring a less certain alternative can teach the strategy something useful while using a scarce operation.

## Execution and playback

In Execute, open **Scenario and settings** for a single simulation or **Executed settings** for a repeated experiment. The parameter table names the weight and variance separately for each hypothesis. The seed is included in the settings summary. To repeat a custom run, use the rerun button before reloading. Manually adding blocks again assigns fresh identifiers, so matching the visible parameters and seed alone may yield different results.

For repeated simulations the bar tracks work, including skipped calculations after failures. The completed count includes successful simulations only. Attempted counts simulations that started. **Pause execution** preserves completed results, partial work and random streams. **Resume** continues the same experiment. Cancel stops without a final statistical estimate. Abandoned planned units after numerical failure are shown separately.

A single simulation opens at operation zero with the initial beliefs and reserves. All four campaigns are prepared in short background steps. A brief introduction precedes automatic playback. With reduced motion enabled, press Play. Playback reads recorded states only. Pause preserves fractional time between observations. First returns to the priors. Previous, Next, Last and the slider stop automatic playback before moving. Play advances every 1, 0.5 or 0.25 seconds at 1×, 2× or 4× respectively, subject to browser timing. Strategy changes preserve the operation. Select a block to pin it through strategy changes or seeks. Turn **Follow chosen block** on to resume automatic inspection. Compare blocks opens two distinct views. Selecting a block manually turns following off. Before vs after compares adjacent operations. Prior vs posterior compares the initial belief with the current one. The dashed blue curve is the earlier belief. The solid terracotta curve is the later one. Expand Belief moments and evidence for details. Depleted blocks keep their beliefs.

Use Beliefs, Outcomes, Regret and RMSE to change figures. Expand View numerical table for values. At a given operation only recorded evidence through that operation is shown. Rerun with the same settings creates a new experiment with the same seed, block identities and sequence of simulated grades. First moves the existing cursor without new computation.

## Read outcomes

For each operation, multiply the measured grade by the tonnes extracted. Add the results to obtain realized reward R. Replace the measured grades with the true block averages for the same operations to get expected reward M. The oracle uses the true averages to find the best expected total O for that many operations. Pseudo-regret G is the gap O − M. It can decrease as the strategy catches up. An unusually high grade can put R above O. The Normal model allows negative grades, which are mathematical outcomes without a physical interpretation. Physical grade times tonnage gives grams of contained mineral before processing, with no profit objective.

RMSE measures how closely estimated means match truth across all blocks, including inactive, unvisited and depleted blocks. Zero is exact agreement. Try the three estimate sets against truth (2, 5, 3) in Mathematics. They give about 1.0847, 1.0392 and 0.2708 g/t. Better estimates need not lead to more contained mineral.

Set Simulations above one for paired comparisons. Read counts first. Select Realized reward (R), Expected reward (M) or Pseudo-regret. The expected reward chart also shows Oracle reward (O). The mean curve averages the same operation across successful simulations. Expand allocation and RMSE for further diagnostics. Each successful simulation contributes one final RMSE. No extra detailed run is generated.

Sample standard deviation (SD) describes variation between simulations. Standard error (SE) estimates uncertainty in the mean. It equals sample SD divided by the square root of the successful count. Paired SE applies that calculation to the differences within successful pairs. With few pairs, the estimated spread can be unstable. One success has no SD or SE. For comparison, positive reward difference means candidate minus reference. Positive regret reduction means reference minus candidate. These are paired within each simulation. Equal observed differences do not prove equal future behaviour. No significance test is performed. Swap strategies reverses the direction of improvements. Block shares are expressed as percentages of actual operations. For example, a change from 30% to 35% is an increase of 5 percentage points.

In Execute and Interpret, **How are these rewards calculated?** compares a belief-based estimate with the evaluator’s true-mean calculation and the observed outcome. Totals span all blocks regardless of which block you inspect. For repeated simulations, **How to read SD and SE** and **Comparing two strategies in Execute** explain uncertainty. **Explore further** asks a question about the scenario you ran. Repeat with the same settings reproduces the simulated grades. Choose Customize this scenario to change the seed for a new sequence or increase Simulations to estimate average performance and variation across more runs.

About the project describes the research, Peter’s work and AI assistance. Its model assumptions, limitations and sources also appear at the end of Mathematics. The geological cutaway illustrates a fictional mine. All experimental data are simulated.

## Numerical troubleshooting

Open Failure diagnostics. Review the affected simulation, strategy, block, hypothesis, operation and values where available.

| Code | Check |
|---|---|
| precision | Review very small prior or observation variances. |
| evidence | Check extreme prior versus truth separation and the hypothesis variances. |
| draw | Review grade and noise scales. Report reproducible sampling failures. |
| reward | Check grade magnitude, extraction tonnage and operation budget. |
| summary | The statistic exceeds numerical range. Review the scale of outcomes. |
| unexpected | Preserve settings and cause for debugging. Computation has stopped. |

A recognized simulation failure excludes its entire four-strategy comparison. Later original simulation indices continue. Results are conditional on successful execution and may be affected by selection bias. No successes means no performance statistics. A failed single simulation may still show committed operations. Synchronized playback stops at the shortest available history. Select individual inspection for longer records. A generation failure may have no history. Replaying can reproduce the failure. Change the relevant parameters rather than searching seeds to conceal it.

## Glossary

**Campaign** means one strategy's operations. **Simulation** means four campaigns on shared observations. **Experiment** means one or more simulations under fixed settings. **Prefix** includes all operations through a selected count. **Posterior** means the belief after evidence. **Hypothesis** means a possible survey reliability. **Oracle** means a capacity-aware benchmark using hidden means. **Pseudo-regret** measures missed expected reward. **Seed** determines reproducible random streams together with local indices, stable IDs and versioned algorithms.
