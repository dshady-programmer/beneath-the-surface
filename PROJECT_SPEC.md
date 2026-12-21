# Beneath the Surface

Working subtitle: An Interactive Exploration of Bayesian Decision-Making Under Geological Uncertainty

Owner: Peter Erinfolami | Probability for AI, Fall 2026

## Purpose
An interactive probability laboratory situated in a simplified mining extraction problem. Learners configure geological beliefs and operational constraints, predict outcomes, observe sequential decisions and investigate the results. Not a production mine planning system or a demonstration intended to prove one algorithm always wins.

Working research question (refine wording with Peter): How do geological uncertainty, prior misspecification and finite extraction resources affect the performance of resource allocation strategies? Secondary question: can modelling uncertainty in geological prior precision improve Thompson sampling robustness, and under what conditions?

## Agreed model and scope
- Independent mining blocks, each with fixed hidden true mean grade, known observation variance, initial geological prior and finite ore reserve.
- One observation per extraction, equal fixed tonnes and equal assumed costs per operation; a finite total operation budget. Stop when budget is exhausted or no block has enough ore for a full operation.
- Simulated observations are conditionally independent Normal draws. Allow signed, fractional and zero true means, prior centres and observations. Preserve negative observations, samples and posterior means without clipping or resampling.
- Reward = whole tonnes × observed grade. Physical grades give simulated contained grams at g/t. Signed rewards use grade-times-tonnage units. Explain that negative values are mathematical abstractions. Recovery, revenue and profit are outside scope. The oracle completes the feasible budget even when remaining expected rewards are negative.
- Four strategies: uniform random among feasible blocks, greedy posterior mean, standard Thompson sampling, hierarchical (finite mixture) Thompson sampling. Update only the chosen block. Random selects from feasible IDs alone and updates its own Normal belief for diagnostics. Each maximum-based strategy resolves exact ties uniformly with its own seeded generator.
- An oracle knows hidden true means and capacities; algorithms must not access truth. See MATHEMATICS.md.
- No stochastic tonnage, equipment/haulage dynamics, overburden costs, processing/recovery, grade spatial correlation or MCMC in current scope. Future work: common stochastic equipment productivity, operational regimes, alternative prior centres, shared hyperparameters across blocks, Bayesian networks and Markov chains (separate projects where appropriate).

## Configuration and user decisions
Operational: number of blocks (suggest initially 2–3, bounded for UI/performance), budget (e.g. 100 operations), tonnes per operation (e.g. 100), reserves per block. Geological: true mean, prior mean, standard prior variance, observation variance per block. Hierarchical: component variances and categorical weights; shared initial centre by default to isolate prior precision. The mathematics supports finite K. The current implementation allows 1–10 hypotheses per block, with two initially in each preset block. Independent centres are an optional advanced extension only if Peter approves and time permits.

Validate finite values, configured variances from 1e-12 through 1e12 (g/t)² inclusive and positive tonnage, nonnegative reserves, positive integer budget, valid normalized weights with at least one positive entry. Warn if total feasible operations is below budget or if negative Gaussian grades are likely. Zero-weight hypotheses stay zero. Give meaningful inline errors; do not silently alter user inputs.

Default baseline greedy and standard TS use the geological normal prior. Default mixture includes that component plus a weaker one. Offer a clearly labelled moment-matched normal baseline experiment (same mixture mean and variance) to investigate whether an advantage is attributable to broader initial uncertainty versus mixture structure. Keep the four strategy labels clear and document the selected baseline. Do not claim moment matching isolates every causal difference.

Illustrative scenarios (not observed field data):
- Misleading survey: A prior N(4, 0.01), truth 2; B prior N(2, 0.01), truth 5; observation variance 1; each mixture uses weights 0.9/0.1 and variances 0.01/1, shared block-specific centre. Choose adequate reserves for the particular experiment and label them.
- Reliable survey: prior centres near truths.
- High observation variability, short budget, finite reserves, custom settings. See USER_GUIDE.md and app/scenarios.ts for the six approved presets and exact values.
- Oracle worked example: A truth 4, 40 operations; B truth 5, 80 operations; C truth 2, 50 operations; q=100, budget=100. Optimal allocation B80 A20, 48,000 g expected contained mineral.

