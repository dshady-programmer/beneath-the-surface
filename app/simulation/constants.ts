/** Provisional workload limits. Benchmark before revising with Peter. */
export const LIMITS = {
  blocks: 20,
  hypothesesPerBlock: 10,
  reserveTonnes: 1_000_000,
  tonnesPerOperation: 100_000,
  operationBudget: 1_000,
  replications: 1_000,
  observationsPerSimulation: 100_000,
  operationsPerExperiment: 2_000_000,
  // Proposed separately because even a one-operation budget generates full streams.
  observationsPerExperiment: 10_000_000,
} as const

export const STRATEGY_COUNT = 4
export const WEIGHT_SUM_TOLERANCE = 1e-10
/** For the informational Gaussian tail warning once probability utilities exist. */
export const NEGATIVE_GRADE_WARNING_PROBABILITY = 0.01
