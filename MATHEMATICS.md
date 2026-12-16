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

### Why sequential and batch inference agree

Peter independently derived this equivalence by recursive substitution. One observation $x_t$ is the aggregate mean grade (g/t) of one extraction. Its conditional variance $\sigma^2$ is measured across operations in $(\mathrm{g/t})^2$. It already describes material at the configured extraction scale. We do not divide it by tonnes or by the number of past observations.

Write $\lambda_t=1/V_t$ for precision and $b_t=\mu_t/V_t$ for the precision-weighted centre. The one-observation update gives

$$\lambda_t=\lambda_{t-1}+1/\sigma^2,\qquad b_t=b_{t-1}+x_t/\sigma^2.$$

Substitute the preceding update repeatedly. After $n$ observations of this block,

$$1/V_n=1/V_0+\sum_{t=1}^n1/\sigma^2=1/V_0+n/\sigma^2,$$
$$\mu_n/V_n=\mu_0/V_0+\sum_{t=1}^n x_t/\sigma^2=\mu_0/V_0+n\bar x/\sigma^2.$$

Taking the reciprocal of precision and multiplying the second equation by $V_n$ recovers the batch variance and mean. This also holds separately within each hypothesis. The base case is the prior. Each additional observation adds its two terms exactly once.

For a batch of $n>0$ new conditionally independent operations, $\operatorname{Var}(\bar X\mid\theta)=n\sigma^2/n^2=\sigma^2/n$. The predictive variance of that batch mean under a current component of variance $V$ is $V+\sigma^2/n$. For one incoming observation it is $V+\sigma^2$. Past evidence is already in the current posterior. Using the cumulative count again would overstate the new observation's precision. Equivalent inference for a fixed sequence still requires intermediate updates when an adaptive policy uses them to select the next block.

The largest feasible count per block is $n_{\max}=\min(T,c_i)$. Validation checks whether $1/V_0+n_{\max}/\sigma^2$ is representable for the standard prior and every component. This upper bound uses no observed data and leaves beliefs untouched.

### Numerical form of one Normal update

The precision form above is useful for derivation and independent batch tests. Direct evaluation of $\mu/V+x/\sigma^2$ can overflow even for a representable posterior mean. The usual incremental expression can lose a contribution when its gain rounds to one or when $x-\mu$ overflows. We use a symmetric version of the incremental update.

Let $s=\min(V,\sigma^2)$, $l=\max(V,\sigma^2)$ and $r=s/l$. Let $a$ be the grade associated with the smaller variance and $b$ the other grade. For equal variances choose the old mean as $a$. Dividing both precisions by $1/s$ gives relative precisions $1$ and $r$. Thus

$$V'=\frac{s}{1+r},\qquad
\mu'=\frac{a+rb}{1+r}=a+\frac{r(b-a)}{1+r}.$$

The smaller contribution has gain at most one half. For grades of the same sign use the incremental expression. The difference is bounded and no potentially overflowing sum of two large same-sign grades is formed. For opposite signs use $(a+rb)/(1+r)$ because subtraction could overflow. For example, equal variances and grades near opposite extremes average to zero. When $s/l$ is smaller than the smallest normal binary64 number, compute the weighted term $ry$ as $(y/l)s$. With $s=10^{-200}$, $l=10^{200}$ and $y=10^{300}$ the ratio alone underflows, while the contribution is $10^{-100}$.

Check finite grades, positive finite variances and representable precision before updating. Reject an overflowing precision sum or unusable posterior. Rounding may leave variance unchanged for negligible new precision. Strong cancellation can still reduce the relative accuracy of near-zero means. One step consumes one aggregate observation with the configured operation-level variance.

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

### Stable computation of the new hypothesis weights

For hypothesis $k$, the uncertainty in the mean and the independent noise in one extraction add. Write $s_k^2=V_{nk}+\sigma^2$. The likelihood $L_k$ evaluates the predictive **density** at the observed grade. A CDF would answer a different question, the chance of seeing a grade at or below $x$. The probability of any exact value under a continuous Normal is zero.

Taking natural logarithms of the Normal density gives

$$\log L_k=-\tfrac12\left[\log(2\pi)+\log(s_k^2)+\frac{(x-\mu_{nk})^2}{s_k^2}\right].$$

