import test from "node:test"
import assert from "node:assert/strict"
import { playback } from "../app/timing.ts"
import { inspectedBlocks } from "../app/inspection.ts"
import { grams } from "../app/labels.ts"
import { compareStrategies } from "../app/simulation/experiments.ts"
import { defaults,launch } from "../app/scenarios.ts"

// A controlled clock separates browser frame rate from scientific time.
test("substeps repaint without publishing an operation and pause holds the fraction",()=>{
  let now=100,position=0
  const frames:((time?:number)=>void)[]=[]
  const updates:[number,boolean][]=[]
  const timer=playback((n,p)=>updates.push([n,p]),fn=>frames.push(fn),()=>{},p=>position=p,()=>now)
  timer.play(0,6,1)
  for(const t of [200,350,600]) frames.shift()!(now=t)
  assert.equal(position,.5)
  assert.deepEqual(updates,[[0,true]])
  now=750
  timer.pause()
  assert.equal(position,.65)
  const stale=frames.shift()!
  now=3000
  timer.play(0,6,2)
  stale(now)
  assert.equal(position,.65)
  frames.shift()!(now=3250)
  assert.equal(position,1.15)
  assert.deepEqual(updates.at(-1),[1,true])
  timer.play(1,6,4)
  frames.shift()!(now=3400)
  assert.equal(position,1.15)
  frames.shift()!(now=3500)
  assert.equal(position,2.15)
  frames.shift()!(now=5500)
  assert.equal(position,6)
  assert.deepEqual(updates.at(-1),[6,false])
  assert.equal(frames.length,0)
})

test("seeks, pausing near the end and disposal revoke every queued frame",()=>{
  let now=0,position=0
  const queue:((time?:number)=>void)[]=[]
  const timer=playback(()=>{},fn=>queue.push(fn),()=>{},p=>position=p,()=>now)
  timer.play(0,5,1)
  timer.seek(3.8,5)
  queue.shift()!(now=1000)
  assert.equal(position,3)
  timer.play(3,5,4)
  now+=510
  timer.pause()
  assert.equal(position,5)
  timer.seek(0,5)
  timer.play(0,5,2)
  timer.stop()
  for(const fn of queue)fn(4500)
  assert.equal(position,0)
})

test("manual inspection is independent of the strategy, chosen block and comparison",()=>{
  const ids=["A","B","C"]
  for(const chosen of ["A","C","A","B",undefined]){
    assert.deepEqual(inspectedBlocks(ids,chosen,"B",""),["B"])
    assert.deepEqual(inspectedBlocks(ids,chosen,"B","C"),["B","C"])
    const both=inspectedBlocks(ids,chosen,null,"C")
    assert.equal(both[0],chosen??"A")
    assert.notEqual(both[0],both[1])
  }
  assert.deepEqual(inspectedBlocks(["only"],undefined,null,""),["only"])
})

test("swapping the paired comparison reverses direction but preserves sample spread and SE",()=>{
  const d=defaults()
  d.replications="7"
  const result=launch(d).runner.run()
  const forward=compareStrategies(result,"standardTS","hierarchicalTS")
  const reverse=compareStrategies(result,"hierarchicalTS","standardTS")
  for(const metric of ["realizedRewardDifference","expectedRewardDifference","regretReduction"] as const){
    const a=forward[metric],b=reverse[metric]
    assert.equal(a.count,result.replications.length)
    assert.equal(a.mean+b.mean,0)
    assert.equal(a.sampleSD,b.sampleSD)
    assert.equal(a.estimatedSE,b.estimatedSE)
  }
})

test("two-place gram labels are display-only even for negative grades",()=>{
  assert.equal(grams(1),"1.00")
  assert.equal(grams(-23.456),"-23.46")
  assert.equal(grams(0),"0.00")
  assert.equal(grams(null),"Unavailable")
})
