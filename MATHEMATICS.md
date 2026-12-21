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

#### Arithmetic worked examples

In posterior.ts, updateNormal keeps each grade paired with its own variance. Factor $1/s$ from both the numerator and denominator. Since $1/l=(1/s)r$, the sum of precisions is $(1/s)(1+r)$ and the weighted numerator is $(1/s)(a+rb)$. Thus $0<r\le1$ and $r/(1+r)\le1/2$ in real arithmetic. The following cases explain the two branches and the scaling safeguard.

| Inputs | Potential failure | Calculation used |
| --- | --- | --- |
| $\mu=x=10^{300}$, $V=\sigma^2=10^{-200}$ | $\mu/V=10^{500}$ overflows | Equal grades give zero correction, retaining $10^{300}$ |
| $a=b=10^{308}, r=1$ | $a+rb=2\times10^{308}$ overflows | Same signs give $a+r(b-a)/(1+r)=10^{308}$ |
| $a=10^{308}, b=-10^{308}, r=1$ | $b-a$ overflows | Opposite signs give $(a+rb)/(1+r)=0$ |
| $\mu=V=10^{200},x=0,\sigma^2=1$ | $V/(V+1)$ rounds to one and the prior contribution disappears in the usual increment | Anchor at $x=0$, so $r\mu=1$ and the result is approximately 1 |

In the $10^{-400}$ ratio example above, $1+r$ rounds to one. That rounding is harmless at this scale when $a=0$, while rounding $ry$ to zero would lose the entire answer. Even a nonzero represented $r$ can be too small to change one. The precision guard deliberately rejects an infinite precision sum even if the ratio form could return a finite positive variance. This conservative input domain is shared with validation. Tests in posterior.test.ts use an independent batch formula in ordinary ranges and hand-calculated values at extreme scales.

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

#### Why there are two shifts

Here $L_j$ denotes a **log** density, the logarithm of the likelihood in the unlogged formula above. First, normalLogPdf evaluates it directly to avoid initial density underflow. Second, updateMixture centers the active likelihoods at $c=\max_{w_j>0} L_j$. Multiplying both numerator and denominator by the same $e^{-c}$ gives

$$w'_j=\frac{w_j e^{L_j}e^{-c}}{\sum_k w_k e^{L_k}e^{-c}}
=\frac{w_j e^{L_j-c}}{\sum_k w_k e^{L_k-c}}.$$

The code subtracts $c$ without forming $e^{-c}$. For prior weights 0.8 and 0.2 and equal log likelihoods $-10^{20}$, both uncentered additions round to the same number. Normalizing them would yield 0.5 each. Centering leaves the original odds intact. It cannot restore differences lost during evaluation of the log densities themselves.

Third, normalizeLogWeights shifts the combined $a_j=\log w_j+(L_j-c)$ by their own maximum $m$, using $(a_j-m)-\log\sum_k e^{a_k-m}$. Finally, log1p preserves small contributions beside one as described above. The two maxima apply to different quantities. Individual stored log weights must be nonpositive even if a small positive value would pass the aggregate normalization tolerance. A malformed belief raises an error without changing any weight. Scenario validation still rejects overflow of the predictive variance sum. The density rescaling fallback is available for direct mathematical calls only.

#### Inactive hypotheses

An exact zero is excluded from active evidence, moment contributions and selection. A conditional distribution on an event of probability zero is not uniquely specified by the joint measure. Peter chose to keep updating the separately supplied Normal parameters for teaching and diagnostic continuity. With centres 4, variances 0.01 and 1, weights 1 and 0, grade 2 and noise variance 1, the updated centres are $402/101\approx3.980198$ and 3. The variances are $1/101\approx0.00990099$ and 0.5. Weights remain 1 and 0. The hypothesis ID still resolves the inactive display label.

Even an inactive update must succeed. For example, two variances of $10^{-308}$ can overflow the precision sum. The error identifies the hypothesis, and applyExtraction adds the block ID. No partial snapshot is returned. The inactive and recovery cases in posterior.test.ts distinguish deliberate zero mass from a finite log weight such as $-900$ whose exponential rounds to zero. With equal predictive variances 2, centres 60 and 0 and grade 60, a log-likelihood advantage of $60^2/4=900$ restores equal odds in that example.

## 5. Mixture moments: derivations
Tower property E[X]=E[E[X|Y]]. Conditional version E[X|Z]=E[E[X|Y,Z]|Z]; the outer weights must be conditional on Z. In discrete form, fixing Z=z: sum_y sum_x x P(X=x|Y=y,Z=z)P(Y=y|Z=z) = sum_x x P(X=x|Z=z). Continuous version uses densities/integrals.

Peter's law of total variance derivation (assume finite second moments): start with Var(X)=E[E[X²|Y]]−(E[E[X|Y]])². Add and subtract E[(E[X|Y])²], group the first difference as E[Var(X|Y)], the second as Var(E[X|Y]). Hence:

$$\operatorname{Var}(X)=E[\operatorname{Var}(X\mid Y)]+\operatorname{Var}(E[X\mid Y]).$$

Applied to posterior mixture:

$$m=\sum_jw_j\mu_j,\quad V_{mix}=\sum_jw_j V_j+\sum_jw_j(\mu_j-m)^2.$$

Example 0.9 N(4,.01)+0.1 N(4,1): mean 4, variance .109. Not N(4,.109); that is only a moment-matched approximation. At n=100 and x̄=2, H1 weight is approximately 1.72e−41, H1 component N(3,.005), H2 component N(204/101,1/101). Use approximate tolerances. Example 0.7 N(4,.01)+0.3 N(2.5,.5): mean 3.55, mixture variance .6295; independent weighted sum would have variance .0499 instead. Use this as a test for moment/sampling code.

