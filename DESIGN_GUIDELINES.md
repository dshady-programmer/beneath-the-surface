# Beneath the Surface — design brief

Proposed quality definition for owner review: an interactive scientific laboratory where learners can investigate geological uncertainty and Bayesian decisions through clear, purposeful visualizations and guided experiments.

## Identity and collaboration
Use scientific publications, geological cross-sections, engineering simulation tools and interactive mathematical textbooks as inspiration, not a generic dashboard. These are directions, not approved visual choices. Peter owns the final palette, typography, layout, interaction design and copy. Before building each major screen, present its purpose, content hierarchy, layout and interaction proposal, with a small number of meaningful alternatives. Wait for his review. Follow UNVIBE.md; no external fonts or assets. Use system stacks, ordinary CSS tokens and permitted chart libraries. Do not add packages. Prefer clear chart labels, units, direct annotations and a consistent visual language for blocks and algorithms; colour is not the only encoding.

## Experience
- Introduction: explain the extraction decision and why uncertainty matters, not marketing hype.
- Configuration: sensible presets and editable constraints, block properties, shared prior centre and hypothesis weights/variances. Distinguish hidden simulator truth from information given to strategies. Show parameter validation and mixture preview; advanced controls progressively disclosed.
- Prediction: choose expected best strategy, confidence and rationale before running; retain the recorded prediction alongside the results. Do not reveal a preset winner.
- Single campaign: step or play/pause; inspect decision, sampled mean, observed grade, remaining capacity, normal/mixture density, hypothesis probabilities, rewards and regret. Explain why a strategy selected a block without pretending to know an intention it did not compute.
- Multiple campaigns: compare distributions/averages of realised reward, pseudo-regret, allocations and estimation error, uncertainty and replicate count. Distinguish oracle expected benchmark from noisy realised reward.
- Interpretation: revisit prediction, communicate limitations and sources, expose optional mathematical explanations in context. Include useful empty and error states.

## Learning content
Use expandable question-led notes with plain intuition first and optional equations/derivations. Examples: why distinguish grade variability from prior uncertainty? why model prior reliability? why use old posterior parameters for predictive likelihood? why categorical-then-normal sampling rather than weighted draws? why might a broader normal prior perform similarly? why does the oracle respect capacity? how does simulation variability differ from uncertainty in the mean? Refer to MATHEMATICS.md for exact definitions. Avoid prewritten conclusions.

## Review gates
Approve visual direction before styling; approve configuration and prediction flow before dashboard; approve single-campaign interaction before multi-campaign view; audit responsive layout, keyboard controls, contrast and chart alternatives; preview in course submission environment. Use at least 16px readable text, 44px tap targets, visible focus, reduced motion, and no unnecessary animation. Prefer inline SVG only where it conveys actual geological or mathematical meaning. No final UI design is supplied yet.
