# Mathematical formulation

Notation: N(mean, variance), not standard deviation. The unknown underlying mean grade θ_i is distinct from its prior/posterior centre μ and observation variance σ_i². All data are simulated. Subscripts i for block, j for hypothesis, n for observations of that block. Suppress i when discussing a single block.

## 1. Probabilistic story
For a block, a fixed hidden truth θ* generates individual extraction grades X_r | θ* ~ N(θ*, σ²), independently conditional on truth. The learner models unknown θ with a prior. The hidden truth is an experiment setting, not necessarily sampled from the prior: this deliberately allows misspecification. σ² > 0 known. Prior variance V expresses epistemic uncertainty about θ; observation variance expresses conditional variability of grades. Precision = 1/V, not a classical confidence level.

Standard prior θ ~ N(μ_0,V_0). Example A N(4,0.01) truth 2; B N(2,0.01) truth 5; σ²=1. Initially the chance an independent Thompson draw from B exceeds A is Φ(-2/√0.02), about 1.04e-45. After n A observations averaging 2, A posterior mean (400+2n)/(100+n), variance 1/(100+n). At n=100, mean 3, variance .005; known-variance conjugacy shrinks uncertainty even when prior is misleading.

## 2. Normal-normal conjugacy
For n observations with mean x̄, likelihood in θ proportional to exp[-n(x̄−θ)²/(2σ²)]. Multiplying the normal prior and completing the square gives:

$$V_n=(1/V_0+n/\sigma^2)^{-1},\quad \mu_n=V_n(\mu_0/V_0+n\bar x/\sigma^2).$$

The two posterior parameters describe the distribution of θ, not inference on σ². For a single new observation x:

$$V_{n+1}=\frac{\sigma^2 V_n}{\sigma^2+V_n},\quad \mu_{n+1}=\frac{\mu_n/V_n+x/\sigma^2}{1/V_n+1/\sigma^2}.$$

Equivalent numerically convenient mean: μ_new = μ_old + V_old/(V_old+σ²) × (x−μ_old). Previous posterior becomes the next prior because conditional iid likelihood factors multiply. Batch and sequential inference agree. Unknown observation variance would require another model (e.g. inverse-gamma given known mean, normal-inverse-gamma for joint inference), out of scope.

## 3. Hierarchical prior and marginal likelihood
H ~ Categorical(w_01,…,w_0K), θ | H=j ~ N(μ_0j,V_0j). We interpret H as a latent prior reliability hypothesis, not a physical change in geology. Shared μ_0j by default; different V_0j. Weights sum to 1. The marginal prior is a density mixture, not a weighted sum of independent normal draws.

$$p(\theta)=\sum_j w_{0j}\phi(\theta;\mu_{0j},V_{0j}).$$

φ(x;μ,V)=exp[−(x−μ)²/(2V)]/√(2πV).

Given θ, X̄ ~ N(θ,σ²/n). The evidence under H=j is

$$p(\bar x\mid H=j)=\int_{-\infty}^{\infty}p(\bar x\mid\theta)p(\theta\mid H=j)d\theta.$$

Since X̄=θ+ε̄, where ε̄~N(0,σ²/n) independently of θ under the model, the sum is normal:

$$\bar X\mid H=j\sim N(\mu_{0j},V_{0j}+\sigma^2/n).$$

Equivalently complete the square in the integral. Total expectation/variance yield the same moments, but moments alone do not establish normality. For fixed known σ², the remaining sample likelihood factor is common across hypotheses, so x̄ suffices for batch weight updating:

$$w_{nj}=\frac{w_{0j}\phi(\bar x;\mu_{0j},V_{0j}+\sigma^2/n)}{\sum_k w_{0k}\phi(\bar x;\mu_{0k},V_{0k}+\sigma^2/n)}.$$

Use the normal-normal batch formula within each hypothesis. For n=0 simply retain prior, never divide by zero.

## 4. Sequential mixture inference
Joint posterior factorization p(θ,H=j|D_n)=p(θ|H=j,D_n)P(H=j|D_n). By Bayes and conditional iid:

$$p(\theta,H=j\mid D_n,x)\propto p(x\mid\theta)p(\theta,H=j\mid D_n).$$

Current components θ|H=j,D_n~N(μ_nj,V_nj); weights w_nj. New predictive observation density:

$$L_j=\phi(x;\mu_{nj},\sigma^2+V_{nj}),\quad w_{n+1,j}=\frac{w_{nj}L_j}{\sum_k w_{nk}L_k}.$$

Then update each component with the single-observation normal-normal formula. Both updates use the OLD state; computing L_j with a posterior already conditioned on x would use the observation twice and misstate how well the previous belief predicted it. Update in parallel or compute all predictive likelihoods before overwriting components.

Implementation: keep normalized log weights where feasible, log φ = −0.5[log(2πV)+(x−μ)²/V], normalize via log-sum-exp, preserve zero weight as −∞. Avoid irreversible numerical underflow of tiny nonzero weights. Validate positive finite variances. Do not add arbitrary probability floors without explicit modelling justification.

## 5. Mixture moments: derivations
Tower property E[X]=E[E[X|Y]]. Conditional version E[X|Z]=E[E[X|Y,Z]|Z]; the outer weights must be conditional on Z. In discrete form, fixing Z=z: sum_y sum_x x P(X=x|Y=y,Z=z)P(Y=y|Z=z) = sum_x x P(X=x|Z=z). Continuous version uses densities/integrals.