### Computing moments at very different scales

For a fixed index $j$, $\mu_j=E[X\mid H=j]$ is a constant. The random variable $\mu_H=E[X\mid H]$ takes those constants with probabilities $w_j$, hence $E[\mu_H]=m$. All probabilities here are conditional on the current evidence. Let $J,K$ be independent categorical draws with this same distribution, $A=\mu_J$ and $B=\mu_K$. Identical distributions imply $E[A]=E[B]=m$ and $E[A^2]=E[B^2]$. Independence gives $E[AB]=m^2$. Consequently

$$E[(A-B)^2]=E[A^2]+E[B^2]-2E[AB]=2(E[A^2]-m^2)=2\operatorname{Var}(A).$$
$$\operatorname{Var}(\mu_H)=\sum_jw_j(\mu_j-m)^2
=\frac12\sum_j\sum_k w_jw_k(\mu_j-\mu_k)^2
=\sum_{j<k}w_jw_k(\mu_j-\mu_k)^2.$$

The diagonal vanishes, and each off-diagonal difference occurs twice. For the 0.7/0.3 example $E[A^2]=E[B^2]=0.7(16)+0.3(6.25)=13.075$. The independent draws can have different values. The mean is 3.55, within-component variance $0.7(0.01)+0.3(0.5)=0.157$ and between-component variance $0.7(0.3)(4-2.5)^2=0.4725$, giving 0.6295. For equal centres 4 the between term vanishes, so $0.9(0.01)+0.1(1)=0.109$.

The implementation therefore uses

$$V_{\rm mix}=\sum_j w_j V_j+\sum_{j<k}\left(\sqrt{w_jw_k}(\mu_j-\mu_k)\right)^2.$$

This avoids subtracting large raw second moments or rounding the centre before measuring the spread. For example, binary64 cannot represent the midpoint of $10^{16}$ and $10^{16}+2$, but two equally weighted components still have between-component variance 1. At the current cap of ten hypotheses, at most 45 pairs are needed.

Form the pair's log scale as half of each log weight added together. Apply the scale before squaring and, when necessary, before subtracting opposite signed means. Skip exact zeros. For subnormal probability factors evaluate the magnitude in log space so a large grade can still contribute. Sum with compensation for rounding, preserve exact common values and rescale convex averages near overflow. These measures cannot recover terms outside binary64 range. Nonfinite variance results raise errors. Moment and sampling operations never change the stored log weights.

For the $10^{16}$ example above, rounding the midpoint to the lower endpoint gives $(0^2+2^2)/2=2$ instead of the true between-component variance 1. The pairwise result is $0.5(0.5)2^2=1$, giving total variance 3 when each component variance is 2. This costs $O(K^2)$ versus $O(K)$ for the central form. The choice is provisional pending engine benchmarks. Strategy decisions do not compute mixture variance.

#### Signed products and the order of operations

For nonzero differences and positive masses, an alternative mathematical expression is $B_{jk}=\exp(\log w_j+\log w_k+2\log|\mu_j-\mu_k|)$. Real logarithms require positive arguments and $\log(x^2)=2\log|x|$ for $x\ne0$. The square removes sign. A weighted mean must retain it.

The executed path in beliefVariance forms $\log\alpha=(\log w_j)/2+(\log w_k)/2$, where $\alpha=\sqrt{w_jw_k}$. Halving before addition avoids unnecessary overflow of negative logs. If $a-b$ is finite, scale that difference. Otherwise distribute the scale and subtract $\alpha a-\alpha b$. Then square the scaled difference. The internal weightedValue helper independently chooses how to multiply each finite value $v$ by the scale with log weight $h\le0$.

- If $v=0$ or $h=-\infty$, return zero directly. The product has no contribution and no logarithm of zero is needed.
- If $h<\log(2^{-1022})$, use $\operatorname{sign}(v)\exp(\log|v|+h)$. The sign comes from the grade. For positive variance this reduces to $\exp(\log V+h)$.
- Otherwise use $v\exp(h)$. The scale is at most one and cannot magnify a finite input. A large or tiny value alone does not trigger logarithmic conversion.

checkMixture guards these contracts before computing moments. The normal range of binary64 starts at $2^{-1022}\approx2.225\times10^{-308}$ in magnitude. Subnormals extend to $2^{-1074}\approx4.941\times10^{-324}$ with fewer significant bits. Monotonicity of log gives the threshold $-1022\log 2\approx-708.3964$. For example $e^{-744}\approx7.672\times10^{-324}$ rounds to about $9.881\times10^{-324}$. The product path switches before that loss of relative precision, while avoiding unnecessary logarithms in ordinary cases. Its speed has not been benchmarked.

| Example | Numerical consequence |
| --- | --- |
| $\log w_j=-800$, $w_k\approx1$, difference $10^{200}$ | Direct evaluation gives zero times infinity. $\exp(-800+400\log 10)\approx3.668\times10^{52}$. The implementation uses log scale about $-400$ before squaring. |
| $w_j=10^{-200}$, $w_k\approx1$, difference $10^{200}$ | Scale by $10^{-100}$ first to obtain $10^{100}$, whose square is $10^{200}$. |
| $a=10^{308}, b=-10^{308},\alpha=10^{-200}$ | Subtracting first overflows. Scaled terms are $\pm10^{108}$ and the squared difference is about $4\times10^{216}$. |
| $w=0.2$, values $5,-5,0$ | Contributions are $1,-1,0$. |
| $w=10^{-400}, v=10^{300}$ | A finite stored log weight preserves $10^{-100}$ despite ordinary weight underflow. |
| $v=10^{-320}, w=0.5$ | The product is subnormal. In contrast $10^{-300}10^{-100}$ rounds to zero even if the intermediate logarithms are finite. |

