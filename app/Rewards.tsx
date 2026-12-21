import type { ReactNode } from "react"

export const rewards = {
  realizedReward: "Realized reward (R)",
  expectedAllocationReward: "Expected reward (M)",
  oracle: "Oracle reward (O)",
}

export function RewardExplanation({children}:{children?:ReactNode}) {
  return <details><summary>How are these rewards calculated?</summary>
    <div className="annotation">
      <p><strong>What the strategy knows.</strong> It chooses a block using its decision rule and the information available before extraction. Only then does it observe the grade. That measurement determines the mineral content recorded for this operation and provides evidence to update the block’s estimated grade.</p>
      <p><strong>What the evaluator knows.</strong> The simulation keeps each block’s true mean grade hidden from the strategies. The evaluator uses those means to judge the choices without giving extra credit for a lucky measurement or penalizing an unlucky one. Earlier measurements can still influence later choices.</p>
      <ul>
        <li><strong>{rewards.realizedReward}</strong> adds up tonnes extracted × observed grade for each operation. It measures mineral contained in the rock before processing.</li>
        <li><strong>{rewards.expectedAllocationReward}</strong> uses the same operations, multiplying tonnes by the chosen block’s true mean grade. The strategy’s current estimate (posterior mean) plays no part in this calculation.</li>
        <li><strong>{rewards.oracle}</strong> is the greatest expected total possible with the true means known, the same number of operations, the same tonnes per operation and the same starting reserves.</li>
      </ul>
      <p><strong>Pseudo-regret = O − M.</strong> This gap compares two expected totals. An unusually high observed grade can put R above O.</p>
      <p><strong>Example for one operation.</strong> Suppose the estimated grade is 4 g/t. For 100 tonnes, that belief suggests 400 g. If the block’s true mean is 3 g/t, the evaluator credits M with 300 g. An observation of 3.5 g/t gives R of 350 g. If the best available block averages 5 g/t, O is 500 g and pseudo-regret is 500 − 300 = 200 g.</p>
      {children}
    </div>
  </details>
}