Peter's law of total variance derivation (assume finite second moments): start with Var(X)=E[E[X²|Y]]−(E[E[X|Y]])². Add and subtract E[(E[X|Y])²], group the first difference as E[Var(X|Y)], the second as Var(E[X|Y]). Hence:

$$\operatorname{Var}(X)=E[\operatorname{Var}(X\mid Y)]+\operatorname{Var}(E[X\mid Y]).$$

Applied to posterior mixture:

$$m=\sum_jw_j\mu_j,\quad V_{mix}=\sum_jw_j V_j+\sum_jw_j(\mu_j-m)^2.$$

Example 0.9 N(4,.01)+0.1 N(4,1): mean 4, variance .109. Not N(4,.109); that is only a moment-matched approximation. At n=100 and x̄=2, H1 weight is approximately 1.72e−41, H1 component N(3,.005), H2 component N(204/101,1/101). Use approximate tolerances. Example 0.7 N(4,.01)+0.3 N(2.5,.5): mean 3.55, mixture variance .6295; independent weighted sum would have variance .0499 instead. Use this as a test for moment/sampling code.

## 6. Exact posterior sampling and strategies
Sample H~Categorical(w_1,…,w_K) then θ~N(μ_H,V_H). Two components: Bernoulli(w_1); K components: categorical or one-trial multinomial. Do not average independent component draws or replace mixture with a normal unless explicitly testing an approximation. The density is exactly sum_j w_j φ_j by total probability. Sample via cumulative probabilities and a uniform RNG; normal draws e.g. Box–Muller with guarded nonzero uniform. Inject RNG for tests.

At decision t, feasible blocks F_t have at least q tonnes left. Random chooses uniformly. Greedy chooses largest standard posterior mean. Standard TS independently draws θ_i from each feasible block's normal posterior, chooses largest. Hierarchical TS independently draws θ_i from each feasible block's mixture, chooses largest. Ties resolved consistently (proposed uniform random tie-break, owner to approve). Independence relies on our separate block priors; shared hyperparameters would require joint posterior draws. Only chosen block gets an observation/update. Do not sample from predictive observation distribution to select; sample underlying mean θ. q is equal so maximizing sampled mean maximizes sampled expected immediate reward.

## 7. Environment, oracle and regret
q>0 constant tonnes per operation; Q_i reserves; c_i=floor(Q_i/q) feasible full operations. n_i counts used. Stop after T_eff=min(T,sum c_i) or no eligible blocks. Reward r_t=q x_t (g when q tonnes and x g/t). Expected reward of block i = q θ_i*. Remaining Q_i−n_i q.

Oracle allocation solves max sum_i q θ_i* a_i subject to integer 0≤a_i≤c_i and sum_i a_i=T_eff. Fixed number of operations assumed; voluntary stopping/profit optimisation excluded. Sort descending true means and fill capacities. Exchange argument: swapping an operation from a lower-grade selected block to a higher-grade block with unused capacity weakly improves objective. Oracle prefix benchmark O(t) uses same rule for t operations. Strategy receives no true grades or oracle internals.

$$R_t=\sum_{s=1}^t q x_s,\quad M_t=\sum_i q n_i(t)\theta_i^*,\quad G_t=O(t)-M_t.$$

R realised, M sum of true conditional expected rewards for actual choices, G pathwise allocation pseudo-regret ≥0 (up to numerical error). Expected pseudo-regret averages G over campaigns. Prefix regret may decrease as allocations catch up; do not assert monotonicity. Realised reward can exceed expected oracle due to noise; this isn't negative pseudo-regret. Example q=100, capacities A40 B80 C50; true means 4,5,2, budget 100: oracle B80 A20 => 48,000g. A30 B60 C10 => 44,000g and G=4,000g.

## 8. Evaluation
Per-block estimation error m_i−θ_i* (signed), abs error; overall RMSE sqrt(sum errors² / block count) with equal block weights, include unobserved blocks. Plot posterior SD sqrt(V) or variance with units; distinguish mixture variance from observation variance. Track allocations, decision order, posterior weights and sampled estimates. Random belief diagnostic if provided uses normal update but never affects random selection. For independent campaign outputs Y_r, report mean, sample SD (R>1), MC SE = SD/√R. Paired algorithm differences use same formula on paired differences. Use empirical quantiles for variability if useful; interval on mean is not interval of individual outcomes. No claims from one lucky run. See PROJECT_SPEC for preregistered prediction and reserved-seed protocol.

## 9. Validation cases
- PDF at mean, categorical endpoints/zero weights, reproducible draws; statistical sampling checks with fixed seed and sensible tolerance.
- Sequential versus batch normal and mixture updates; equal components leave weights unchanged; one active component reduces to standard normal.
- Mixture moments above; Monte Carlo mixture samples reproduce moments within expected sampling error.
- Hypothesis likelihood test: old N(4,1), observation variance 1, x=2 yields predictive N(4,2), density ~0.10378; updated component N(3,.5) is for future observations, not current weight calculation.
- Oracle worked example, exact capacity, insufficient total reserves, zero-capacity blocks, all equal means, one feasible block, budget below capacity; no extractions after depletion. Prefix regret nonnegative. Reward units.
- Strategy state contains no truth; identical configured scenario across strategies; fixed seed repeatability and reset isolation; independent replicate streams; no stale UI results after configuration changes.

The formulas here are the agreed model, not evidence that one algorithm outperforms another. All experimental findings remain pending.