## Approved architecture and validation

Peter's MILESTONE_6_INTERFACE_REVIEW.md takes precedence over earlier interface proposals. MILESTONE_6_REVIEW.md governs the approved engine corrections, subject to the course requirements. A simulation is one replication. Each simulation contains four campaigns, one per strategy. An operation is a single extraction within a campaign. Replication count and seed belong to experiment settings. Keep identity generation independent of sampling, with stable, unique block and hypothesis IDs assigned once at creation. Preserve hypothesis IDs through inference. Block and hypothesis names are editable, nonblank display labels and may repeat. Copy labels into public configuration only. Keep preset IDs fixed across loads and assign user-created IDs once independently of the experiment RNG. Resolve display names via ID. Renaming changes neither beliefs nor stream keys.

Prepare a fresh public configuration and separate hidden truth. A strategy receives a further explicit projection of feasible IDs and, where appropriate, current beliefs. Never pass streams, evaluation or truth to strategies. The original prior remains fixed in configuration. At count zero the current belief is the prior. After each extraction retain the selected block's new posterior, including after depletion. Future updates use old component parameters for both predictive densities and posterior calculations. Maintain normalized natural-log weights.

Each transition computes the next operation number once and links the decision and evaluation histories by operation ID, campaign ID and number. The observed mean grade describes the extracted material for that single operation. Keep immutable before/after snapshots for interactive inspection. Aggregate repeated runs using the outcomes needed for paired comparisons and planned plots.

Use positive whole tonnes per operation and nonnegative whole reserves. Cache c_i = floor(Q_i/q) as extractionCapacity and its sum as totalExtractionCapacity. Both count full operations. At extraction count n_i, remaining tonnes are Q_i − n_i q and remaining operations are c_i − n_i. Require at least one extractable block. Warn about individual unavailable blocks, insufficient total capacity or one active hypothesis. For extractable blocks with valid inputs, warn when the estimated probability of a negative observation exceeds 1%. Signed grades remain permitted. Accept weight totals within 1e-10 of one and normalize only the prepared copy. Require one finite truth per block with no unmatched entries.

Provisional maxima in app/simulation/constants.ts are 20 blocks, 10 hypotheses per block, 1,000,000 tonnes per block, 100,000 tonnes per operation, 1,000 operations per campaign and 1,000 replications. With S simulations, budget T and total capacity C, enforce three independent limits.

- C ≤ 100,000 generated observations per simulation.
- 4 S min(T,C) ≤ 2,000,000 extractions per experiment.
- S C ≤ 10,000,000 generated observations per experiment (provisional until benchmarked with the engine).

These counts approximate workload. Benchmark with different block and hypothesis counts before revising limits with Peter. Generate exactly c_i observations per block once per simulation, regardless of T. Each campaign reads index n_i before incrementing its own count. Run campaigns sequentially and simulations in responsive batches. Release streams after aggregation. The engine tracks work and accepts cancellation between batches. Browser scheduling and rendering remain separate.

## Reproducibility and local checks

Use the master seed 42 by default and accept integers from 0 to 4294967295. A versioned UTF-8 JSON key combines seed, zero-based replication, domain and stable ID. MurmurHash3_x86_128 derives the initial state for xoshiro128**. MATHEMATICS.md specifies the encoding and endpoint conventions. Preserve the seed, key version 1, uniform version 2, model parameters, block IDs and order, hypothesis order and draw sequence for replay. Each 53-bit uniform now consumes two raw words. Milestone 2 used one word per uniform and its sequences have changed. Fresh run UUIDs never enter the keys. Separate streams by block and strategy. Reuse one Normal sampler with its own spare per stream. Statistical independence is a modelling assumption. Distinct keys do not guarantee disjoint sequences.

