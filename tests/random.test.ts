import test from "node:test"
import assert from "node:assert/strict"
import { createUint32Source, uniform53, UNIFORM_VERSION, createRandomSource, deriveRandomState, murmurHash3x86_128 } from "../app/simulation/random.ts"
import type { RandomState, StreamKey } from "../app/simulation/random.ts"

const key = { purpose: "observation", replicationIndex: 0, id: "greedy" } as const
const encode = (text: string) => new TextEncoder().encode(text)
const draws = (state: RandomState) => Array.from({ length: 10 }, createRandomSource(state))

test("x86_128 matches mmh3 x64arch=False reference bytes, read as little-endian words", () => {
  // Published vectors and licensing details in SOURCES.md. Offset input catches
  // implementations that accidentally hash the entire backing buffer.
  assert.deepEqual(murmurHash3x86_128(encode(""), 123),
    [0xfedc5245, 0x26f3e799, 0x26f3e799, 0x26f3e799])
  assert.deepEqual(murmurHash3x86_128(encode("!Hello, world!").subarray(1), 123),
    [0x61c9129e, 0x5a1aacd7, 0xa4162162, 0x9e37c886])
})

test("independent BigInt reference covers full blocks, Unicode tuple and partial tail", () => {
  assert.deepEqual(murmurHash3x86_128(encode("0123456789abcdef0123456789abcdef")),
    [0x1f5c0a64, 0x53f841bc, 0xe8a669fa, 0xa3e7b577])
  // UTF-8 bytes of [1,42,0,"observation","\u77ff\u26cf\ufe0f"] with literal Unicode.
  assert.deepEqual(deriveRandomState({ ...key, id: "\u77ff\u26cf\ufe0f" }),
    [0x852668e2, 0x1b58a87d, 0x46238fe8, 0x2039487c])
})

test("xoshiro128** matches ten reference outputs published by rand_xoshiro", () => {
  assert.deepEqual(Array.from({ length: 10 }, createUint32Source([1, 2, 3, 4])),
    [11520, 0, 5927040, 70819200, 2031721883, 1637235492, 1287239034,
      3734860849, 3729100597, 4258142804])
})

test("generator copies state, remaps all-zero and stays on the 53-bit grid", () => {
  const state: [number, number, number, number] = [1, 2, 3, 4]
  const random = createRandomSource(state)
  state[1] = 0
  assert.equal(random(), (11520 >>> 5) / 2 ** 27)
  assert.deepEqual(draws([0, 0, 0, 0]), draws([1, 0, 0, 0]))
  for (let i = 0; i < 10000; i++) {
    const u = random()
    assert.ok(u >= 0 && u < 1 && Number.isInteger(u * 2 ** 53))
  }
})

test("stream keys distinguish these domains, replications, seeds and IDs", () => {
  const keys: StreamKey[] = [key, { ...key, purpose: "strategy" },
    { ...key, replicationIndex: 1 }, { ...key, id: "greedy,1" }]
  const states = keys.map(k => deriveRandomState(k))
  assert.deepEqual(states[0], deriveRandomState(key, 42))
  for (const other of [...states.slice(1), deriveRandomState(key, 0), deriveRandomState(key, 0xffffffff)]) {
    assert.notDeepEqual(other, states[0])
    assert.ok(other.some(word => word !== 0))
  }
  for (const k of [...keys].reverse()) {
    assert.deepEqual(deriveRandomState(k), states[keys.indexOf(k)])
  }
})

test("interleaving other streams leaves a replay unchanged", () => {
  const state = deriveRandomState(key)
  const source = createRandomSource(state)
  const unrelated = createRandomSource(deriveRandomState({ ...key, id: "other" }))
  const replay = createRandomSource(state)
  for (let i = 0; i < 100; i++) {
    unrelated()
    unrelated()
    assert.equal(source(), replay())
  }
  assert.deepEqual(state, deriveRandomState(key))
})

test("invalid seed, state words and stream identities fail before coercion", () => {
  for (const bad of [-1, 0.5, 2 ** 32, Infinity, NaN]) {
    assert.throws(() => deriveRandomState(key, bad), /seed/)
    assert.throws(() => createRandomSource([0, 0, bad, 1]), /uint32/)
    assert.throws(() => murmurHash3x86_128(encode(""), bad), /uint32/)
  }
  for (const replicationIndex of [-1, 0.5, 2 ** 53]) {
    assert.throws(() => deriveRandomState({ ...key, replicationIndex }), /index/)
  }
  assert.throws(() => deriveRandomState({ ...key, id: " " }), /ID/)
})

test("simulated uniforms have the expected mean and unbiased variance", t => {
  // For ideal U(0,1), variance = 1/12 and fourth central moment = 1/80.
  // The finite grid's mean offset 2^-54 is negligible at this sample size.
  const count = 100_000
  const random = createRandomSource(deriveRandomState({ ...key, id: "test-uniform" }, 20261216))
  let sum = 0
  let squares = 0
  for (let i = 0; i < count; i++) {
    const centered = random() - 0.5
    sum += centered
    squares += centered ** 2
  }
  const target = 1 / 12
  const variance = (squares - sum ** 2 / count) / (count - 1)
  const varianceSE = Math.sqrt((1 / 80 - (count - 3) / (count - 1) * target ** 2) / count)
  t.diagnostic(JSON.stringify({ uniformMean: 0.5 + sum / count, uniformVariance: variance }))
  assert.ok(Math.abs(sum / count) <= 6 * Math.sqrt(target / count))
  assert.ok(Math.abs(variance - target) <= 6 * varianceSE)
})

test("uniform v2 consumes two words and retains exactly their high 27 and 26 bits", () => {
  assert.equal(UNIFORM_VERSION, 2)
  const words = [31, 63, 32, 64, 0xffffffff, 0xffffffff]
  const next = () => words.shift()!
  assert.equal(uniform53(next), 0)
  assert.equal(words.length, 4)
  assert.equal(uniform53(next), (2 ** 26 + 1) / 2 ** 53)
  assert.equal(uniform53(next), 1 - 2 ** -53)
  assert.equal(words.length, 0)
  assert.throws(() => uniform53(() => -1), /uint32/)
  const source = createRandomSource([1, 2, 3, 4])
  source()
  // Use raw reference words three and four, with integer division instead of shifts.
  assert.equal(source(), (Math.floor(5927040 / 32) * 2 ** 26 + Math.floor(70819200 / 64)) / 2 ** 53)
})