A logarithm cannot restore information already lost to overflow or underflow before the helper receives it. The unrepresentable final result of an individual product may underflow. Stored log probabilities remain unchanged.

#### Compensated summation and convex averages

The shared compensatedSum in probability.ts uses Neumaier's method (see SOURCES.md). For running total $S$, incoming $x$ and rounded sum $T=\operatorname{fl}(S+x)$, the algebraic residual is $S+x-T$. Repeating the original sum would repeat its rounding. Use $(S-T)+x$ if $|S|\ge|x|$ and $(x-T)+S$ otherwise. The larger magnitude determines which operand dominates the rounding, regardless of sign. Accumulate this residual in $C$, replace $S$ by $T$ and finally return $S+C$.

| Input sequence | Running $(S,C)$ after each addition | Returned value |
| --- | --- | --- |
| $10^{16},1,1$ | $(10^{16},0)$, $(10^{16},1)$, $(10^{16},2)$ | $10^{16}+2$, whereas ordinary addition loses both ones |
| $10^{16},10^{-16}$ | $(10^{16},0)$, $(10^{16},10^{-16})$ | $10^{16}$ after final rounding |
| $10^{16},10^{-16},-10^{16}$ | Same first two pairs, then $(0,10^{-16})$ | $10^{-16}$, whereas ordinary summation gives zero |

The accumulator uses linear time and constant extra space, separate from arrays of terms. The correction and final addition still round. Extra arithmetic does not increase the precision of the returned number or guarantee protection against overflow.

With nonnegative normalized weights, $A=\sum_jw_jx_j$ lies between the active extrema. This holds separately for the mean and within-component variance. Total variance includes spread between components and can exceed every component variance. For eight identical largest finite values, rounding $\exp(\log(1/8))$ can make the ordinary weighted sum overflow. weightedAverage filters exact zeros, returns identical active values directly (including all zeros), then tries compensated signed products. Only for a nonfinite result does it use $c=\max_j|x_j|$, $y_j=x_j/c$ and

$$A=\left(\frac{\sum_j\mathrm{weightedValue}(y_j,\log w_j)}{\sum_j\exp(\log w_j)}\right)c.$$

Division by the represented mass compensates for rounding around one. For example, values $(1,1.5,1.6)\times10^{308}$ and weights $(0.5,0.3,0.2)$ give $c=1.6\times10^{308}$, scaled values $(0.625,0.9375,1)$, average 0.79375 and restored value $1.27\times10^{308}$. This illustrates the arithmetic without requiring a fallback. Rescaling can lose tiny contributions. A nonfinite restored result raises an error. See posterior.test.ts for distinct near-maximum values that actually trigger the fallback and probability.test.ts for residuals of both signs.

## 6. Exact posterior sampling and strategies
Sample H~Categorical(w_1,…,w_K) then θ~N(μ_H,V_H). Two components: Bernoulli(w_1); K components: categorical or one-trial multinomial. Do not average independent component draws or replace mixture with a normal unless explicitly testing an approximation. The density is exactly sum_j w_j φ_j by total probability. Sample via cumulative probabilities and a uniform RNG; normal draws e.g. Box–Muller with guarded nonzero uniform. Inject RNG for tests.

At decision t, feasible blocks F_t have at least q tonnes left. Random chooses uniformly. Greedy chooses largest standard posterior mean. Standard TS independently draws θ_i from each feasible block's normal posterior, chooses largest. Hierarchical TS independently draws θ_i from each feasible block's mixture, chooses largest. Each maximum-based strategy breaks exact ties uniformly among maximizers using its own seeded stream. Independence relies on our separate block priors; shared hyperparameters would require joint posterior draws. Only chosen block gets an observation/update. Do not sample from predictive observation distribution to select; sample underlying mean θ. q is equal so maximizing sampled mean maximizes sampled expected immediate reward.

### Decision inputs and random consumption

In strategies.ts, projectStrategyInput uses the prepared block order and a one-to-one mapping of IDs to counts. It filters out $n_i=c_i$ and rejects inconsistent snapshots. Random sees only feasible IDs. Its separate Normal estimate is updated for diagnostics. Greedy and standard TS see fresh Normal snapshots, hierarchical TS fresh mixtures including hypothesis IDs and log weights. No label, capacity, count, observed stream, hidden grade or evaluation metric enters selection. IDs are stable across renames. The selector receives a temporary projection with no persistent identity. See strategies.test.ts for hidden-field injection and mutation tests.

For $k$ feasible IDs, Random chooses index $\lfloor kU\rfloor$. Greedy maximizes the current Normal mean. Standard TS draws one underlying mean per feasible block. Hierarchical TS draws one component followed by one underlying mean for each feasible block. No observation noise is added. Equal tonnage makes maximizing sampled grade equivalent to maximizing sampled immediate expected reward. The maximum starts at negative infinity so negative grades remain eligible. For $k$ exact maximizers use the same equal-width intervals among those IDs only. There is no tie tolerance. These intervals are uniform in the ideal model with the finite-grid qualifications below.

Each createStrategySelector closure owns a single strategy's decision stream and Normal spare for one campaign. A unique maximizer or a sole Random option consumes no selection uniform. Otherwise selection uses one uniform. Both TS rules still sample a sole feasible block and return the actual sampled means for every feasible ID. Random and Greedy produce no sampled means. An empty projection signals depletion. A direct attempt to select from it raises an error. The campaign runner checks budget and depletion first.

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

### Operational transitions and prefix optimality