Run npm test for Node's native TypeScript tests, npm run typecheck for strict app and test checking, and node tools/check.mjs for local course restrictions. Runtime code stays inside app/. The probability tests use development seed 20261216 with fixed keys test-uniform, test-normal and test-categorical. These are simulated sanity checks only. For N = 100,000, compare the Normal sample mean to its target within six times sqrt(V/N) and unbiased sample variance (denominator N−1) within six times V sqrt(2/(N−1)). Check standardized adjacent pair products against zero within 6/sqrt(N/2). For uniform draws use the same six-standard-error criterion with variance 1/12 and fourth central moment 1/80. Each categorical proportion uses six times sqrt(p(1−p)/N). These conservative thresholds catch large distribution or cache errors without prescribing exact frequencies. They cannot certify random generator quality or predict strategy performance.

## Per-block inference

Initialize separate standard and hierarchical beliefs from the prepared public block. The standard baseline keeps its independently configurable prior variance. Each hierarchical component retains its own variance and stable ID at the shared initial centre. For one incoming aggregate grade, update Normal distributions by a ratio of variances anchored at the more precise input. Compute all predictive evidence before creating new distributions and preserve finite log weights through normalization. MATHEMATICS.md gives the arithmetic, error policies and pairwise form of total variance.

Belief sampling uses one reusable sampler per decision stream. Select one component in its original order and transform a standard Normal with that component's parameters. This utility makes no block-selection decisions. A development-only test with seed 20261216 and ID test-mixture checks 100,000 simulated draws against both moments and the probability below 3 g/t. The latter distinguishes the mixture from its moment-matched Normal. Use six standard errors, with sample variance uncertainty based on the mixture fourth central moment. No locked seeds were used.

## Milestone 4 operational contracts

- strategies.ts provides projectStrategyInput(strategyId, config, states) and createStrategySelector(strategyId, random). Match unique IDs and counts and preserve configuration order. Random sees feasible IDs alone. Other rules see fresh nested copies of the matching beliefs. The selection closure is private to one strategy and replication. Reuse it for the campaign. Only TS returns a full feasible sample map. Exact maximum ties and Random use one uniform when there is more than one candidate. TS draws for every feasible block even when only one remains. An empty projection signals termination before selection.
- environment.ts provides readObservation(config, environment, progress), realizedReward(q, grade), applyExtraction(config, previousBlock, grade) and extractBlock(config, environment, previousBlock). The selected state's ID identifies the chosen block. Pass the pre-extraction count. Lookup checks the selected own key, exact full stream length and current finite grade. applyExtraction handles the count, residual quantities, signed reward and one posterior update, including Random diagnostics. extractBlock combines lookup and transition. Discard a failed operation without changing prior state and surface its error.
- oracle.ts provides createOracle(config, truth) for evaluation only. optimalPrefix(t) returns a fresh allocation and optimal expected reward. evaluatePrefix(t, progress) validates all counts, returns both expected totals and computes pseudo-regret from paired allocation differences. Tied true grades use configuration order. Signed extraction remains compulsory. See MATHEMATICS.md for matched losses and the exchange proof.

## Execution contracts after Milestone 5 review

### Preparation and identity

Call `createExperiment(scenario, settings, executionOrder?, factories?)` in experiments.ts. Invalid inputs return the existing preparation errors before stream allocation. A valid result exposes warnings and a runner. It freezes fresh explicit fields, including normalized hypothesis weights, ordered configuration, separate hidden truth and settings. The optional order must be a permutation of the four strategies. Reports always use Random, Greedy, standard TS and hierarchical TS in that order.

Metadata contains the prepared snapshot, zero-based indexing, strategy IDs and actual stream key and uniform versions (1 and 2). Structured JSON array IDs identify the replication, campaign (index plus strategy) and operation (also one-based number) within this experiment. Each new runner owns a fresh ExperimentId from Web Crypto randomUUID or 128 cryptographic random bits from getRandomValues if UUID generation is unavailable. Fail explicitly if neither exists. This is collision resistance, without a global registry. Encode each parent in its child's JSON tuple. Replay replaces the entire namespace and preserves numerical content and stable input IDs. Pause keeps the original namespace. The optional factories supply sampler, selector and oracle substitutions for tests only. No timestamp, label or temporary projection ID seeds a source. Names can change independently. Order matters for shared decision draws. Assigning 4.2, 5.1, 3.8 to A,B,C selects B, while C,A,B selects A. Each observation stream is keyed by its own block ID.

