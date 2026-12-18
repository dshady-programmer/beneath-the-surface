import { DEFAULT_MASTER_SEED, MAX_MASTER_SEED, MIN_MASTER_SEED } from "./constants.ts"
import type { BlockId, RandomSource, StrategyId } from "./types.ts"

export const STREAM_KEY_VERSION = 1
export type RandomState = readonly [number, number, number, number]
export type StreamKey = { readonly replicationIndex: number } & (
  | { readonly purpose: "observation"; readonly id: BlockId }
  | { readonly purpose: "strategy"; readonly id: StrategyId }
)

function rotateLeft(word: number, count: number): number {
  return (word << count) | (word >>> (32 - count))
}

function avalanche(word: number): number {
  word = Math.imul(word ^ (word >>> 16), 0x85ebca6b)
  word = Math.imul(word ^ (word >>> 13), 0xc2b2ae35)
  return word ^ (word >>> 16)
}

function isUint32(word: number): boolean {
  return Number.isInteger(word) && word >= 0 && word <= 0xffff_ffff
}

/** Austin Appleby's public-domain MurmurHash3_x86_128. See SOURCES.md.
 * Read 16-byte blocks in little-endian order, independent of host architecture.
 * Math.imul and bitwise operations retain the low 32 bits at each mixing step.
 */
export function murmurHash3x86_128(bytes: Uint8Array, seed = 0): RandomState {
  if (!isUint32(seed)) throw new RangeError("Hash seed must be a uint32.")
  const multipliers = [0x239b961b, 0xab0e9789, 0x38b34ae5, 0xa1e38b93]
  const offsets = [0x561ccd1b, 0x0bcaa747, 0x96cd1c35, 0x32ac3b17]
  const words = [seed, seed, seed, seed]
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  function mix(input: number, lane: number) {
    const rotated = rotateLeft(Math.imul(input, multipliers[lane]), 15 + lane)
    words[lane] ^= Math.imul(rotated, multipliers[(lane + 1) % 4])
  }

  let offset = 0
  for (; offset + 16 <= bytes.length; offset += 16) {
    for (let lane = 0; lane < 4; lane++) {
      mix(view.getUint32(offset + lane * 4, true), lane)
      // The final lane uses the first lane already updated in this block.
      const sum = rotateLeft(words[lane], 19 - 2 * lane) + words[(lane + 1) % 4]
      words[lane] = (Math.imul(sum, 5) + offsets[lane]) | 0
    }
  }
  // The reference tail mixes partial lanes without the full-block rotations.
  for (let lane = 0; offset < bytes.length; lane++, offset += 4) {
    let input = 0
    for (let i = 0; i < 4 && offset + i < bytes.length; i++) {
      input |= bytes[offset + i] << (8 * i)
    }
    mix(input, lane)
  }
  function combine() {
    words[0] = (words[0] + words[1] + words[2] + words[3]) | 0
    for (let i = 1; i < 4; i++) words[i] = (words[i] + words[0]) | 0
  }
  for (let i = 0; i < 4; i++) words[i] ^= bytes.length
  combine()
  for (let i = 0; i < 4; i++) words[i] = avalanche(words[i])
  combine()
  return [words[0] >>> 0, words[1] >>> 0, words[2] >>> 0, words[3] >>> 0]
}

/** The all-zero generator state is absorbing. Reserve [1,0,0,0] as fallback. */
function nonzeroState(state: RandomState): RandomState {
  return state.every(word => word === 0) ? [1, 0, 0, 0] : state
}

/** Version 1 keys use exact ID strings, UTF-8 JSON and internal hash seed zero.
 * Stable keys make derivation independent of draw order. Collisions remain possible.
 */
export function deriveRandomState(key: StreamKey, masterSeed = DEFAULT_MASTER_SEED): RandomState {
  if (!Number.isInteger(masterSeed) || masterSeed < MIN_MASTER_SEED || masterSeed > MAX_MASTER_SEED) {
    throw new RangeError("Master seed must be a uint32.")
  }
  const { replicationIndex, purpose, id } = key
  if (!Number.isSafeInteger(replicationIndex) || replicationIndex < 0) {
    throw new RangeError("Replication index must be a nonnegative safe integer.")
  }
  if ((purpose !== "strategy" && purpose !== "observation") || typeof id !== "string" || !id.trim()) {
    throw new RangeError("A stream needs a known purpose and nonempty ID.")
  }
  const tuple = JSON.stringify([STREAM_KEY_VERSION, masterSeed, replicationIndex, purpose, id])
  return nonzeroState(murmurHash3x86_128(new TextEncoder().encode(tuple)))
}

/** Blackman and Vigna's xoshiro128** 1.1. Each closure owns a private copy.
 * Expose raw words separately so the reference sequence can be tested directly.
 * For reproducible simulation only. See SOURCES.md for attribution.
 */
export function createUint32Source(initial: RandomState): () => number {
  if (initial.length !== 4 || !Array.from(initial).every(isUint32)) {
    throw new RangeError("Random state requires four uint32 words.")
  }
  let [a, b, c, d] = nonzeroState(initial)
  return () => {
    const output = Math.imul(rotateLeft(Math.imul(b, 5), 7), 9) >>> 0
    const shifted = b << 9
    c ^= a
    d ^= b
    b ^= c
    a ^= d
    c ^= shifted
    d = rotateLeft(d, 11)
    return output
  }
}

/** Record separately from the stream key version. Version 1 used one word. */
export const UNIFORM_VERSION = 2

/** Combine 27 and 26 high bits. The numerator is an exactly representable
 * integer from 0 to 2^53 - 1. Each call consumes exactly two raw words.
 */
export function uniform53(nextUint32: () => number): number {
  const high = nextUint32()
  const low = nextUint32()
  if (!isUint32(high) || !isUint32(low)) throw new RangeError("Expected two uint32 words.")
  return ((high >>> 5) * 2 ** 26 + (low >>> 6)) / 2 ** 53
}

export function createRandomSource(initial: RandomState): RandomSource {
  const nextUint32 = createUint32Source(initial)
  return () => uniform53(nextUint32)
}
