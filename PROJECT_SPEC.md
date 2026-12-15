# Beneath the Surface

Working subtitle: An Interactive Exploration of Bayesian Decision-Making Under Geological Uncertainty

Owner: Peter Erinfolami | Probability for AI, Fall 2026

## Purpose
An interactive probability laboratory situated in a simplified mining extraction problem. Learners configure geological beliefs and operational constraints, predict outcomes, observe sequential decisions and investigate the results. Not a production mine planning system or a demonstration intended to prove one algorithm always wins.

Working research question (refine wording with Peter): How do geological uncertainty, prior misspecification and finite extraction resources affect the performance of resource allocation strategies? Secondary question: can modelling uncertainty in geological prior precision improve Thompson sampling robustness, and under what conditions?

## Agreed model and scope
- Independent mining blocks, each with fixed hidden true mean grade, known observation variance, initial geological prior and finite ore reserve.
- One observation per extraction, equal fixed tonnes and equal assumed costs per operation; a finite total operation budget. Stop when budget is exhausted or no block has enough ore for a full operation.
- Conditional iid normal grade observations; synthetic rather than empirical data. Gaussian observations can be negative, particularly at low grades/high noise; explicitly disclose this limitation. Do not silently clip draws and then claim exact Gaussian conjugacy. Decide with Peter whether to restrict scenarios or treat signed values as a stylised model.
- Reward = tonnes × observed grade, interpreted as simulated contained mineral (e.g. grams of gold when grade is g/t). Not recovered mineral, revenue or profit.
- Four strategies: uniform random among feasible blocks, greedy posterior mean, standard Thompson sampling, hierarchical (finite mixture) Thompson sampling. Update only the chosen block. Random need not learn for selection; if tracking its beliefs for comparison, use the same standard inference without influencing choices and label that convention.
- An oracle knows hidden true means and capacities; algorithms must not access truth. See MATHEMATICS.md.
- No stochastic tonnage, equipment/haulage dynamics, overburden costs, processing/recovery, grade spatial correlation or MCMC in current scope. Future work: common stochastic equipment productivity, operational regimes, alternative prior centres, shared hyperparameters across blocks, Bayesian networks and Markov chains (separate projects where appropriate).

## Configuration and user decisions
Operational: number of blocks (suggest initially 2–3, bounded for UI/performance), budget (e.g. 100 operations), tonnes per operation (e.g. 100), reserves per block. Geological: true mean, prior mean, standard prior variance, observation variance per block. Hierarchical: component variances and categorical weights; shared initial centre by default to isolate prior precision. Engine supports arbitrary finite K; UI starts with two hypotheses. Independent centres are an optional advanced extension only if Peter approves and time permits.

Validate finite values, strictly positive variances and tonnage, nonnegative reserves, positive integer budget, valid normalized weights with at least one positive entry. Warn if total feasible operations is below budget or if negative Gaussian grades are likely. Zero-weight hypotheses stay zero. Give meaningful inline errors; do not silently alter user inputs.

Default baseline greedy and standard TS use the geological normal prior. Default mixture includes that component plus a weaker one. Offer a clearly labelled moment-matched normal baseline experiment (same mixture mean and variance) to investigate whether an advantage is attributable to broader initial uncertainty versus mixture structure. Keep the four strategy labels clear and document the selected baseline. Do not claim moment matching isolates every causal difference.

Illustrative scenarios (not observed field data):
- Misleading survey: A prior N(4, 0.01), truth 2; B prior N(2, 0.01), truth 5; observation variance 1; each mixture uses weights 0.9/0.1 and variances 0.01/1, shared block-specific centre. Choose adequate reserves for the particular experiment and label them.
- Reliable survey: prior centres near truths.
- High observation variability, short budget, finite reserves, custom settings. Exact preset values beyond the worked examples need Peter's review.
- Oracle worked example: A truth 4, 40 operations; B truth 5, 80 operations; C truth 2, 50 operations; q=100, budget=100. Optimal allocation B80 A20, 48,000 g expected contained mineral.

## User journey
Introduce decision problem → select preset or configure constraints and priors → record prediction, confidence (0–100%) and rationale before running → choose single or multiple campaigns → observe results and revisit prediction. Keep truth visible in configuration for learning but never pass it to strategies. Offer optional conceal/reveal in UI if approved; oracle outputs can reveal information, so label them.

Single campaign: reset, step, run/pause, inspect chosen block and sampled values, observation, remaining reserves, posterior means/variances, mixture weights, distributions, cumulative reward and oracle comparison. Distinguish sampled parameter from observed grade. Use accessible charts and textual alternatives.

Multiple campaigns: repeat independent campaigns under same fixed scenario; compare mean reward, mean pseudo-regret, variability (SD and/or quantiles), allocation and estimation error. Show number of replications and seed; explain MC standard error versus variation between runs. Prefer shared per-block observation streams within each replication across algorithms (common random numbers), separate strategy RNG streams; independent replications. Use paired differences for uncertainty when comparing paired runs. No results invented in advance.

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
- Deadline: 21 December 2026 per earlier course discussion; confirm exact time/time zone on portal (not in ZIP).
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
First correct engine + tests; then useful accessible UI; then polish and evaluation. Keep actual results and decisions as pending until observed/approved. No app code is supplied by these documents. See AGENTS.md for review gates.