Compute this expression directly. Evaluating the density first can round it to zero before we take its logarithm. Set $a_k=\log w_{nk}+\log L_k$, so $\exp(a_k)=w_{nk}L_k$. Bayes' rule then gives

$$\log w_{n+1,j}=a_j-\log\left(\sum_k \exp(a_k)\right).$$

The logarithm turns a product into a sum but does not distribute over addition. To avoid exponentiating very negative numbers directly, let $m=\max_k a_k$. Factor out the same scale from every term.

$$\sum_k e^{a_k}=e^m\sum_k e^{a_k-m},\qquad
\operatorname{LogSumExp}(a)=m+\log\left(\sum_k e^{a_k-m}\right).$$

The factor $e^m$ cancels in the probability ratio. We never compute it. Subtract $m$ first to avoid subtracting two large, nearly equal numbers after normalization.

$$\log w_{n+1,j}=(a_j-m)-\log\left(\sum_k e^{a_k-m}\right).$$

For finite $m$, at least one shifted exponent is zero. Its exponential is one and every other term lies between zero and one. Tiny terms can still round to zero in the sum, but the denominator cannot vanish. Keep the normalized log weights for subsequent inference.

For $a=(-1000,-1002)$, direct exponentiation rounds both terms to zero in double precision. Shifting gives $(0,-2)$ and $\operatorname{LogSumExp}(a)=-1000+\log(1+e^{-2})\approx-999.873072$. The relative evidence remains $1:e^{-2}$. This changes only the calculation, preserving the model.

An initial zero weight has log weight $-\infty$ and remains zero. Reject NaN, positive infinity or an all-negative-infinity vector before shifting. Report the failure instead of resetting weights or adding a probability floor. Preserve each hypothesis ID as its parameters evolve.

### Initialization and simultaneous updates

The standard prior copies its own mean and variance. The hierarchical prior uses the shared geological centre and each prepared hypothesis variance, preserving ID and order. Normalize natural logs of positive prepared weights, with exact zero represented by $-\infty$. The inputs contain no stream or environmental truth. The initialization functions select only mathematical parameters and stable identifiers.

For an incoming grade, compute every active predictive log density from the old snapshot. If the variance sum overflows, evaluate the density of $X/2$ at $x/2$ with variance $V/4+\sigma^2/4$ and subtract $\log 2$ from the log density to restore the original units. With old $N(4,1)$, noise variance 1 and grade 2, the predictive density is $e^{-1}/\sqrt{4\pi}\approx0.1037768743551487$. The updated $N(3,0.5)$ applies to subsequent evidence.

Subtract the largest active log likelihood from all active log likelihoods before adding prior log weights. This common shift cancels in normalization and preserves unequal prior odds when the likelihoods share a huge negative value. Normalize the resulting log masses, then construct fresh distributions from the old snapshot. Inactive components receive the same conditional update for consistent histories and retain zero mass. A finite log mass or log ratio that becomes unrepresentable raises a numerical error.

A finite log weight below the ordinary exponential range can recover. For equal prior masses on $N(0,0.01)$ and $N(0,1)$ and unit noise, the first grade 100 drives the narrow component's ordinary probability below representable range. After a second grade of $-100$, the sample mean is zero and the batch odds for that component become $\sqrt{1.5/0.51}$. Dropping it at the first step would make recovery impossible.

## 5. Mixture moments: derivations
Tower property E[X]=E[E[X|Y]]. Conditional version E[X|Z]=E[E[X|Y,Z]|Z]; the outer weights must be conditional on Z. In discrete form, fixing Z=z: sum_y sum_x x P(X=x|Y=y,Z=z)P(Y=y|Z=z) = sum_x x P(X=x|Z=z). Continuous version uses densities/integrals.

Peter's law of total variance derivation (assume finite second moments): start with Var(X)=E[E[X²|Y]]−(E[E[X|Y]])². Add and subtract E[(E[X|Y])²], group the first difference as E[Var(X|Y)], the second as Var(E[X|Y]). Hence:

$$\operatorname{Var}(X)=E[\operatorname{Var}(X\mid Y)]+\operatorname{Var}(E[X\mid Y]).$$

Applied to posterior mixture:

$$m=\sum_jw_j\mu_j,\quad V_{mix}=\sum_jw_j V_j+\sum_jw_j(\mu_j-m)^2.$$