### State ownership

- `createEnvironmentBuilder(prepared, index, experimentId).advance(limit)` generates at most limit simulated operation averages. It exposes consumed and cumulative generation counts and withholds the environment until all capacities, including empty streams, are complete. One frozen environment and one read-only oracle serve all campaigns in that replication.
- `createCampaign(prepared, environment, index, strategyId, oracle?, makeSelector?)` expects matching prepared inputs. The final arguments allow oracle reuse and selector testing. Each campaign owns its selector, derived source, Normal cache, priors and private compensated reward. No selector receives evaluation data. Prior snapshots and unchanged blocks remain readable.
- Call `step(campaign.state.completedOperations)`. A stale count or reentrant call is rejected. Each successful step selects from the latest state, reads the pre-increment block index, installs the single extraction update and evaluates the new prefix before publishing a frozen state, operation and evaluation together. Reusing the initial state on stream [−1,0] would read −1 twice. Conditioning on the same evidence twice would also corrupt precision. MATHEMATICS.md works through both cases.
- At L = min(T,C), step returns null without selecting again. Stop reasons are budget, reserves or both. The oracle uses matched deficits, exhausting every integer difference and summing nonnegative exchange losses. For q = 100, moving one hypothetical allocation from grade 4 to 5 adds 100 g. Split losses can involve several grades (4000 g and 4500 g examples in MATHEMATICS.md). Rounded total subtraction has no runtime veto. Future display may use up to 12 decimal places for rewards and regret. Keep native arithmetic throughout.

### Progress, failure and retention

`runner.advance(limit, runner.progress.work)` spends a positive safe integer budget on generated observations and complete campaign steps. Counters track generated, operations, totals and completed replications separately. Work tokens reject stale calls on the same runner. Bind callbacks to their runner instance. Pause by withholding calls. `runner.run()` finishes the same state machine synchronously. Final aggregation and freezing occur synchronously with the last batch. Work limits give no wall-clock guarantee.

A failed operation publishes neither record and preserves the previous campaign state. The error includes available context and cause. Random draws may already be consumed. The campaign stops. Only recognized simulation NumericalFailure cases abandon the whole replication and continue at the next original index. There is no retry or replacement. Keep per-strategy prefix values in temporary storage until all four campaigns succeed. Then merge in replication order. An unexpected fault, invariant violation or aggregation error is fatal. No partial result is exposed. The exception preserves its cause and runner.fatal supplies the diagnostic.

The runner owns experimentId, snapshot, progress, failures and result. The UI owns ready before creating a runner and paused while withholding calls. Engine statuses are running, complete, completeWithFailures, noSuccess, failed (fatal) and cancelled. cancel() between batches discards active execution. reset() returns a new execution with the same snapshot, fresh identities, sources, caches, accumulators and histories. Clearing a draft creates no execution. Preserve old results separately in memory. No persistent storage or log-weight serialization.

Attempted means started. Incomplete = attempted − successful − failed, and notAttempted = requested − attempted. completedReplications counts successes and recoverable failures. The work token is actual generated observations + completed operations + abandoned planned units from failed replications. A failed work attempt consumes a batch slot. A jump in the token accounts for skipped work. A normally finished runner resolves the entire plan. Cancellation and fatal errors leave progress incomplete or explicitly terminal with no final statistics.

Validation errors retain form field paths, including each configured variance and inactive hypothesis. No inferred quantity is subject to configured bounds. Runtime diagnostics preserve the original cause, numerical code, quantity, context and suggested action. Depending on the stage they include simulation, campaign, operation, last completed step, observation index, block, hypothesis, labels and native values including infinities. In repeated mode failed histories are discarded. In single mode the incomplete field contains only started campaigns and the transitions committed before failure. Successful details stay separate. A generation failure can leave both fields null. Use the frozen parameters alongside diagnostics and display all failures through expandable entries. Never offer a seed change to hide errors.

