import assert from "node:assert/strict"
import type { Detail } from "../app/simulation/experiments.ts"
import test from "node:test"
import { defaults, changes, presets, launch, inspect, numeric } from "../app/scenarios.ts"
import { computeSlice, historyLimits, playback } from "../app/timing.ts"
import { weight, fmt } from "../app/labels.ts"
import { STRATEGIES } from "../app/simulation/campaign.ts"
import { estimationError, rootMeanSquareError } from "../app/simulation/estimation.ts"
import { createExperiment, summarize } from "../app/simulation/experiments.ts"
import { initializeMixtureBelief, beliefMean, beliefVariance, updateNormal, updateMixture } from "../app/simulation/posterior.ts"
import { NumericalFailure } from "../app/simulation/diagnostics.ts"
import { fixture } from "./operationFixtures.ts"

test("all six simulated presets run independently with fixed IDs, default settings and budgets",()=>{
  const ids=new Set<string>()
  assert.equal(presets.length,6)
  for(let i=0;i<6;i++){
    const d=defaults(i)
    assert.equal(d.seed,"42")
    assert.equal(d.replications,"1")
    assert.equal(d.matched,false)
    assert.deepEqual(changes(d),[])
    const run=launch(d)
    assert.equal(run.prediction,undefined)
    const result=run.runner.run()
    assert.ok(result.details)
    for(const id of STRATEGIES) assert.equal(result.details[id].transitions.length,i===3?10:100)
    for(const b of d.blocks){
      assert.ok(!ids.has(b.id))
      ids.add(b.id)
    }
    if(i===5) assert.equal(result.details.greedy.transitions.at(-1)!.evaluation.oracleExpectedReward,48000)
    d.blocks[0].mean="57"
    assert.ok(changes(d).length)
    assert.notEqual(defaults(i).blocks[0].mean,"57")
    assert.notEqual(run.draft.blocks[0].mean,"57")
    assert.ok(Object.isFrozen(run.draft.blocks[0]))
  }
})

test("draft blanks, underflow and invalid unopened hypotheses cannot silently become zeros",()=>{
  for(const s of ["","  ","+","0x10","-","1e","1e-999"]) assert.ok(Number.isNaN(numeric(s)))
  assert.equal(numeric("0"),0)
  const d=defaults()
  const h=d.blocks[1].hypotheses
  h[1].variance=""
  const report=inspect(d)
  assert.match(report.statuses[1],/Incomplete/)
  assert.equal(report.owner(report.prepared.errors[0].field),1)
  assert.throws(()=>launch(d))
  h[1].variance="1e-12"
  h[1].weight="0"
  assert.match(inspect(d).statuses[1],/Invalid/)
  h[0].weight="1"
  assert.ok(inspect(d).prepared.warnings.some(w=>w.field.endsWith("hypotheses")))
  h[1].variance="1e-13"
  assert.equal(inspect(d).prepared.valid,false)
})

test("moment matching freezes the effective Normal for three strategies without overwriting specified settings",()=>{
  const d=defaults()
  d.matched=true
  const prediction={strategy:"greedy" as const,metric:"realizedReward" as const,confidence:"20",rationale:"example"}
  const run=launch(d,prediction)
  prediction.confidence="90"
  assert.equal(run.prediction!.confidence,"20")
  const result=run.runner.run()
  for(const id of STRATEGIES){
    const b=result.details![id].initialState.blocks[0].currentMeanGradeBelief
    assert.equal(b.kind,id==="hierarchicalTS"?"mixture":"normal")
    assert.ok(Math.abs(beliefVariance(b)-.109)<1e-15)
  }
  assert.equal(run.draft.blocks[0].variance,"0.01")
  d.matched=false
  assert.equal(launch(d).runner.snapshot.config.blocks[0].priorMeanGradeBelief.variance,.01)
  assert.deepEqual(result.summaries,run.runner.reset().run().summaries)
})

test("matched worked example increases mixture variance while reducing Normal variance",()=>{
  const b=launch(defaults()).runner.snapshot.config.blocks[0]
  const mix=updateMixture(initializeMixtureBelief(b),2,1)
  assert.ok(Math.abs(beliefMean(mix)-3.809796434430395)<1e-13)
  assert.ok(Math.abs(beliefVariance(mix)-.23309237903999847)<1e-13)
  assert.ok(Math.abs(updateNormal({mean:4,variance:.109},2,1).variance-.09828674481514878)<1e-14)
  assert.equal(weight(-Infinity),"0 (exact)")
  assert.match(weight(-999),/Positive/)
  assert.notEqual(fmt(1e-30),"0")
})

