# Beneath the Surface — design brief

Approved design goal — an interactive scientific laboratory where learners can investigate geological uncertainty and Bayesian decisions through clear, purposeful visualizations and guided experiments.

## Identity and collaboration
Use scientific publications, geological cross-sections, engineering simulation tools and interactive mathematical textbooks as inspiration, not a generic dashboard. Peter approved the warm geological editorial direction in MILESTONE_6_INTERFACE_REVIEW.md. Peter owns the final palette, typography, layout, interaction design and copy. Before building each major screen, present its purpose, content hierarchy, layout and interaction proposal, with a small number of meaningful alternatives. Wait for his review. Follow UNVIBE.md; no external fonts or assets. Use system stacks, ordinary CSS tokens and permitted chart libraries. Do not add packages. Prefer clear chart labels, units, direct annotations and a consistent visual language for blocks and algorithms; colour is not the only encoding.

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
Approve visual direction before styling; approve configuration and prediction flow before dashboard; approve single-campaign interaction before multi-campaign view; audit responsive layout, keyboard controls, contrast and chart alternatives; preview in course submission environment. Use at least 16px readable text, 44px tap targets, visible focus, reduced motion, and no unnecessary animation. Prefer inline SVG only where it conveys actual geological or mathematical meaning. The owner approved the major screen architecture, interaction choices and implementation sequence. The completed interface remains subject to review.

## Approved interface decisions

Use warm mineral paper, charcoal text, terracotta actions, forest selection, sandstone and muted mineral blue. Georgia/Cambria headings sit above system sans-serif text with tabular numerals and monospaced technical references. The original illustrated cutaway is conceptual. Reserve tracks represent quantities rather than geographic position. Keep charts separate by question and provide local scrolling numerical tables.

Primary navigation is Introduction, Experiment, Mathematics, Guide and About. Experiment stages are Configure, Predict, Execute and Interpret. Open a briefing before running the misleading simulated survey or edit a preset using the block inspector and comparison table. Truth is visible for teaching and unavailable to selection. Predictions are optional. Single simulations use synchronized recorded playback. Repeated runs use eligible paired summaries. Show failures and incomplete histories explicitly.

Preserve labelled line and marker encodings across comparisons. Random uses dots and circles, Greedy long dashes and squares, Standard TS short dashes and triangles, Hierarchical TS a solid line and diamonds, and the oracle a thin dash-dot with its own label. No ornamental transitions. User-controlled playback is the only animated sequence.

## Introduction and playback review · 19 December

The preview uses a lightly textured paper ground, Georgia headings, system text, a terracotta action and warm selected controls. Green denotes available ore. Blue dashes and a solid terracotta line compare beliefs on common axes. Show the decision beside the evidence on desktop and immediately before it on mobile. Peter approved the overall direction. The shared header and mineral palette now extend across the laboratory.

## Final Milestone 6 review · 20 December 2026

Keep one header across pages. At narrow widths the brand and menu control stay on one line. Predict, Configure and Interpret share a left edge. Preserve 44 px targets, a soft one-pixel field outline and keyboard focus on unframed controls. Use the same scrollbar colours in document and nested regions, respecting platform settings. A fixed-width operation field prevents playback controls changing position.

Present the decision before terminology. Briefings use active reserves, estimates and budget. Edited assumptions switch to a neutral prompt with the original story available separately. Hidden means are accessible by deliberate inspection. Distinguish the chosen block from the one being inspected. Repeated comparisons show strategy means first, then paired differences and their uncertainties. Reflection is a prompt only.

### Supplementary explanations

Keep decision controls, units, validation errors, warnings and capacity visible. Group technical explanations by the decision they support. Native details and summary elements provide keyboard operation and expanded state. A shared inset under the heading uses a light warm wash, reduced padding on phones and a chevron that follows the open state. Keep disclosures independent and closed initially. If the belief plot cannot be resolved, surface the numerical fallback immediately. Use body type for the scenario question in Explore further.

Reserve displays distinguish operations from tonnes. Use the shared padded summary with 4 px corners and a 6 px gap before the lighter inset. Keep the chevron aligned in both states.