A finished result includes counts, failureRate, failures and disclosure. Show disclosure with the results, including the selection-bias warning after exclusions. Only successful replication indices contribute, with the same count at every prefix. All-failed returns summaries and details null. compareStrategies requires at least one pair. One surviving pair gives null sample SD and SE. A repeated request stays compact even if just one survives.

For S = 1 on success retain initial and final states and all transitions. For repeats keep one active environment, paired scalar rows and per-ID counts, with details null. The engine releases full streams after each replication. For each strategy return mean prefix R, M and G including zero, final means, sample SD and estimated SE (null uncertainty for one replication), common length and mean block operations and tonnes. Use `compareStrategies(result, candidate, reference)` to summarize paired reward increases and regret reductions in grams. Confidence intervals are intentionally outside the scope of this submission. Report sample SD, estimated SE and paired differences with their paired SE. Final research comparisons and locked seeds remain subject to owner review.

### Milestone 6 browser integration

Use a single loop outside React rendering. Bind callbacks to the specific execution and a generation token as well as expected work. Invalidate pending callbacks on pause, cancel, replacement and unmount. Budget roughly 8–12 ms by measuring between small bounded calls, yielding for input and painting. Never split an operation or advance a source during rendering. Measure aggregation, rendering, typical and longest tasks and control response separately. The UI uses requestAnimationFrame and measured small calls, throttling progress publication to about 80 ms with immediate terminal updates. Pause or leaving Execute preserves the runner. Stale execution generations and expected-work tokens protect callbacks. The earlier Node table below predates the corrections.

App.tsx owns navigation and separates the editable draft from one immutable execution snapshot and original optional prediction. New execution after a result requires confirmation. A fresh replay uses the exact runner snapshot. Restore defaults works on the draft. Clearing edits never launches a run. No persistence or external loading. See USER_GUIDE.md for the full workflow.

- Introduction.tsx renders an original conceptual section. Configure.tsx and scenarios.ts expose complete presets, draft parsing, field paths, the existing validated preparation pipeline, normalized moment matching and prediction. Independent preset IDs mean comparing presets can change draws. Keep the same block IDs when controlling stream keys.
- Playback.tsx and timing.ts separate recorded-prefix navigation from computation. An elapsed-time animation frame loop advances the visual playhead at 1×, 2× or 4×. Only integer operation changes publish recorded values. A new single simulation shows priors while computation runs, then starts once unless paused or reduced motion is requested. Navigation preserves fractional time and never starts playback on its own. Seeking cancels queued playback first. Completed single histories align by operation. The common incomplete bound is the minimum committed length across all four, including zero for unstarted campaigns. Individual inspection may use longer actual histories. Never publish failed statistics.
- estimation.ts evaluates equal-block RMSE at requested prefixes and the final state of each campaign, outside all strategy projections. Summarize the final roots over the paired subset. An unrepresentable diagnostic is marked unavailable throughout the corresponding statistic. Figures.tsx supplies tabular alternatives, pattern-coded SVG and a resolution guard for density previews.
- Results.tsx displays failure context, successful-only summaries, paired differences and interpretation. Reading.tsx provides integrated Guide, Mathematics and About. The development browser audit uses the local Chrome debugging pipe and Node built-ins. Screenshots and performance observations are outside the upload directory.

### Milestone 5 development measurements

Run `node tests/benchmark.ts` for simulated workloads with q = 100 and development seed 20261216. One Node v24.18.0 Windows x64 i5-6300U run used batches of 1000 units. Peak RSS is the cumulative process high-water mark in MiB. Times include preparation and summaries.