Example 0.9 N(4,.01)+0.1 N(4,1): mean 4, variance .109. Not N(4,.109); that is only a moment-matched approximation. At n=100 and x̄=2, H1 weight is approximately 1.72e−41, H1 component N(3,.005), H2 component N(204/101,1/101). Use approximate tolerances. Example 0.7 N(4,.01)+0.3 N(2.5,.5): mean 3.55, mixture variance .6295; independent weighted sum would have variance .0499 instead. Use this as a test for moment/sampling code.

### Computing moments at very different scales

Use total variance with the equivalent pairwise expression for its between-component term. For two independent component indices $J,K$ with probabilities $w$, expanding the square gives $E[(\mu_J-\mu_K)^2]=2\operatorname{Var}(\mu_J)$. The diagonal terms vanish and each unordered pair occurs twice. Therefore

$$V_{\rm mix}=\sum_j w_j V_j+\sum_{j<k}\left(\sqrt{w_jw_k}(\mu_j-\mu_k)\right)^2.$$

This avoids subtracting large raw second moments or rounding the centre before measuring the spread. For example, binary64 cannot represent the midpoint of $10^{16}$ and $10^{16}+2$, but two equally weighted components still have between-component variance 1. At the current cap of ten hypotheses, at most 45 pairs are needed.

Form the pair's log scale as half of each log weight added together. Apply the scale before squaring and, when necessary, before subtracting opposite signed means. Skip exact zeros. For subnormal probability factors evaluate the magnitude in log space so a large grade can still contribute. Sum with compensation for rounding, preserve exact common values and rescale convex averages near overflow. These measures cannot recover terms outside binary64 range. Nonfinite variance results raise errors. Moment and sampling operations never change the stored log weights.

## 6. Exact posterior sampling and strategies
Sample H~Categorical(w_1,…,w_K) then θ~N(μ_H,V_H). Two components: Bernoulli(w_1); K components: categorical or one-trial multinomial. Do not average independent component draws or replace mixture with a normal unless explicitly testing an approximation. The density is exactly sum_j w_j φ_j by total probability. Sample via cumulative probabilities and a uniform RNG; normal draws e.g. Box–Muller with guarded nonzero uniform. Inject RNG for tests.

At decision t, feasible blocks F_t have at least q tonnes left. Random chooses uniformly. Greedy chooses largest standard posterior mean. Standard TS independently draws θ_i from each feasible block's normal posterior, chooses largest. Hierarchical TS independently draws θ_i from each feasible block's mixture, chooses largest. Each maximum-based strategy breaks exact ties uniformly among maximizers using its own seeded stream. Independence relies on our separate block priors; shared hyperparameters would require joint posterior draws. Only chosen block gets an observation/update. Do not sample from predictive observation distribution to select; sample underlying mean θ. q is equal so maximizing sampled mean maximizes sampled expected immediate reward.

### Reproducible random draws

The hash initializes a stream. The generator advances that stream. Encode the JSON array [1, masterSeed, replicationIndex, purpose, id] in UTF-8 with no added whitespace or Unicode normalization. Version 1 uses a uint32 master seed (default 42), zero-based index, purpose "observation" or "strategy", and the exact block or strategy ID. Use MurmurHash3_x86_128 with internal seed 0, reading little-endian lanes and taking the four unsigned result words in reference order. Replace the absorbing all-zero state with [1,0,0,0].

Each xoshiro128** 1.1 closure owns its copied state. Its nonzero state cycle has period $2^{128}-1$. Uniform conversion version 2 consumes two successive raw words $u,v$. Take $a=\lfloor u/2^5\rfloor$ and $b=\lfloor v/2^6\rfloor$, then return $(a\,2^{26}+b)/2^{53}$. The numerator contains 27 high bits from the first word and 26 from the second. Its maximum is $2^{53}-1$, exactly representable. Stream-key version 1 and the raw reference sequence are unchanged. Milestone 2 used one word divided by $2^{32}$. Those uniform sequences and derived draws change, and legacy replay is unsupported. Distinct keys avoid sharing mutable state. Hash collisions and overlapping subsequences remain possible. This generator is for simulation only. See SOURCES.md for algorithms and reference vectors.

For independent ideal uniforms $0<U_1<1$ and $0\le U_2<1$, Box–Muller gives

$$r=\sqrt{-2\log U_1},\quad Z_1=r\cos(2\pi U_2),\quad Z_2=r\sin(2\pi U_2).$$