In environment.ts, readObservation takes a supplied, immutable per-block simulated stream of length $c_i$, including when $T<c_i$. It reads only the selected own array entry at the old count $n_i$. For $Q_i=250$ tonnes and $q=100$, two operations leave 50 unextractable tonnes. A grade of $-1$ g/t gives signed reward $-100$ in grade-times-tonnage units. applyExtraction validates the chosen state, computes $qx$, conditions its belief exactly once on $x$ with the known operation-level variance and returns a new block with count $n_i+1$. Residual quantities are derived. extractBlock composes lookup and update. Failure leaves the previous block and stream unchanged. No stream builder or cumulative campaign transition is part of this primitive.

For $C=\sum_i c_i$ and $0\le t\le\min(T,C)$, oracle.ts maximizes $q\sum_i a_i\theta_i^*$ subject to integer $0\le a_i\le c_i$ and $\sum_i a_i=t$. Each exchange from lower grade $j$ into spare higher-grade capacity $i$ changes the objective by $q(\theta_i^*-\theta_j^*)\ge0$. Repeating exchanges fills the descending list. Equal-grade exchanges have zero cost, so configuration order breaks oracle ties deterministically. This argument assumes fixed positive tonnage, fixed operation count and no costs, sequence restrictions or voluntary stopping. Truth is used only for evaluation here. Realized $R_t$ uses observations. Expected $M(t)$ uses the actual counts and true means. Neither Thompson draws nor observation noise enter $O(t)$ or $M(t)$.

For the worked case, $100(80\cdot5+20\cdot4)=48000$ g and $100(30\cdot4+60\cdot5+10\cdot2)=44000$ g. The matched prefix gap is 4000 g. For two one-operation blocks with grades 5 and 2 and $q=1$, taking the second first gives $G(1)=5-2=3$. At $t=2$ both allocations yield 7 and $G(2)=0$. The zero prefix has $O=M=G=0$.

#### Subtract allocations before rounding totals

Let $d_i=a_i-n_i(t)$. Equal counts imply $\sum_i d_i=0$. Pair positive deficits with negative excesses in sorted grade order. For each matched quantity $k$ the loss is $kq(\theta_i^*-\theta_j^*)$. Summing gives $q\sum_i d_i\theta_i^*=O(t)-M(t)$. All pairs have nonnegative gains. Matching advances through the list in linear time after the initial sort. There is no flooring of negative regret. A reversed exchange, nonfinite reward or nonfinite accumulated loss raises an error.

Compensated sums compute both reported totals and the exchange losses. For $q=1$, a shared contribution of $10^{16}$ can make a remaining 1 versus 0 disappear in rounded totals. The exchange still reports regret 1. Conversely $6(0.3)$ can round below $1(0.3)+5(0.3)$ for tied grades, where the exchange loss is exactly zero. The two totals remain useful reports. Subtracting them would lose the 1 g difference for three unit-capacity blocks of grades $10^{16},1,0$ when the oracle takes the first two and the campaign takes the first and third. For the tied example the represented totals are 1.7999999999999998 and 1.8. A heuristic tolerance on that subtraction had no derived error bound. We removed the diagnostic and require all integer differences to be exhausted exactly.

These exchanges are hypothetical accounting. With $q=100$, A at 4 with capacity 40 and B at 5 with capacity 80, allocations A40/B60, A39/B61 and A20/B80 yield 46000, 46100 and 48000 g respectively. Each strict improvement adds $100(5-4)=100$ g. No ore moves between blocks and past actions remain unchanged.

For each deficit $d_i>0$ and excess $d_j<0$, take $k=\min(d_i,-d_j)$, decrease $d_i$ by $k$ and increase $d_j$ by $k$. This removes exactly $kq(\theta_i^*-\theta_j^*)$ from the outstanding gap. A reversed pair would allow improving the oracle itself by a swap. Thus the sum avoids cancellation. In the three-block 4000 g case, B needs 20 more operations. Matching 10 each from A and C gives $1000+3000$. Now take grades 5,4,2 with capacities 40,30,20 and $t=70$. Against oracle (40,30,0), actual (35,15,20) has excess 20 in C. Only five can replace missing A operations. The rest replace B, giving $5(100)(5-2)+15(100)(4-2)=4500$ g. Using the highest grade for all 20 gives an infeasible 6000 g.

### Shared simulated observations and sequential conditioning

Hold true means, reserves, priors, noise and budget fixed across replications. In each replication generate $X_{i,r}\mid\theta_i^*\sim N(\theta_i^*,\sigma_i^2)$ independently under the model for $0\le r<c_i$. Each draw is one operation average in g/t, including signed and zero values. The variance already applies to that average. The budget does not shorten streams. The block's stable ID determines its stream key. Within a campaign one decision sampler serves successive feasible blocks in configuration order. For draws 4.2, 5.1, 3.8, order A,B,C gives B the maximum, while C,A,B gives A the maximum even with identical beliefs. Keep both IDs and order for replay. Each source retains its own standardized Normal spare. Key separation supports reproducible simulation without proving mathematical independence or nonoverlap.

For A with $Q=250$, $q=100$, prior $N(4,1)$ and noise variance 4, stream $[-1,0]$ gives batch precision $1+n/4$ and precision-weighted numerator $4+\sum x/4$. At index 0 we get $N(3,0.8)$, count 1, 150 tonnes left and reward −100. Adopting that snapshot before reading index 1 gives $N(3.75/1.5,1/1.5)=N(2.5,2/3)$, count 2, 50 tonnes left and cumulative −100. Starting from the prior with 0 alone gives $N(3.2,0.8)$. Looking up a stale count reuses −1. Conditioning twice on −1 gives $N(7/3,2/3)$. Only extraction conditions the belief. The campaign replaces the selected block once and evaluates those new counts.