| Blocks | Hypotheses each | Capacity each | T | S | Observations | Operations | Retained transitions / outcomes / prefix points | ms | Longest batch ms | Peak RSS |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|2|2|20|20|1|40|80|80 / 4 / 84|25.3|23.4|57.5|
|5|3|200|100|30|30000|12000|0 / 120 / 404|539.6|47.1|69.3|
|20|10|500|500|20|200000|40000|0 / 80 / 2004|2415.4|132.5|97.4|
|10|3|10000|10|10|1000000|400|0 / 40 / 44|208.0|18.2|142.8|

Capacity drives generation even for short campaigns. Repeated projections, sampling and evaluation scale with feasible blocks and hypotheses. Benchmark smaller batches in a browser before choosing scheduler settings. These development measurements do not establish browser performance or change workload limits.

## User journey
Introduce decision problem → select preset or configure constraints and priors → record prediction, confidence (0–100%) and rationale before running → choose one simulation or repeated simulations → observe results and revisit prediction. Keep truth visible in configuration for learning but never pass it to strategies. Offer optional conceal/reveal in UI if approved; oracle outputs can reveal information, so label them.

For each campaign in a single simulation, reset, step, run/pause, inspect chosen block and sampled values, observation, remaining reserves, posterior means/variances, mixture weights, distributions, cumulative reward and oracle comparison. Distinguish sampled parameter from observed grade. Use accessible charts and textual alternatives.

Repeat independent simulations under the same fixed scenario and compare mean reward, mean pseudo-regret, variability (SD and/or quantiles), allocation and estimation error. Show number of replications and seed; explain MC standard error versus variation between runs. Share per-block observations within a replication across algorithms (common random numbers). Use separate reproducible random streams for strategy decisions and independent replications. Use paired differences for uncertainty when comparing paired runs. No results invented in advance.

## Performance and educational content
- Realised cumulative reward; capacity-aware cumulative pseudo-regret against oracle; operation allocation and decision sequence; posterior estimation error (e.g. per-block absolute error and equally weighted RMSE); posterior variance or SD with clear label; hierarchical hypothesis weights over time.
- Allocation alone does not directly classify exploration versus exploitation. Optional diagnostic: selected block differs from current greedy choice under that strategy's own belief; label as proxy rather than proof of intent.
- Plot cumulative oracle expected reward against expected reward of actual allocations, not a noisy realised curve labelled regret. Use prefix-capacity-aware benchmark for each t.
- Contextual expandable questions, plain intuition first, optional math derivations: prior precision vs observation variance, conjugacy, prior reliability, predictive density and weight update, mixture sampling, exploration, oracle/regret, model limitations. No AI-powered tutor/network. Avoid a long theory wall.
- Guided experiments ask users to predict rather than prescribe winners. Explain different outcomes and sampling variability. Record Peter's own prediction separately before evaluation; do not prefill a conclusion.

## Evaluation plan
Synthetic parameters are chosen for illustrative stress tests, not calibrated geology. Label data simulated in code and UI; document parameter rationale and source. No empirical training/test dataset currently exists. To honour the course's test-set principle for claims evaluated by simulation, reserve fresh evaluation seeds before inspecting final results, lock scenario/metric choices and predictions, then run once for final reporting. Use different seeds for development. Clearly explain that this is a simulation holdout, not real-world validation; check with course instructions if a different test procedure is required. Report number of runs, seed protocol, summary uncertainty and limits. Peter chooses actual prediction, seeds, replication count and interpretation.

