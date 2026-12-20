import test from "node:test"
import assert from "node:assert/strict"
import { densityGrid } from "../app/densityGrid.ts"
import type { Belief } from "../app/simulation/types.ts"

const normal=(mean:number,variance=1):Belief=>({kind:"normal",distribution:{mean,variance}})
const fixed=(prior:Belief)=>({prior,from:prior,to:prior})

test("a coincident initial pair samples the Normal peak and identical tails on one scale",()=>{
  const grid=densityGrid([fixed(normal(4))])!
  assert.equal(grid.xs.length,401)
  assert.deepEqual([grid.xs[0],grid.xs[200],grid.xs[400]],[0,4,8])
  assert.deepEqual(grid.curves[0][0],grid.curves[0][1])
  assert.ok(Math.abs(grid.curves[0][0][200]-1/Math.sqrt(2*Math.PI))<1e-15)
})

test("prior anchors a narrower step and both block orders produce identical axes",()=>{
  const block={prior:normal(4),from:normal(4,.25),to:normal(4,.0625)}
  const other=fixed(normal(2))
  assert.deepEqual(densityGrid([block])!.xs,densityGrid([fixed(block.prior)])!.xs)
  const forward=densityGrid([block,other])!
  const reverse=densityGrid([other,block])!
  assert.deepEqual(forward.xs,reverse.xs)
  assert.equal(forward.ceiling,reverse.ceiling)
  assert.deepEqual(forward.curves[0],reverse.curves[1])
  assert.ok(forward.curves.flat(2).every(y=>y<=forward.ceiling && y>=0))
})

test("adaptive resolution retains narrow peaks and rejects collapsed floating point grids",()=>{
  const pair={prior:normal(0),from:normal(0),to:normal(0,.0025)}
  assert.equal(densityGrid([pair])!.xs.length,801)
  assert.equal(densityGrid([{...pair,to:normal(0,1e-12)}]),null)
  assert.equal(densityGrid([fixed(normal(1e150))]),null)
})

test("finite tiny component weights participate in range checks even when exp underflows",()=>{
  const pair=(logWeight:number)=>fixed({kind:"mixture",components:[
    {hypothesisId:"wide",logWeight:0,distribution:{mean:4,variance:1}},
    {hypothesisId:"tiny",logWeight,distribution:{mean:4,variance:1e-12}}
  ]})
  assert.equal(densityGrid([pair(-1000)]),null)
  assert.deepEqual(densityGrid([pair(-Infinity)]),densityGrid([fixed(normal(4))]))
})