The runner carries a private Neumaier sum and correction for signed $qx$ terms so $10^{16},1,-10^{16}$ can recover 1. It publishes the corrected total with the state and both records after evaluation succeeds. A displayed total alone cannot restore the accumulator or RNG caches. A failed campaign cannot resume. A fresh replay reproduces its stream from the seed. Internal calculations use binary64 throughout. Peter's preference of up to 12 decimal places applies only to future reward, expected reward and regret display. Trailing zeros are optional and decimal accuracy depends on magnitude.

Tests in oracle.test.ts also compare all allocations at each prefix against brute force for signed, tied and zero grades.

## 8. Evaluation

Within a simulation the environment generates exactly c_i independent observations per block. Each campaign reads index n_i before incrementing its own extraction count. Thus two strategies taking their third extraction from block i see the same observation even at different global operation numbers. The statistical model assumes independent replications. The implementation uses separately keyed pseudorandom streams. For a paired comparison use one difference per simulation and estimate its standard error from the sample SD of those differences divided by the square root of the replication count.
### Configured variance and computed precision

All configured observation, standard prior and component prior variances, including those of inactive hypotheses, must lie in $[10^{-12},10^{12}]$ in $(\mathrm{g/t})^2$. These inputs represent variability of an operation average or uncertainty about its mean. They correspond to SDs from $10^{-6}$ to $10^6$ g/t. Sample variance computed across outcomes has a different role.

For one Normal component after $n$ observations, reciprocal addition gives

$$0<\frac{1}{V_n}=\frac{1}{V_0}+\frac{n}{\sigma^2}\le (1+n)10^{12},
\qquad V_n\ge\frac{10^{-12}}{1+n}.$$

Both terms increase in precision as the input variances decrease. At the current budget ceiling of 1000 this gives a lower bound of about $9.99\times10^{-16}$. Even a hypothetical million observations would give about $10^{-18}$ and precision about $10^{18}$, far from binary64 underflow and overflow respectively. This illustrates headroom only. The operation cap stays at 1000.

The bounds apply only on input. For $V_0=\sigma^2=10^{-12}$, $V_1=5\times10^{-13}$ is valid. Components shrink in exact arithmetic, though a small update can round away. Changing mixture weights and separation of component means can increase total mixture variance. No posterior floor applies. Zero would assert artificial certainty and make reciprocal precision unusable. Unrepresentable precision or invalid computed variance stops the affected replication. Preserve intentional zero weights as $-\infty$ on the log scale and finite log weights even if exponentiation gives zero.

An earlier test used $V_0=1$ and $\sigma^2=4/\mathrm{MAX\_VALUE}$. Rounded batch $4/\sigma^2$ passed the finite check while successive reciprocal updates overflowed on operation four. Preparation now rejects the noise variance and a direct inference regression still exercises the failure. Variance bounds cannot control all evidence calculations. For example, in the simulated stress test with hidden grade $1.5\times10^{154}$, centre 0, noise variance 1 and component variances $10^{-12},10^{12}$, the narrow hypothesis's previous log weight is finite. The next log mass overflows negatively. The simulation fails explicitly because treating the overflow as intentional zero would change the model.

### Execution identity, pairing and exclusions

A Web Crypto identifier distinguishes executions. Descendant references encode parent identity and local index or strategy. Replay changes these identifiers while preserving the stream keys, which depend only on the master seed, zero-based replication index, purpose and stable block or strategy ID under the recorded versions. Pause and resume preserve the execution itself. A failure never causes replacement draws or renumbering of later replications.

Let $I_s=1$ only when all four strategies complete replication $s$, and $S_{\rm ok}=\sum_s I_s$. Store complete pairs only. For any final outcome, allocation, paired difference or prefix quantity, use

$$\bar Y_{\rm ok}=\frac{\sum_{s:I_s=1} y_s}{S_{\rm ok}},\qquad
s_{\rm ok}^2=\frac{\sum_{s:I_s=1}(y_s-\bar Y_{\rm ok})^2}{S_{\rm ok}-1}.$$

Failed outcomes can be undefined. Discard their entire temporary buffer, even the successful strategies and zero prefix. For zero successes all statistics are absent. For one success the mean exists and SD and estimated SE are unavailable. With at least two, use $s_{\rm ok}/\sqrt{S_{\rm ok}}$ for estimated SE. In the following derivations $S$ means the eligible sample size. The unconditional full-scenario expectation and the expectation conditional on success can differ if failure depends on observations or decisions. Pairing preserves a common subset without correcting that selection bias. Failure rate for a finished batch is failures divided by attempts. Cancellation leaves incomplete or unstarted attempts and produces no final estimate.

Illustrative disclosure only. “Statistical summaries are based on 97 successfully completed simulations out of 100 attempted simulations. Three failed simulations were excluded. Results are conditional on successful execution and may be affected by selection bias.”

### Replication uncertainty and pairing

For a fixed scenario $O(t)$ is deterministic. Although $M_t$ uses true means, the allocation can depend on earlier random observations and decisions. The next selected observation has conditional mean $\theta_i^*$ given the past and the choice of block $i$. Hence $\mathbb E[R_t-M_t]=0$ by summing mean-zero increments. Conditioning on the entire final allocation can reveal earlier noise, so this reasoning conditions only on information available before each observation. Prefix zero has $R=M=O=G=0$.

