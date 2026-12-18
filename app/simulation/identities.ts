import type { ExperimentId, StrategyId } from "./types.ts"

/** Web Crypto is independent of every seeded simulation stream. Where secure
 * UUIDs are unavailable use 128 random bits, never a seed or clock fallback.
 */
export function newExperimentId(): ExperimentId {
  const provider = globalThis.crypto
  if (provider?.randomUUID) return provider.randomUUID()
  if (!provider?.getRandomValues) throw new Error("Web Crypto is required to identify this execution.")
  const bytes = provider.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}

export function simulationIdFor(experimentId: ExperimentId, index: number) {
  return JSON.stringify(["simulation", experimentId, index])
}

export function campaignIdFor(simulationId: string, strategy: StrategyId) {
  return JSON.stringify(["campaign", simulationId, strategy])
}

export function operationIdFor(campaignId: string, number: number) {
  return JSON.stringify(["operation", campaignId, number])
}