test("manual navigation, speed replacement and disposal invalidate queued ticks",()=>{
  let index=0, playing=false
  const queue:{fn:()=>void,ms:number}[]=[]
  const clock=playback((n,p)=>{index=n;playing=p},(fn,ms)=>queue.push({fn,ms}),()=>{})
  clock.play(0,4,1)
  clock.play(0,4,2)
  queue[0].fn()
  assert.equal(index,0)
  queue[1].fn()
  assert.equal(index,1)
  clock.seek(3,4)
  queue[2].fn()
  assert.equal(index,3)
  assert.equal(playing,false)
  clock.play(3,4,4)
  queue[3].fn()
  assert.equal(index,4)
  assert.equal(playing,false)
  assert.deepEqual(queue.map(q=>q.ms),[1000,500,500,250])
  clock.seek(-1,4)
  assert.equal(index,0)
  clock.play(0,4,1)
  clock.stop()
  queue[4].fn()
  assert.equal(index,0)
  clock.seek(15,4)
  assert.equal(index,4)
})

test("incomplete single keeps only valid transitions and limits common playback",()=>{
  const source=fixture([["A",3,1]])
  for(const failureAt of [1,5,12]){
    const created=createExperiment(source,source.settings,STRATEGIES,{oracle(_,base){
      let count=0
      return {evaluatePrefix(t,allocation){
        if(++count===failureAt) throw new NumericalFailure("reward","Injected opportunity cost overflow")
        return base.evaluatePrefix(t,allocation)
      }}
    }})
    assert.ok(created.valid)
    const result=created.runner.run()
    assert.equal(result.summaries,null)
    assert.equal(result.details,null)
    assert.ok(result.incomplete)
    assert.equal(created.runner.progress.operations,failureAt-1)
    for(const [i,id] of STRATEGIES.entries()){
      const valid=Math.min(3,Math.max(0,failureAt-1-i*3))
      assert.deepEqual(historyLimits(result,id),{common:Math.max(0,failureAt-10),individual:valid})
      const history:Detail|undefined=result.incomplete[id]
      if(i*3>=failureAt) assert.equal(history,undefined)
      else {
        assert.equal(history!.finalState.completedOperations,valid)
        assert.equal(history!.transitions.length,valid)
        assert.ok(Object.isFrozen(history!.transitions))
      }
    }
  }
})

test("generation failures and repeated exclusions never retain a failed campaign history",()=>{
  const source=fixture([["A",2,1]])
  for(const replications of [1,3]){
    const created=createExperiment(source,{...source.settings,replications},STRATEGIES,{
      sampler:()=>()=>()=>{throw new NumericalFailure("draw","Injected before first draw")},
    })
    assert.ok(created.valid)
    assert.equal(created.runner.run().incomplete,null)
  }
})

test("equal-block RMSE matches all three hand calculations and protects extreme scales",()=>{
  const truth=[2,5,3]
  for (const [index,values] of [[3.8,4.5,3.2],[3.8,5,3],[2.3,4.7,3.2]].entries()){
    assert.ok(Math.abs(rootMeanSquareError(values,truth)!-Math.sqrt([3.53,3.24,.22][index]/3))<1e-14)
  }
  assert.equal(rootMeanSquareError(truth,truth),0)
  assert.equal(rootMeanSquareError([1e-240],[0]),1e-240)
  assert.equal(rootMeanSquareError([1e220],[-1e220]),2e220)
  assert.equal(rootMeanSquareError([1e308,0,0,0],[-1e308,0,0,0]),1e308)
  assert.equal(rootMeanSquareError([1e308],[-1e308]),null)
})

test("inactive and depleted blocks enter RMSE from initial to terminal prefix for all strategies",()=>{
  const source=fixture([["A",1,3,1],["idle",0,-3,2]])
  const created=createExperiment(source,source.settings)
  assert.ok(created.valid)
  const result=created.runner.run()
  for(const id of STRATEGIES){
    const detail=result.details![id]
    assert.equal(historyLimits(result,id).common,1)
    assert.ok(Math.abs(estimationError(detail.initialState,source.truth)!-Math.sqrt(29/2))<1e-14)
    const error=beliefMean(detail.finalState.blocks[0].currentMeanGradeBelief)-3
    assert.ok(Math.abs(result.replications[0].outcomes[id].rmse!-Math.sqrt((error**2+25)/2))<1e-14)
  }
})

test("repeated RMSE averages paired successful roots, never pooled squared errors",()=>{
  const source=fixture([["A",3,3,0]])
  const created=createExperiment(source,{...source.settings,replications:5},STRATEGIES,{
    oracle:(i,base)=>i===2?{evaluatePrefix(){throw new NumericalFailure("reward","Injected")}}:base,
  })
  assert.ok(created.valid)
  const result=created.runner.run()
  assert.equal(result.incomplete,null)
  for(const id of STRATEGIES){
    const errors=result.replications.map(r=>r.outcomes[id].rmse!)
    assert.equal(errors.length,4)
    assert.deepEqual(result.summaries![id].rmse,summarize(errors))
    assert.notEqual(result.summaries![id].rmse!.mean,Math.sqrt(errors.reduce((s,x)=>s+x*x,0)/4))
  }
})

test("browser-sized slices preserve the frozen snapshot and seeded result",()=>{
  const runner=launch(defaults()).runner
  const reference=runner.reset().run()
  let time=0
  while(runner.progress.status==="running") computeSlice(runner,()=>++time)
  assert.deepEqual(reference.summaries,runner.result!.summaries)
  assert.notEqual(reference.metadata.experimentId,runner.experimentId)
})