For one strategy and scalar final $Y$ (realized reward, expected allocation reward or regret in grams), use $S$ independent replication units. With population variance $\tau^2$, independent cross terms vanish and
$$\operatorname{Var}(\bar Y)=S^{-2}\sum_s\operatorname{Var}(Y_s)=\tau^2/S.$$
Estimate population SD by $s_Y=\sqrt{\sum_s(y_s-\bar y)^2/(S-1)}$ and the standard error of the mean by $s_Y/\sqrt S$. SD describes campaign spread, SE estimates uncertainty in the average. One observation gives its own mean and null SD and SE. Equal values for $S\ge2$ give zero estimated spread, with no guarantee of zero population uncertainty. The theoretical six-SE sampler tests address a different question.

For means, accumulate with compensation, scaling by the next covering power of two if addition threatens overflow and adjusting the final divisor accordingly. This avoids repeatedly rounding division by an odd count near the largest finite number. For spread, compute offsets $u_s=y_s/h-y_1/h$ with $h=2$ if direct subtraction overflows and 1 otherwise. For nonconstant data set $a=\max|u_s|$, $z_s=u_s/a$. Translation leaves variance unchanged and scaling multiplies SD by the absolute scale, giving
$$s_Y=ha\sqrt{\sum_s(z_s-\bar z)^2/(S-1)}.$$
Use compensated sums for both passes. Subtracting the origin first preserves the difference between $10^{16}$ and $10^{16}+2$ even when their midpoint rounds to an endpoint. Their sample SD is $\sqrt2$. Taking the root before rescaling can represent SD even when its square overflows. Binary64 can still lose extremely small contributions. Unrepresentable totals, differences or SD and detected nonzero spread collapsing to zero fail explicitly.

Strategy outcomes share common random observations within replication. With reference A and candidate B use $D_s=Y_{B,s}-Y_{A,s}$ for either reward and $G_{A,s}-G_{B,s}$ for regret reduction. Positive means improvement in grams. Expanding the square of the centered difference gives
$$\operatorname{Var}(B-A)=\operatorname{Var}(B)+\operatorname{Var}(A)-2\operatorname{Cov}(B,A).$$
Positive covariance reduces variance, negative covariance increases it. Use the actual paired $D_s$ and estimate SE by $s_D/\sqrt S$. For A [100,120,140] and B [110,125,155], differences [10,5,15] have mean 10, sample SD $\sqrt{(0+25+25)/2}=5$ and SE $5/\sqrt3$. Neither operations nor four strategies multiply the replication count. Mean prefixes describe progression only. No averaged posterior, confidence bands, significance decision, chosen baseline or locked evaluation follows from these development checks.

### Numerical examples and test references

For constant $c$, $(x_i-c)-(\bar x-c)=x_i-\bar x$, so $\operatorname{Var}(X-c)=\operatorname{Var}(X)$. Scaling deviations by $b$ scales variance by $b^2$ and SD by $|b|$. The first value provides a convenient origin. Choosing the largest cannot always help. For $[-10^{308},10^{308}]$ subtracting either endpoint would yield positive or negative overflow of magnitude $2\times10^{308}$. Underflow concerns small magnitudes near zero. Halve both operands only when necessary to avoid losing very small values. With $h=2$ here, $a=10^{308}$ and scaled observations $[0,1]$, multiply scaled SD by $a$ first and $h$ last. Forming $ha$ first would overflow. Constant samples are handled before division by zero scale.

- For $[10^{16},10^{16}+2]$ the raw midpoint loses 1. Deviations from the rounded endpoint give sample SD 2. Offsets $[0,2]$ have mean 1 and sample SD $\sqrt2$, hence SE 1.
- For $[0,10^{200}]$ normalized values $[0,1]$ give SD $10^{200}/\sqrt2$ without squaring $10^{200}$.
- For reference rewards [1000,5000,3000] and candidate [1100,5100,3100], every difference is 100. Sample SD and estimated SE are zero despite variation in the individual strategies. This observation cannot establish zero population uncertainty. Covariance explains the effect and is unnecessary in the direct difference calculation.

For deterministic checks, $y$ is an independently calculated reference statistic and $\hat y$ the implementation result. The reference mean may describe realized rewards or paired differences. It is distinct from $M(t)$, which evaluates one allocation at fixed true grades. For ordinary summaries the maximum acceptable absolute test error is $2\times10^{-14}\max(1,|y|)$. For [46000,48000,50000] g from one strategy the mean is 48000 g, sample SD 2000 g and SE $2000/\sqrt3$ g. The mean test allowance is $9.6\times10^{-10}$ g. This test convention changes neither runtime precision nor statistical interpretation.

For tiny nonzero references use $|\hat y-y|/|y|$. Returning zero for $1.72\times10^{-41}$ gives relative error 1, though an absolute test of $10^{-10}$ would pass. Keep exact checks for discrete invariants, ties, seeded vectors, local references and structural log zeros. Ordinary posterior, tiny worked probability and extreme recovery relative allowances remain $2\times10^{-13},2\times10^{-12},5\times10^{-12}$ respectively. CDF absolute tolerance remains $7.51\times10^{-8}$, weight-sum tolerance $10^{-10}$ and sampling smoke checks use six theoretical SE. No tolerance is applied to override matched regret.

### Planned evaluation diagnostics

Per-block estimation error m_i−θ_i* (signed), abs error; overall RMSE sqrt(sum errors² / block count) with equal block weights, include unobserved blocks. Plot posterior SD sqrt(V) or variance with units; distinguish mixture variance from observation variance. Track allocations, decision order, posterior weights and sampled estimates. Random updates its own Normal belief for diagnostics only. For independent campaign outputs Y_r, report mean, sample SD (R>1), MC SE = SD/√R. Paired algorithm differences use same formula on paired differences. Use empirical quantiles for variability if useful; interval on mean is not interval of individual outcomes. No claims from one lucky run. See PROJECT_SPEC for preregistered prediction and reserved-seed protocol.

### Distributional checks and theoretical tolerances