## Submission contract (from supplied Stanford starter bundle)
- Optional final project; finishing adds a gold star linking to project and can make up one missed section. Course publication checks apply.
- Peter confirmed the portal deadline is 21 December 2026. The cutoff time is unconfirmed and no time zone is listed. Peter plans to submit on 20 December 2026.
- Submit thumbnail (16:9, at least 640×360 pixels), video (≤60 seconds, ≤250 MB; MP4, WebM or MOV; camera optional; captions encouraged; under-18 students should not make a video), and either website or PDF ≤2 pages. We chose website; PDF alternative not required by bundle.
- Only app/ is uploaded for website. App.tsx or App.jsx default exports React component. Code ≤1 MB, data and pictures together ≤5 MB.
- Allowed imports: react, recharts, styled-components, react-icons/fa, sweetalert2, katex, and relative files inside app/. Never add packages. Separate ordinary CSS and TS files allowed; unique basenames. JSON data, PNG/JPG/GIF/WebP/SVG assets. No CSS modules, font files or standalone HTML inside app/.
- No runtime network, external loaded URLs, CSS @import, dynamic imports/require, unsafe HTML injection, eval, browser storage, cookies or prohibited window APIs/elements. Read original AGENTS.md for complete rules. Source links as href allowed. Use system fonts unless course officially changes constraints. Verify formula rendering without unsafe HTML or forbidden imports (plain math text/React markup is a valid fallback).
- Accessibility: text ≥16px, accessible chart/drawing alternatives, labelled keyboard-operable controls; course contrast ≥3:1; apply stricter WCAG AA design targets.
- Keep AI-POLICY.md, AI-NOTES.md and SOURCES.md. Disclose AI tools and contributions honestly at submission. Display source/parameter provenance on the app itself because root docs aren't uploaded.
- Run `npm install` once, `npm run dev` for preview, `node tools/check.mjs` after every change. Test actual portal preview; checker not a guarantee of correctness.
- Academic narrative: question and audience, prior prediction/confidence, data origin and size, model story/parameters and rationale, testing, results with units, uncertainty and limitations, sources. Course uses “score” for log10 likelihood; don't label our reward as score.
- Video guide: ~140 spoken words; 0–15s question/interest, 15–40s model/key visual, 40–60s findings and uncertainty. Show app/chart/thumbnail. Record narration and screen separately if useful; no camera necessary.

## Development priorities
First correct engine + tests; then useful accessible UI; then polish and evaluation. Keep actual results and decisions as pending until observed/approved. Milestones 1 through 4 cover configuration, probability, inference, strategy decisions, individual extractions and prefix evaluation. Milestone 5 campaign execution and paired experiments are approved subject to the Milestone 6 corrections. The warm editorial interface is implemented for review. No final evaluation has begun. See AGENTS.md for review gates.

## Modelling Assumptions and Open Research Questions

The Gaussian experiment isolates exploration and exploitation using tractable conjugate inference. At zero true mean, half the observations are negative. Censoring or truncation would change the likelihood. See MATHEMATICS.md for the derivation and the zero-variance implication of a nonnegative grade with mean zero.

How could positive-support likelihoods and structural zeros represent ore and barren blocks? How would costs and voluntary stopping change the oracle? What if equipment productivity, extraction tonnage and depletion were uncertain? How should neighbouring observations inform spatially related blocks? What validation would be needed to move from a controlled research platform towards operational mine planning?

Revisit these questions at project end under **Future Research Directions** in README. Obtain Peter's approved writing samples and review the outline and wording with him first.

How does operation-level grade variance depend on extraction tonnage, sample support, mineral occurrence and spatial covariance? Each operation currently provides one aggregate mean grade in g/t. Its conditional variance in (g/t)² is configured separately from tonnage to allow controlled comparisons. Arbitrary subdivisions of a load cannot create independent evidence. Explore count models such as Poisson, continuous positive models such as Gamma, structural zeros and spatial dependence where field evidence warrants them. See MATHEMATICS.md for the covariance formula.

### Reproducing custom scenarios

Execute and Interpret reuse the executed draft on repeat, including block IDs and order. In this version, observation and strategy streams use the tuple [stream key version 1, master seed, zero-based replication index, purpose, block ID or strategy ID]. Uniform conversion is version 2. Exact replay requires the same sampling algorithms, parameter values and ordering, including hypothesis order. Display names, hypothesis IDs and the fresh experiment UUID do not seed draws. The UUID links records and diagnostics. Technical metadata remains internal. Presets retain stable IDs, but rebuilding added blocks after reload assigns new IDs.

A future configuration export and import could preserve the ordered configuration, hidden simulation parameters, block IDs, seed, replication count and algorithm versions. Validate imported settings and check version compatibility before claiming exact replay. This is outside the current submission.