The two variates are independent standard Normals in the continuous model. Return $\mu+\sqrt{V}Z_1$ and cache $Z_2$ (including zero) in that stream's sampler. Transform the spare with the next call's parameters. A pair consumes two uniforms plus any radial zero retries. Reject 32 consecutive radial zeros and invalid uniform values. Keep signed samples unchanged.

Categorical sampling validates probabilities within $10^{-10}$ of unit sum, normalizes and scans half-open cumulative intervals in original hypothesis order. Skip zero widths. Only rounding residue can fall through to the last positive index. Grid spacing $2^{-53}$ is not a cutoff. A narrower interval may contain one grid point or none, depending on position. Cumulative rounding and ordinary probability underflow can also remove intervals. No probability floor or sorting is applied. A belief sampler consumes one categorical uniform for each mixture call, followed by the selected component's Normal draw. A standard belief skips the categorical step. The same stream-local Box–Muller spare can be used across components because it is still standardized. Keeping finite log weights protects later inference even if conversion to ordinary probabilities underflows.

### Numerical evaluation

For a Normal density at $x$, standardize first with $z=(x-\mu)/\sqrt V$. Evaluate $-\tfrac12(\log(2\pi)+\log V)-\tfrac12 z^2$ directly. Scale before squaring to avoid unnecessary overflow. Ordinary density can underflow to zero. An unrepresentable log density or normalized finite log ratio raises an error. LogSumExp excludes one maximum from the shifted sum and uses log1p on the remainder to preserve small contributions. Empty and all-zero masses have log sum $-\infty$ and cannot be normalized.

For informational warnings, $\Phi(z)=(1+\operatorname{erf}(z/\sqrt2))/2$. Use Abramowitz and Stegun 7.1.26 at $|z|/\sqrt2$, computing the small complementary tail directly. The stated erf absolute error of $1.5\times10^{-7}$ implies about $7.5\times10^{-8}$ CDF absolute error plus rounding. Relative accuracy in extreme tails can be poor. Zero maps exactly to 0.5. The warning uses a strict estimated probability above 1%. Values very close to the cutoff can be affected by approximation error. This CDF plays no role in Bayesian inference.

## 7. Environment, oracle and regret
q>0 constant tonnes per operation; Q_i reserves; c_i=floor(Q_i/q) feasible full operations. n_i counts used. Stop after T_eff=min(T,sum c_i) or no eligible blocks. Reward r_t=q x_t is signed. For physical grades in g/t and q tonnes, the product measures simulated contained grams. Expected reward of block i = q θ_i*. Remaining Q_i−n_i q.

Oracle allocation solves max sum_i q θ_i* a_i subject to integer 0≤a_i≤c_i and sum_i a_i=T_eff. Fixed number of operations assumed; voluntary stopping/profit optimisation excluded. Sort descending true means and fill capacities. Exchange argument: swapping an operation from a lower-grade selected block to a higher-grade block with unused capacity weakly improves objective. Oracle prefix benchmark O(t) uses same rule for t operations. Strategy receives no true grades or oracle internals.

$$R_t=\sum_{s=1}^t q x_s,\quad M_t=\sum_i q n_i(t)\theta_i^*,\quad G_t=O(t)-M_t.$$

R realised, M sum of true conditional expected rewards for actual choices, G pathwise allocation pseudo-regret ≥0 (up to numerical error). Expected pseudo-regret averages G over campaigns. Prefix regret may decrease as allocations catch up; do not assert monotonicity. Realised reward can exceed expected oracle due to noise; this isn't negative pseudo-regret. Example q=100, capacities A40 B80 C50; true means 4,5,2, budget 100: oracle B80 A20 => 48,000g. A30 B60 C10 => 44,000g and G=4,000g.

Even when all remaining means are negative, the oracle must fill the same number of operations. For a prefix of length t, exchanging one allocation from a lower mean to an available higher mean increases expected reward by q times their difference, regardless of sign. This establishes the same descending order and nonnegative prefix pseudo-regret for signed scenarios.

## 8. Evaluation