Peter's fourth-moment reasoning concerns the population used to test a sampler. The fourth derivative of a moment generating function at zero gives the raw $E[X^4]$ where differentiation is justified. Here we need the central $\mu_4=E[(X-m)^4]$. For standard Normal $Z$, symmetry gives $E[Z]=E[Z^3]=0$ and $E[Z^2]=1$. An independent route uses $Y=Z^2$, a chi-square variable with one degree of freedom, equivalently Gamma with shape and rate $1/2$. The Gamma mean and variance are shape/rate and shape/rate squared, hence 1 and 2. Thus $E[Z^4]=E[Y^2]=2+1^2=3$.

Given $H=j$, let $d_j=\mu_j-m$ be fixed. Expanding the fourth power for $X_j=\mu_j+\sqrt{V_j}Z$ gives

$$E[(X_j-m)^4]=d_j^4+4d_j^3\sqrt{V_j}E[Z]+6d_j^2V_jE[Z^2]+4d_jV_j^{3/2}E[Z^3]+V_j^2E[Z^4].$$

The odd terms vanish. Averaging over the random index with total expectation gives

$$\mu_4=\sum_jw_j(d_j^4+6d_j^2V_j+3V_j^2).$$

For iid samples with a finite fourth moment, $n\ge2$ and unbiased $S^2=\sum_i(X_i-\bar X)^2/(n-1)$, the general sample variance formula (Siegrist, see SOURCES.md) gives

$$SE(S^2)=\sqrt{\frac{\mu_4-\frac{n-3}{n-1}V_{\rm mix}^2}{n}}.$$

Use population moments here. For one Normal, $d=0$, $\mu_4=3V^2$ and $[3-(n-3)/(n-1)]/n=2/(n-1)$, giving $V\sqrt{2/(n-1)}$. Rigorous general variance, chi-square, central limit theorem, MGF and calculus proofs remain future study topics.

For the 0.7/0.3 mixture, $m=3.55$, $V_{\rm mix}=0.6295$, $\mu_4=1.61932125$. The fixed development test in posterior.test.ts uses 100,000 simulated draws. Its mean 3.55071818 differs by about 0.00071818, within $6\sqrt{V_{\rm mix}/n}\approx0.015054$. Its variance 0.63168159 differs by 0.00218159, within $6(0.00349723)\approx0.0209834$.

Matching two moments could miss replacement by one Normal. For a third check use $p=P(X<3)=0.7\Phi(-10)+0.3\Phi(0.5/\sqrt{0.5})\approx0.22807498$. Each indicator is Bernoulli, so the empirical proportion is unbiased under the iid model, with $SE=\sqrt{p(1-p)/n}$. The observed 0.22748 differs by 0.00059498, within about 0.00796. The extra standalone check in probability.test.ts uses $N(4,0.25)$ at 4.5, so $p=\Phi(1)\approx0.84134475$. Its observed 0.84399 is within 0.006933. These are simulated regression results using development seed 20261216. One CDF point cannot establish the distribution. Deterministic CDF approximation tests separately allow absolute error $7.51\times10^{-8}$.

For fixed populations, these standard errors shrink approximately as $n^{-1/2}$. Six SE reduces spurious failures relative to two or three at the cost of sensitivity to smaller deviations. This is a regression convention, with no assigned confidence level. Raw vectors, structural IDs, integer capacities and intentional negative infinity comparisons are exact. Ordinary posterior comparisons use relative tolerance $2\times10^{-13}$, the worked tiny posterior $2\times10^{-12}$, and extreme recovery up to $5\times10^{-12}$ to allow accumulated floating-point errors. Zero would pass an absolute tolerance of $10^{-10}$ for $1.72\times10^{-41}$ despite 100% relative error. Near a theoretical zero use a justified absolute or mixed tolerance because relative error at zero is undefined. The separate $10^{-10}$ weight-total tolerance addresses input rounding only.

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

## Numerical Reliability and Failure Diagnostics

These notes connect the interface to the derivations above. All examples below are simulated or hand calculations. None are evaluation findings.

### Comparing reliability models with equal initial moments

For initial centre 4, strong probability 0.9 and weak probability 0.1, the between-component variance at time zero vanishes. The effective variance is $0.9(0.01)+0.1(1)=0.109$. Preserve the specified Normal when toggling the matched baseline. The effective Normal $N(4,0.109)$ applies to Greedy, standard Thompson sampling and Random's diagnostic estimate. It does not change Random's selection probabilities.

With grade $x=2$ and operation-average noise variance 1, the Normal calculation gives

$$m'=4+\frac{0.109}{1.109}(2-4)=3.803426510370,\qquad V'=\frac{0.109}{1.109}=0.098286744815.$$

For the mixture, use old predictive densities $f_1=N(2\mid4,1.01)$ and $f_2=N(2\mid4,2)$. The updated strong weight is $0.9 f_1/(0.9 f_1+0.1 f_2)=0.826155958358$. The weak weight rises to $0.173844041642$. Updated component distributions are $N(402/101,1/101)$ and $N(3,1/2)$. With updated weights $p_j$,

$$\mu'=\sum_j p_jm'_j=3.809796434430,\quad
V'_{\rm mix}=\sum_j p_j V'_j+p_1p_2(m'_1-m'_2)^2=0.233092379040.$$

Each component tightens but the means separate and the weak component gains mass. The mixture's overall uncertainty can rise. Matching two initial moments leaves shape, learning and stream consumption distinct. The Guide and Mathematics sliders call the actual update functions.

### Estimation error and scaling

For all $B$ configured blocks, let $m_i(t)$ denote the current belief mean, including the mixture-weighted mean for hierarchical TS. The evaluation diagnostic uses $e_i=m_i(t)-\theta_i^*$, displays $|e_i|$ and reports

