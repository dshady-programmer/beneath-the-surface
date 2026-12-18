/** Stable identities are assigned once, independently of simulation randomness. */
export type BlockId = string
export type HypothesisId = string
export type ExperimentId = string
export type SimulationId = string
export type CampaignId = string
export type OperationId = string
/** Independent uniform draws in [0, 1). */
export type RandomSource = () => number

/** Belief about the underlying mean grade (g/t). All variances use (g/t)^2. */
export interface NormalBelief {
  readonly mean: number
  readonly variance: number
}

/** Initial dimensionless probability and variance at the shared geological centre. */
export interface HypothesisConfig {
  readonly id: HypothesisId
  readonly name: string
  readonly weight: number
  readonly variance: number
}

export interface BlockConfig {
  readonly id: BlockId
  /** Editable display label. Stable IDs alone identify blocks in streams and state. */
  readonly name: string
  readonly reserveTonnes: number
  /** Conditional variance of one operation's aggregate mean grade, in (g/t)^2. */
  readonly observationVariance: number
  readonly priorMeanGradeBelief: NormalBelief
  readonly hypotheses: readonly HypothesisConfig[]
}

export interface ScenarioConfig {
  readonly operationBudget: number
  readonly tonnesPerOperation: number
  readonly blocks: readonly BlockConfig[]
}

/** Hidden fixed grades (g/t) for the simulated environment and evaluation. */
export interface EnvironmentTruth {
  readonly trueMeanByBlock: Readonly<Record<BlockId, number>>
}

export interface Scenario {
  readonly config: ScenarioConfig
  readonly truth: EnvironmentTruth
}

export interface ExperimentSettings {
  readonly replications: number
  readonly seed: number
}

export interface PreparedBlock extends BlockConfig {
  /** Full operations possible with the original reserve, independent of budget. */
  readonly extractionCapacity: number
}

export interface PreparedConfig extends ScenarioConfig {
  readonly blocks: readonly PreparedBlock[]
  readonly totalExtractionCapacity: number
}

export interface StandardBelief {
  readonly kind: "normal"
  readonly distribution: NormalBelief
}

export interface MixtureComponent {
  readonly hypothesisId: HypothesisId
  /** Normalized natural log of probability. Exact zero maps to -Infinity. */
  readonly logWeight: number
  readonly distribution: NormalBelief
}

export interface MixtureBelief {
  readonly kind: "mixture"
  readonly components: readonly MixtureComponent[]
}

export type Belief = StandardBelief | MixtureBelief

export interface BlockState<B extends Belief = Belief> {
  readonly id: BlockId
  readonly extractionCount: number
  /** Prior at count zero, then posterior, retained even after depletion. */
  readonly currentMeanGradeBelief: B
}

export type StrategyId = "random" | "greedy" | "standardTS" | "hierarchicalTS"
export type DecisionBlock<B extends Belief> =
  Pick<BlockState<B>, "id" | "currentMeanGradeBelief">

/** Decisions require fresh nested projections of feasible blocks only. */
export type StrategyInput =
  | { readonly strategyId: "random"; readonly feasibleBlockIds: readonly BlockId[] }
  | { readonly strategyId: "greedy" | "standardTS"
      readonly feasibleBlocks: readonly DecisionBlock<StandardBelief>[] }
  | { readonly strategyId: "hierarchicalTS"
      readonly feasibleBlocks: readonly DecisionBlock<MixtureBelief>[] }

export type StrategyDecision = { readonly chosenBlockId: BlockId } & (
  | { readonly strategyId: "random" | "greedy"; readonly sampledMeans?: never }
  | { readonly strategyId: "standardTS" | "hierarchicalTS"
      readonly sampledMeans: Readonly<Record<BlockId, number>> }
)

/** One replication shares simulated observations across four independent campaigns. */
export interface SimulationEnvironment {
  readonly experimentId: ExperimentId
  readonly simulationId: SimulationId
  readonly truth: EnvironmentTruth
  readonly observationsByBlock: Readonly<Record<BlockId, readonly number[]>>
}

export interface CampaignState {
  readonly campaignId: CampaignId
  readonly simulationId: SimulationId
  readonly strategyId: StrategyId
  readonly completedOperations: number
  readonly blocks: readonly BlockState[]
  /** Signed sum of grade times tonnes (grams for physical grades). */
  readonly cumulativeReward: number
}

/** One-based number computed once from the previous completed operation count. */
export interface OperationReference {
  readonly operationId: OperationId
  readonly campaignId: CampaignId
  readonly operationNumber: number
}

export interface OperationRecord extends OperationReference {
  readonly decision: StrategyDecision
  /** Simulated average grade of this extraction alone (g/t). */
  readonly observedMeanGrade: number
  readonly reward: number
  readonly beliefBefore: Belief
  readonly beliefAfter: Belief
}

/** Cumulative expected quantities at the same prefix, hidden from decisions. */
export interface EvaluationRecord extends OperationReference {
  readonly expectedAllocationReward: number
  readonly oracleExpectedReward: number
  readonly pseudoRegret: number
}

/** Campaign execution returns these together to keep both histories aligned. */
export interface OperationTransition {
  readonly state: CampaignState
  readonly operation: OperationRecord
  readonly evaluation: EvaluationRecord
}