Within a simulation the environment generates exactly c_i independent observations per block. Each campaign reads index n_i before incrementing its own extraction count. Thus two strategies taking their third extraction from block i see the same observation even at different global operation numbers. The statistical model assumes independent replications. The implementation uses separately keyed pseudorandom streams. For a paired comparison use one difference per simulation and estimate its standard error from the sample SD of those differences divided by the square root of the replication count.
Per-block estimation error m_i−θ_i* (signed), abs error; overall RMSE sqrt(sum errors² / block count) with equal block weights, include unobserved blocks. Plot posterior SD sqrt(V) or variance with units; distinguish mixture variance from observation variance. Track allocations, decision order, posterior weights and sampled estimates. Random updates its own Normal belief for diagnostics only. For independent campaign outputs Y_r, report mean, sample SD (R>1), MC SE = SD/√R. Paired algorithm differences use same formula on paired differences. Use empirical quantiles for variability if useful; interval on mean is not interval of individual outcomes. No claims from one lucky run. See PROJECT_SPEC for preregistered prediction and reserved-seed protocol.

## 9. Validation cases
- PDF at mean, categorical endpoints/zero weights, reproducible draws; statistical sampling checks with fixed seed and sensible tolerance.
- Sequential versus batch normal and mixture updates; equal components leave weights unchanged; one active component reduces to standard normal.
- Mixture moments above; Monte Carlo mixture samples reproduce moments within expected sampling error.
- Hypothesis likelihood test: old N(4,1), observation variance 1, x=2 yields predictive N(4,2), density ~0.10378; updated component N(3,.5) is for future observations, not current weight calculation.
- Oracle worked example, exact capacity, insufficient total reserves, zero-capacity blocks, all equal means, one feasible block, budget below capacity; no extractions after depletion. Prefix regret nonnegative. Reward units.
- Strategy state contains no truth; identical configured scenario across strategies; fixed seed repeatability and reset isolation; independent replicate streams; no stale UI results after configuration changes.

The formulas here are the agreed model, not evidence that one algorithm outperforms another. All experimental findings remain pending.

## Modelling Assumptions and Open Research Questions

The Gaussian likelihood gives tractable conjugate updates and lets us study exploration and exploitation while controlling the uncertainty in each block. It has signed support. With $\sigma_i=\sqrt{\sigma_i^2}>0$, standardizing at zero gives

$$P(X_i<0)=P\left(\frac{X_i-\theta_i^*}{\sigma_i}<-\frac{\theta_i^*}{\sigma_i}\right)=\Phi(-\theta_i^*/\sigma_i).$$

At a true mean of zero, half the observations are negative. Clipping at zero censors the data and places probability mass at zero. Rejecting negative draws truncates the distribution. Either changes the likelihood. We retain signed observations and interpret signed rewards in grade-times-tonnage units. A negative reward has no literal interpretation as mineral mass.

- **Positive support and barren blocks.** Could Gamma or log-normal observations preserve tractable inference? Which priors, predictive densities and posterior samplers would they require? For nonnegative $X$, $E[X]\geq\epsilon P(X\geq\epsilon)$ for every $\epsilon>0$. A zero mean therefore forces $X=0$ almost surely and variance zero. Should a separate geological state represent structural zeros?
- **Economics.** With extraction costs and voluntary stopping, how would the oracle and a learner value one more observation when expected net reward is negative?
- **Operations.** How would stochastic equipment productivity, variable tonnage and uncertain depletion change feasible allocations?
- **Spatial information.** How could observing one block revise beliefs about neighbouring blocks and change the next decision?
- **Application.** Which field data, geological checks and operational validation would a research platform need before its findings could inform actual mine planning? This laboratory is a controlled mathematical experiment.

### What determines the variability of an extraction grade?

How do sampling unit size, extraction tonnage, spatial dependence and mineral occurrence affect the variability of aggregate grades? For $m$ equal-mass units with grades $Y_j$,

$$\operatorname{Var}\left(\frac1m\sum_jY_j\right)=\frac{\sum_j\operatorname{Var}(Y_j)+2\sum_{j<k}\operatorname{Cov}(Y_j,Y_k)}{m^2}.$$

Independent identically distributed units of variance $\tau^2$ give $\tau^2/m$. Positive spatial covariance can reduce the benefit of averaging. Dividing 100 tonnes into more labels creates no new independent evidence. The laboratory keeps tonnage and operation-level variance independently configurable to isolate their effects. Future research could model occurrence counts with a Poisson model where justified, positive continuous quantities with a Gamma model, and barren material through a separate zero state. How would sampling geometry and spatial structure inform those choices?