$$\operatorname{RMSE}(t)=\sqrt{\frac1B\sum_{i=1}^B e_i^2}\quad\mathrm{g/t}.$$

Include unvisited, inactive and depleted blocks equally, even at prefix zero. Random's diagnostics use its own updated Normal. Lower values indicate estimates closer to the simulator truths overall. There is no fixed good/bad cutoff or guarantee of monotonic improvement or increased reward. Evaluation never feeds back into strategy inputs.

For truth $(2,5,3)$ and estimates $(3.8,4.5,3.2)$, errors $(1.8,-0.5,0.2)$ give squared sum $3.24+0.25+0.04=3.53$, hence $\sqrt{3.53/3}\approx1.0847$. Estimates $(3.8,5,3)$ give $\sqrt{3.24/3}\approx1.0392$ and $(2.3,4.7,3.2)$ give $\sqrt{0.22/3}\approx0.2708$.

Use $h=2$ only when subtraction would overflow, otherwise $h=1$. Let $d_i=m_i/h-\theta_i^*/h$, $a=\max_i |d_i|$. For identical estimates and truths return zero. Otherwise compute the compensated mean of $(d_i/a)^2$, take the square root and multiply by $a$ then $h$. For one difference of $2\times10^{308}$ among four blocks with three exact matches, the root is representable at $10^{308}$. If a nonzero root underflows or overflows, mark this diagnostic unavailable. No clamping and no deletion of individual outcomes from a statistic. Repeated mode summarizes the final roots using the complete eligible sample. If any root is unavailable, the affected RMSE summary is unavailable. The mean of roots generally differs from the root of pooled squared errors.

### Arithmetic boundaries and diagnosis

- Observation variance describes the grade average for a whole operation. With configured prior and noise variances at least $10^{-12}$, $1/V_n=1/V_0+n/\sigma^2\le(1+n)10^{12}$, giving $V_n\ge10^{-12}/(1+n)$. No posterior floor is imposed. See the configured variance derivation above for the fourth-reciprocal regression and its input rejection.
- Binary64 may lose a small addend, overflow in either sign or underflow towards zero. Compensate signed rewards, match allocation differences, scale spread calculations and weight each pairwise mean difference before squaring. Density curves start with 401 display samples over the union of component mean ± four SD ranges. Single-run playback includes the initial prior and the two displayed beliefs of each inspected block. No future records determine the axes. The common grid may refine to 801 or 1,601 points to keep spacing at most one quarter of the smallest active component SD. Only exact zero weights are omitted when choosing bounds. The vertical ceiling rounds the largest sampled density up to a power of two. These bounds can change with observed evidence. Suppress the curve for unresolved grids or unusable arithmetic. Display samples never enter inference.
- Compute predictive log densities using old component parameters. Subtract the common maximum likelihood on the log scale before adding old log weights, then normalize by log-sum-exp. An intentional log zero is $-\infty$. A finite negative weight such as −999 can exponentiate to zero while remaining usable. A finite mass overflowing to negative infinity during an update must fail explicitly.
- The direct engine regression used one block A, budget 10, reserve 2 t, q = 1 t, true grade $1.5\times10^{154}$, observation variance 1, centre 0, Normal variance 1, weights 0.75/0.25, component variances $10^{-12},10^{12}$ and development seed 20261216. The second hierarchical update failed when the narrow component's finite old log weight plus the centered evidence exceeded negative binary64 range. Seven operations were valid across the four campaigns. A separate browser reproduction used the edited survey preset and is identified in the audit. Neither is a field measurement.
- Precision, draw, reward or evidence failures stop the affected simulation. A step publishes its state, compensation and aligned records together. Never retry on advanced randomness. On single failure preserve committed prefixes separately and never construct missing campaigns. The common cursor ends at the minimum valid length including zero for an unstarted campaign. Repeated failures retain diagnostics only. Fatal faults or final statistical failure stop execution. Only fully successful paired simulations contribute to summaries. The selection-bias discussion above applies even for few failures.
- Exact discrete, local identity, seeded-vector and structural-zero checks complement absolute CDF, relative posterior and combined ordinary summary test tolerances. A computed zero versus $1.72\times10^{-41}$ passes absolute $10^{-10}$ but has relative error 1. Six theoretical SE checks monitor simulated sampling. These conventions affect tests only. The numerical examples above specify the separate tolerances and distinguish estimated experimental SE.

## Reading the revised laboratory

At displayed time u, the indicator shows the fraction u/T of a T-operation campaign. Scientific values are taken from the committed history at floor(u), capped at T. Only the indicator has a fractional position. Each elapsed-time segment starts at the last exact presentation position. Pausing, resuming or changing speed does not resample or interpolate a measurement. The initial screen uses the same Normal and mixture constructors as the campaigns, before any observation exists.

In a successful pair, subtract the reference reward from the candidate reward and reverse the order for regret. The average of these differences equals the difference of the two averages in exact arithmetic because both summaries use identical completed rows. The reported uncertainty uses the sample SD of the paired differences divided by the square root of their count. With one success it is unavailable. The paired SE describes sampling uncertainty in the mean difference. It can be unstable with few successful pairs, and it does not account for possible bias from excluded simulations. No between-run statistic is displayed for a single simulation.

Allocation differences describe choices. Each strategy takes T = min(budget, total available full loads) on a completed run. A block’s mean share is 100 times its mean extraction count divided by T. A change from 20% to 25% is +5 percentage points. Tonnage is count times the configured load. For RMSE, a lower mean error is favourable, so improvement is reference minus candidate. Display rounding never determines ties or the sign of the paired calculation.
