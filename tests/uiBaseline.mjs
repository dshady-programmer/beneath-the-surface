// Development-only Playwright baseline. Load the isolated install explicitly.
// No testing package is resolved through the course app or its dependencies.
import assert from "node:assert/strict"
import {createRequire} from "node:module"
import {join} from "node:path"
import {mkdirSync, writeFileSync, mkdtempSync} from "node:fs"
import {defaults, launch, presets} from "../app/scenarios.ts"
import {STRATEGIES} from "../app/simulation/campaign.ts"
import {beliefMean,beliefVariance} from "../app/simulation/posterior.ts"
import {normalPdf} from "../app/simulation/probability.ts"
import {estimationError} from "../app/simulation/estimation.ts"
import {compareStrategies} from "../app/simulation/experiments.ts"
import {names,fmt,weight} from "../app/labels.ts"

const root=process.env.BTS_AUDIT_HOME
const external=createRequire(join(root,"package.json"))
const {chromium}=external("playwright")
const ext=join(root,"native-zoom")
mkdirSync(ext,{recursive:true})
// Isolated profile only. The browser extension sets true tab zoom, no CSS scaling.
writeFileSync(join(ext,"manifest.json"),JSON.stringify({manifest_version:3,name:"Local tab zoom",version:"1.0",
  background:{service_worker:"zoom.js"}}))
writeFileSync(join(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{})")
const context=await chromium.launchPersistentContext(mkdtempSync(join(root,"profile-")),{
  channel:"chromium",headless:true,viewport:{width:1440,height:960},locale:"en-US",
  args:["--disable-extensions-except="+ext,"--load-extension="+ext],
})
const out="milestone6-audit"
mkdirSync(out,{recursive:true})
const logs={browser:context.browser()?.version(),playwright:external("playwright/package.json").version,
  scenarios:[],events:[],observations:{},states:[],dimensions:[],snapshots:[]}
const obs=logs.observations
const page=context.pages()[0]
page.setDefaultTimeout(6500)
page.setDefaultNavigationTimeout(60000)
let accept=true
page.on("dialog",async d=>{obs.dialogs=(obs.dialogs||0)+1;await (accept?d.accept():d.dismiss())})
page.on("pageerror",e=>logs.events.push(["exception",String(e)]))
page.on("console",m=>{if(["error","warning"].includes(m.type()))logs.events.push([m.type(),m.text().slice(0,350),m.location().url])})
page.on("requestfailed",r=>logs.events.push(["failed request",r.url(),r.failure()]))
page.on("response",r=>{if(r.status()>=400)logs.events.push([r.status(),r.url()])})
const base="http://127.0.0.1:5179/"
const wait=ms=>page.waitForTimeout(ms)
const button=name=>page.getByRole("button",{name,exact:true})
const click=async name=>{await button(name).click();await wait(50)}
const nav=async name=>{await page.locator("nav").getByRole("button",{name,exact:true}).click();await wait(60)}
const field=id=>page.locator("[id="+JSON.stringify(id)+"]")
const has=async s=>page.waitForFunction(s=>document.body.innerText.includes(s),s,{timeout:10000})
const text=()=>page.locator("body").innerText()
const open=async()=>{await page.goto(base);await button("Quick start →").waitFor()}
const configure=async()=>{await open();await click("Configure experiment")}
const quick=async()=>{await open();await click("Quick start →");await has("Recorded playback")}
const expand=async name=>page.locator("summary:visible").filter({hasText:name}).first().click()
const record=()=>writeFileSync(join(out,"before-assertions.json"),JSON.stringify(logs,null,2))
async function shot(label,fullPage=true) {
  await wait(120)
  const dimensions=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
    overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    smallText:[...new Set([...document.querySelectorAll("main *,header *,footer *")].filter(e=>e.getClientRects().length&&
      [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<16).map(e=>e.tagName))],
    smallTargets:[...document.querySelectorAll("button,input,select,summary,textarea")].filter(e=>e.getClientRects().length&&
      (e.getBoundingClientRect().width<44||e.getBoundingClientRect().height<44)).map(e=>e.innerText||e.type)}))
  logs.dimensions.push({label,...dimensions})
  const path=join(out,"before-"+label+".png")
  await page.screenshot({path,fullPage})
  logs.snapshots.push(path)
  return dimensions
}
async function test(title,fn){
  try {
    await fn()
    logs.scenarios.push({title,assertions:"passed"})
    console.log("OK",title)
  } catch(e) {
    console.log("Audit check incomplete",title,String(e).slice(0,380))
    logs.scenarios.push({title,assertions:"failed",error:String(e).slice(0,600)})
    await shot("check-"+logs.scenarios.length).catch(()=>{})
  } finally {
    accept=true
    await page.setViewportSize({width:1440,height:960})
    await page.emulateMedia({reducedMotion:"no-preference"})
    record()
  }
}
const cells=async name=>{const rows=page.getByRole("table",{name,exact:true}).locator("tbody tr");await rows.first().waitFor({state:"attached"});return rows.evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.innerText)))}
const id=async()=>page.locator("main details p").filter({hasText:/^Experiment /}).locator("code").first().textContent()
const cursor=()=>page.getByRole("slider",{name:"Recorded operation"}).inputValue().then(Number)
async function sample(label,loc,state) {
  const s=await loc.evaluate(el=>{
    const css=getComputedStyle(el)
    let node=el
    while(getComputedStyle(node).backgroundColor==="rgba(0, 0, 0, 0)")node=node.parentElement
    const bg=getComputedStyle(node).backgroundColor
    const lum=c=>c.match(/[0-9]+/g).map(x=>Number(x)/255).reduce((n,x,i)=>
      n+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0)
    const [a,b]=[lum(css.color),lum(bg)].sort((a,b)=>a-b)
    return {fg:css.color,bg,ratio:+((b+.05)/(a+.05)).toFixed(2),outline:css.outline,
      pressed:el.getAttribute("aria-pressed"),disabled:el.matches(":disabled"),focus:el.matches(":focus-visible")}
  })
  logs.states.push({label,state,...s})
}
async function states(label,loc,selected=false) {
  await page.mouse.move(1,1)
  await sample(label,loc,selected?"selected":"default")
  await loc.hover()
  await sample(label,loc,selected?"selected hover":"hover")
  if(selected) await shot("hover-"+label,false)
  await page.mouse.down()
  await sample(label,loc,"pointer down")
  await page.mouse.move(1,1)
  await page.mouse.up()
  await page.keyboard.press("Escape")
  await loc.focus()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  await sample(label,loc,"keyboard focus")
}
console.log(logs.browser,logs.playwright)
try {
await test("Navigation, history and first visit",async()=>{
  await page.goto(base+"?entry=prior")
  await open()
  await shot("introduction")
  await page.keyboard.press("Tab")
  assert.equal(await page.evaluate(()=>document.activeElement.innerText),"Introduction")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await has("Configure an experiment")
  await sample("Predict",button("Predict"),"enabled")
  await sample("Execute",button("Execute"),"disabled")
  await sample("Interpret",button("Interpret"),"disabled")
  await field("settings.seed").fill("314")
  for(const section of ["Guide","Mathematics","About","Introduction"]){
    await nav(section)
    await shot(section.toLowerCase()+"-page")
    await nav("Experiment")
    assert.equal(await field("settings.seed").inputValue(),"314")
  }
  await click("Sources and assumptions")
  await has("About the project")
  await nav("Guide")
  await click("Configure experiment")
  assert.equal(await field("settings.seed").inputValue(),"314")
  await nav("Mathematics")
  await nav("Experiment")
  await nav("Guide")
  await page.goBack({waitUntil:"domcontentloaded"})
  obs.back=page.url()
  if(obs.back===base+"?entry=prior") {
    await page.goForward()
    await nav("Experiment")
    obs.forwardSeed=await field("settings.seed").inputValue()
  }
})
await test("Quick Start, settings, prediction bypass, preserve existing result",async()=>{
  await quick()
  assert.equal(await cursor(),0)
  obs.quickDirect=(await text()).includes("Finished")
  await shot("quick-start")
  await expand("Executed settings")
  await has("Misleading geological survey")
  await has("Seed 42")
  const first=await id()
  await expand("Completed work")
  await has("400 extractions")
  accept=false
  await nav("Interpret")
  assert.equal(await cursor(),0)
  accept=true
  await click("Maybe later")
  await nav("Interpret")
  await has("Prediction skipped")
  await nav("Guide")
  accept=false
  await click("Quick start →")
  await nav("Experiment")
  await nav("Execute")
  assert.equal(await id(),first)
  accept=true
  await nav("Guide")
  await click("Quick start →")
  await has("Recorded playback")
  assert.notEqual(await id(),first)
  await click("Customize this scenario")
  await has("Configure an experiment")
  assert.equal(await field("settings.seed").inputValue(),"42")
})
await test("All six presets, direct execution and capacity stops",async()=>{
  await configure()
  obs.presets=[]
  for(const [i,p] of presets.entries()){
    await page.getByLabel("Simulated scenario").selectOption(String(i))
    await has(p.question)
    assert.equal(await field("config.operationBudget").inputValue(),p.budget)
    await expand("Original scenario settings")
    assert.equal((await cells("Scenario inputs")).length,p.blocks.length)
    await click("Run experiment →")
    await has("Recorded playback")
    await click("Last")
    assert.equal(await cursor(),Number(p.budget))
    const reference=launch(defaults(i)).runner.run().replications[0].outcomes.random
    await has("Stopped · "+reference.stopReason)
    await has("Regret G "+fmt(reference.pseudoRegret))
    obs.presets.push(p.name)
    await nav("Configure")
  }
})
await test("Custom edits, errors and focus across blocks, warnings and restore",async()=>{
  await configure()
  await page.getByLabel("Simulated scenario").selectOption("-1")
  await click("Customize scenario")
  await field("config.blocks[0].name").fill("North seam")
  await field("config.blocks[0].observationVariance").fill("")
  await page.locator(".blocks button").nth(1).click()
  assert.ok(await button("Run experiment →").isDisabled())
  await shot("invalid-unopened")
  await click("Review first error")
  await wait(120)
  assert.equal(await page.evaluate(()=>document.activeElement.id),"config.blocks[0].observationVariance")
  await field("config.blocks[0].observationVariance").fill("1")
  await click("+ Add hypothesis")
  await field("config.blocks[0].hypotheses[2].variance").fill("1e-13")
  await has("inclusive")
  await click("Remove hypothesis 3")
  await field("config.blocks[0].hypotheses[1].weight").fill("0")
  await has("Adjust weights")
  await field("config.blocks[0].hypotheses[0].weight").fill("1")
  await has("One active hypothesis")
  await click("+ Add block")
  await has("3 of 3")
  await click("Remove block")
  await has("2 of 2")
  await click("1. North seam")
  await field("config.blocks[0].reserveTonnes").fill("250")
  await field("config.blocks[0].priorMeanGradeBelief.mean").fill("-1")
  await field('truth.trueMeanByBlock["survey-A"]').fill("0")

  await page.locator(".blocks button").nth(1).click()
  await field("config.blocks[1].reserveTonnes").fill("0")
  await has("Reserves will run out")
  await click("Run without prediction")
  await has("Recorded playback")
  await click("Last")
  await has("Stopped · reserves")
  await has("50 t residual")
  assert.equal(await cursor(),2)
  await click("Copy settings to draft")
  await click("Restore original defaults")
  assert.equal(await field("config.blocks[0].reserveTonnes").inputValue(),"10000")
  await page.getByRole("checkbox").check()
  await has("Effective Normal variance · 0.109")
  await page.getByRole("checkbox").uncheck()
  await has("Effective Normal variance · 0.01")
  await shot("configure")
})
await test("Prediction via Configure, confidence, evidence, reflection and draft preservation",async()=>{
  await configure()
  await nav("Predict")
  assert.ok(await button("Record and run").isDisabled())
  obs.metrics=await page.locator("main .reading select").first().locator("option").allTextContents()
  await page.getByLabel("Metric").selectOption("pseudoRegret")
  await page.getByLabel("Expected strategy").selectOption("standardTS")
  await page.getByLabel("Confidence").fill("101")
  await page.locator("textarea").fill("Audit exercise: uncertain alternatives might be explored.")
  assert.ok(await button("Record and run").isDisabled())
  await page.getByLabel("Confidence").fill("60")
  await shot("predict")
  await click("Record and run")
  await has("Recorded playback")
  await click("Last")
  await click("Interpret results →")
  await has("60% confidence")
  await page.locator("textarea").fill("Test reflection preserved?")
  await nav("About")
  await nav("Experiment")
  assert.equal(await page.locator("textarea").inputValue(),"Test reflection preserved?")
  await shot("interpret")
  await click("Customize this scenario")
  await field("settings.seed").fill("98")
  await click("Continue to prediction →")
  assert.equal(await page.getByLabel("Confidence").inputValue(),"")
  await click("Skip and run")
  await has("Recorded playback")
  await has("Seed 98")
})
await test("Playback, all four campaigns against separate engine replay",async()=>{
  await quick()
  const ref=launch(defaults()).runner.run()
  await has("No extraction yet")
  assert.deepEqual(await page.locator(".plot .legend span").allTextContents().then(ns=>ns.map(n=>n.trim())),["Prior","Current"])
  await sample("Previous",button("Previous"),"disabled")
  await click("Next")
  await click("Next")
  await click("Previous")
  assert.equal(await cursor(),1)
  const slider=page.getByRole("slider",{name:"Recorded operation"})
  obs.checked=[]
  for(const t of [1,2,17,100]){
    if(t===2) await click("Next")
    if(t===17) {await slider.focus();for(let n=2;n<17;n++) await slider.press("ArrowRight")}
    if(t===100) await click("Last")
    for(const key of STRATEGIES){
      await click(names[key])
      assert.equal(await cursor(),t)
      const history=ref.details[key]
      const step=history.transitions[t-1]
      const prior=history.transitions[t-2]?.state??history.initialState
      const record=step.operation
      const blocks=ref.metadata.snapshot.config.blocks
      const chosen=blocks.find(b=>b.id===record.decision.chosenBlockId)
      const body=await text()
      const ensure=value=>assert.ok(body.includes(value),key+" "+t+" missing "+value)
      ensure("Chose "+chosen.name)
      ensure("Observed "+fmt(record.observedMeanGrade)+" g/t")
      ensure("≈ "+fmt(record.reward)+" g")
      ensure("Realized R "+fmt(step.state.cumulativeReward))
      ensure("Expected M "+fmt(step.evaluation.expectedAllocationReward))
      ensure("Oracle O "+fmt(step.evaluation.oracleExpectedReward))
      ensure("Regret G "+fmt(step.evaluation.pseudoRegret))
      ensure("RMSE "+fmt(estimationError(step.state,ref.metadata.snapshot.truth)))
      const feasible=await cells("Feasible blocks before extraction")
      const expected=[]
      for(const [i,b] of blocks.entries()){
        const count=step.state.blocks[i].extractionCount
        const reserve=await page.locator(".tracks button").nth(i).innerText()
        assert.ok(reserve.includes((b.extractionCapacity-count)+" operations left"))
        assert.ok(reserve.includes(fmt(b.reserveTonnes-100*count)+" t left"))
        if(prior.blocks[i].extractionCount<b.extractionCapacity){
          expected.push([b.name,key==="random"?"Equal":fmt(key==="greedy"?beliefMean(prior.blocks[i].currentMeanGradeBelief):record.decision.sampledMeans[b.id])])
        }
      }
      assert.deepEqual(feasible,expected)
      const moments=b=>[fmt(beliefMean(b)),fmt(beliefVariance(b)),fmt(Math.sqrt(beliefVariance(b)))]
      assert.deepEqual(await cells("Belief moments"),[["Before",...moments(record.beliefBefore)],["After",...moments(record.beliefAfter)]])
      if(key==="hierarchicalTS"){
        const rows=await cells("Hypothesis changes")
        record.beliefAfter.components.forEach((c,i)=>assert.deepEqual(rows[i].slice(1),[
          weight(record.beliefBefore.components[i].logWeight),weight(c.logWeight),fmt(c.distribution.mean),fmt(c.distribution.variance)]))
      }
      obs.checked.push([key,t])
    }
    if(t===2){
      await page.mouse.move(0,0)
      await shot("single")
      await click("Outcomes")
      await expand("View numerical table")
      assert.equal((await cells("Cumulative outcomes (g)")).length,3)
      await expand("View numerical table")
      await click("Regret")
      await has("matched opportunity cost")
      await click("RMSE")
      await has("Root mean square error")
      await click("Beliefs")
    }
  }
  await click("First")
  await click("Next")
  const picked=ref.details.hierarchicalTS.transitions[0].operation.decision.chosenBlockId
  await page.locator(".tracks button").nth(picked.endsWith("A")?1:0).click()
  await has("unchanged this step")
  const unchanged=await cells("Belief moments")
  assert.deepEqual(unchanged[0].slice(1),unchanged[1].slice(1))
  await shot("unchanged")
  await click("Follow selection")
  await has("belief update")
})
await test("Density values, legends and axis movement",async()=>{
  await quick()
  await click("Hierarchical TS")
  const ref=launch(defaults()).runner.run().details.hierarchicalTS
  obs.axes=[]
  for(let t=1;t<=3;t++){
    await click("Next")
    const {operation}=ref.transitions[t-1]
    const axis=await page.locator(".plot svg.chart text").allTextContents()
    obs.axes.push({t,block:operation.decision.chosenBlockId,axis})
    if(t===1){
      await expand("View numerical table")
      const rows=await cells("Probability density")
      assert.equal(rows.length,401)
      const bs=[operation.beliefBefore,operation.beliefAfter]
      const ds=bs.flatMap(b=>b.components.map(c=>c.distribution))
      const l=Math.min(...ds.map(d=>d.mean-4*Math.sqrt(d.variance)))
      const r=Math.max(...ds.map(d=>d.mean+4*Math.sqrt(d.variance)))
      for(const i of [0,80,199,200,201,320,400]){
        const x=l+(r-l)/400*i
        assert.deepEqual(rows[i],[fmt(x),...bs.map(b=>fmt(b.components.reduce((total,c)=>total+
          Math.exp(c.logWeight)*normalPdf(x,c.distribution.mean,c.distribution.variance),0)))])
      }
      await expand("View numerical table")
      obs.legend=await page.locator(".plot .legend").innerText()
      obs.markers=await page.locator(".chart g g").count()
      await shot("density")
    }
  }
  obs.comparisonButtons=await page.getByRole("button",{name:/prior vs|compare block/i}).count()
})
await test("Autoplay at 1x, 2x, 4x, pause, seeking, navigation, identity and restart",async()=>{
  await quick()
  const first=await id()
  obs.playback=[]
  const speed=page.getByLabel("Playback speed")
  for(const [rate,delay] of [[1,1000],[2,500],[4,250]]){
    await speed.selectOption(String(rate))
    const n=await cursor()
    await click("Play")
    const start=Date.now()
    await page.waitForFunction(n=>Number(document.querySelector('[aria-label="Recorded operation"]').value)>n,n)
    obs.playback.push([rate,Date.now()-start+50])
    await click("Pause playback")
    const after=await cursor()
    await wait(delay+50)
    assert.equal(await cursor(),after)
  }
  await speed.selectOption("1")
  await click("Play")
  await click("Greedy")
  await speed.selectOption("4")
  await has("Pause playback")
  await click("Next")
  const stopped=await cursor()
  await wait(1100)
  assert.equal(await cursor(),stopped)
  await click("Play")
  await nav("Guide")
  const saved=await page.locator('[aria-label="Recorded operation"]').inputValue()
  await wait(450)
  await nav("Experiment")
  assert.equal(await cursor(),Number(saved))
  await click("Last")
  await click("Previous")
  await click("Play")
  await has("Operation 100 of 100")
  assert.ok(await button("Play").isDisabled())
  await click("First")
  assert.equal(await id(),first)
  assert.equal(await cursor(),0)
  await click("Rerun frozen settings")
  await has("Recorded playback")
  assert.notEqual(await id(),first)
  await speed.selectOption("4")
  await page.locator(".tracks").scrollIntoViewIfNeeded()
  await click("Play")
  obs.motion=await page.evaluate(async()=>{
    const entries=[],start=performance.now()
    let last=""
    while(performance.now()-start<1200){
      await new Promise(requestAnimationFrame)
      const el=document.querySelector(".tracks i")
      const key=document.querySelector('[aria-label="Recorded operation"]').value+" / "+el.style.width
      if(key!==last)entries.push([Math.round(performance.now()-start),key,getComputedStyle(el).transitionDuration,document.getAnimations().length])
      last=key
    }
    return entries
  })
  await click("Pause playback")
})
await test("Repeated statistics, same-seed replay, changes in seed and count",async()=>{
  await configure()
  const labels=["Realized reward","Expected allocation reward","Pseudo-regret"]
  const metrics=["realizedReward","expectedAllocationReward","pseudoRegret"]
  const stats=s=>[fmt(s.mean),fmt(s.sampleSD),fmt(s.estimatedSE),String(s.count)]
  obs.repeated=[]
  let first
  for(const [s,seed] of [[2,42],[9,42],[9,314]]){
    await field("settings.seed").fill(String(seed))
    await field("settings.replications").fill(String(s))
    await click("Run experiment →")
    await has("Paired simulations")
    const d=defaults()
    d.replications=String(s); d.seed=String(seed)
    const ref=launch(d).runner.run()
    const read=()=>cells("Realized reward in grams")
    if(s===9 && seed===42){
      first=await read()
      const original=await id()
      await click("Rerun frozen settings")
      await has("Paired simulations")
      assert.deepEqual(await read(),first)
      assert.notEqual(await id(),original)
    }
    if(seed===314) assert.notDeepEqual(await read(),first)
    for(const [j,label] of labels.entries()){
      await click(label+" (g)")
      await page.mouse.move(1,1)
      assert.deepEqual(await cells(label+" in grams"),STRATEGIES.map(k=>[names[k],...stats(ref.summaries[k][metrics[j]])]))
      if(j===1) await has("Oracle expected")
      if(s===9 && seed===42 && j===1)await shot("repeated")
    }
    await expand("Allocation by block")
    assert.deepEqual(await cells("Mean allocation"),STRATEGIES.flatMap(k=>ref.summaries[k].allocations.map((a,i)=>
      [names[k],d.blocks[i].name,fmt(a.meanOperations),fmt(a.meanTonnes)])))
    await expand("Learning · final RMSE")
    assert.deepEqual(await cells("Final root mean square error"),STRATEGIES.map(k=>[names[k],...stats(ref.summaries[k].rmse)]))
    await page.getByRole("combobox",{name:/Reference/}).selectOption("standardTS")
    await page.getByRole("combobox",{name:/Candidate/}).selectOption("hierarchicalTS")
    const diff=compareStrategies(ref,"hierarchicalTS","standardTS")
    assert.deepEqual((await cells("Paired differences")).map(row=>row.slice(1)),
      [diff.realizedRewardDifference,diff.expectedRewardDifference,diff.regretReduction].map(stats))
    await nav("Interpret")
    const table=await cells("Observed outcomes")
    assert.deepEqual(table,STRATEGIES.map(k=>[names[k],fmt(ref.summaries[k].realizedReward.mean),
      fmt(ref.summaries[k].pseudoRegret.mean),fmt(ref.summaries[k].realizedReward.estimatedSE)]))
    obs.repeated.push({s,seed})
    await nav("Configure")
  }
})
await test("Guide exercises, glossary and preset routing",async()=>{
  await open()
  await nav("Guide")
  for(const entry of ["Predict and execute","Inspect a recorded","Compare repeated","Numerical troubleshooting","Glossary"]){
    await expand(entry)
  }
  obs.guideActions=await page.locator("main button:visible").allTextContents()
  await shot("guide")
  await page.getByLabel(/Illustrative observation/).press("ArrowRight")
  await has("2.1 g/t")
  await click("Use 2 g/t")
  await has("0.233092379")
  await click("3.8, 5, 3")
  await has(fmt(Math.sqrt(3.24/3)))
  await click("2.3, 4.7, 3.2")
  await has(fmt(Math.sqrt(.22/3)))
  await nav("Mathematics")
  await page.getByLabel(/Illustrative observation/).press("ArrowLeft")
  await has("1.9 g/t")
  await click("Use 2 g/t")
  await click("3.8, 4.5, 3.2")
  await has(fmt(Math.sqrt(3.53/3)))
  await nav("Guide")
  await click("Quick start →")
  await has("Recorded playback")
})
await test("Computed styles, focus and active states",async()=>{
  await open()
  await states("primary",button("Quick start →"))
  await states("secondary",button("Configure experiment"))
  await states("nav",button("Introduction"),true)
  await states("footer",button("Sources and assumptions"))
  await click("Configure experiment")
  await states("stage",button("Configure"),true)
  await states("block",page.locator(".blocks button").first(),true)
  await states("disclosure",page.locator("summary").first())
  await states("input",field("settings.seed"))
  await states("select",page.getByLabel("Simulated scenario"))
  await states("checkbox",page.getByRole("checkbox"))
  obs.checkLabel=await page.getByRole("checkbox").evaluate(e=>{
    const {width,height}=e.labels[0].getBoundingClientRect()
    return {width,height}
  })
  await shot("keyboard-focus",false)
  await click("Run experiment →")
  await has("Recorded playback")
  await states("strategy",button("Random"),true)
  await states("follow",button("Follow selection"),true)
  await states("reserve",page.locator(".tracks button").first(),true)
  await states("metric",button("Beliefs"),true)
  await states("timeline",page.getByRole("slider",{name:"Recorded operation"}))
  await nav("Configure")
  await field("settings.replications").fill("3")
  await click("Run experiment →")
  await has("Paired simulations")
  await states("repeated",button("Realized reward (g)"),true)
})
await test("Desktop, tablet, narrow reflow, mobile and reduced motion",async()=>{
  await page.emulateMedia({reducedMotion:"reduce"})
  await configure()
  for(const width of [1440,1024,720,390]){
    await page.setViewportSize({width,height:width===390?844:960})
    const dims=await shot("configure-"+width)
    assert.equal(dims.overflow,0)
  }
  await nav("Introduction")
  await shot("introduction-390")
  await click("Quick start →")
  await has("Recorded playback")
  await click("Next")
  await click("Hierarchical TS")
  obs.layouts=[]
  for(const width of [390,720,1024,1440]){
    await page.setViewportSize({width,height:width===390?844:960})
    const dims=await shot("playback-"+width)
    obs.layouts.push(await page.evaluate(()=>({
      width:innerWidth,decisionY:document.querySelector(".split .panel:nth-child(2)").offsetTop,
      plotY:document.querySelector(".plot").offsetTop,scrollTables:[...document.querySelectorAll(".scroll")].filter(e=>e.scrollWidth>e.clientWidth).length,
      reduced:matchMedia("(prefers-reduced-motion:reduce)").matches})))
    assert.equal(dims.overflow,0)
  }
  await click("Play")
  await wait(1100)
  await click("Pause playback")
  assert.equal(await page.evaluate(()=>document.getAnimations().length),0)
  await nav("Configure")
  await field("settings.replications").fill("4")
  await click("Run experiment →")
  await has("Paired simulations")
  await page.setViewportSize({width:390,height:844})
  await shot("repeated-390")
  const scroll=page.locator(".scroll:visible").first()
  await scroll.focus()
  await page.keyboard.press("End")
  await page.keyboard.press("ArrowRight")
  await wait(240)
  obs.mobileScroll=await scroll.evaluate(e=>[e.clientWidth,e.scrollWidth,e.scrollLeft])
  for(const p of ["Guide","Mathematics","About"]){
    await nav(p)
    assert.equal((await shot(p.toLowerCase()+"-390")).overflow,0)
  }
})
await test("Native Chromium tab zoom via isolated extension",async()=>{
  await quick()
  await click("Next")
  const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker",{timeout:4000})
  const zoom=level=>worker.evaluate(async level=>{
    const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
    await chrome.tabs.setZoom(tab.id,level)
    return chrome.tabs.getZoom(tab.id)
  },level)
  try {
    obs.zoom=await zoom(2)
    await wait(350)
    const d=await shot("native-200",false)
    assert.equal(obs.zoom,2)
    assert.equal(d.dpr,2)
    assert.equal(d.overflow,0)
    await click("Next")
    assert.equal(await cursor(),2)
    obs.zoomPlot=await page.locator(".plot").evaluate(e=>{
      e.scrollIntoView({block:"center",behavior:"instant"})
      return e.getBoundingClientRect().toJSON()
    })
    await wait(300)
    // Native zoom changes the CSS viewport. Capture the actual compositor
    // surface without passing a clip rectangle in unzoomed coordinates.
    const cdp=await context.newCDPSession(page)
    const snap=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true})
    const path=join(out,"before-native-plot-200.png")
    writeFileSync(path,Buffer.from(snap.data,"base64"))
    logs.snapshots.push(path)
    await cdp.detach()
    await nav("Configure")
    assert.equal((await shot("native-configure-200",false)).overflow,0)
  }finally{await zoom(1)}
})
await test("Narrow keyboard journey and confirmation safeguards",async()=>{
  await page.setViewportSize({width:390,height:844})
  await open()
  async function tabTo(control){
    for(let i=0;i<60;i++){
      if(await control.evaluate(e=>document.activeElement===e&&e.matches(":focus-visible")))return
      await page.keyboard.press("Tab")
    }
    throw Error("Control unreachable by Tab")
  }
  await tabTo(button("Configure experiment"))
  await page.keyboard.press("Enter")
  await tabTo(page.getByLabel("Simulated scenario"))
  await sample("preset via Tab",page.getByLabel("Simulated scenario"),"keyboard focus")
  await page.keyboard.press("ArrowDown")
  await has(presets[1].question)
  await tabTo(button("Run experiment →"))
  await page.keyboard.press("Space")
  await has("Recorded playback")
  await tabTo(button("Next"))
  await page.keyboard.press("Enter")
  assert.equal(await cursor(),1)
  await tabTo(page.getByRole("slider",{name:"Recorded operation"}))
  await page.keyboard.press("End")
  assert.equal(await cursor(),100)
  await page.keyboard.press("Home")
  assert.equal(await cursor(),0)
  await page.keyboard.press("ArrowRight")
  await tabTo(button("Greedy"))
  await page.keyboard.press("Space")
  assert.equal(await button("Greedy").getAttribute("aria-pressed"),"true")
  await shot("keyboard-390",false)
  // The bottom shortcut and the stage navigation share this accessible name.
  const beforeDialogs=obs.dialogs
  await tabTo(button("Interpret").last())
  await page.keyboard.press("Enter")
  await has("Prediction skipped")
  obs.bottomInterpretAsked=obs.dialogs>beforeDialogs
  await click("Customize this scenario")
  await field("settings.seed").fill("314")
  await nav("Execute")
  accept=false
  await click("Copy settings to draft")
  await nav("Configure")
  assert.equal(await field("settings.seed").inputValue(),"314")
})
await test("Large configuration, long names, limits",async()=>{
  await configure()
  await field("config.blocks[0].name").fill("LongUnbrokenBlockName".repeat(9))
  for(let i=2;i<10;i++)await click("+ Add hypothesis")
  assert.ok(await button("+ Add hypothesis").isDisabled())
  for(let i=2;i<20;i++)await click("+ Add block")
  assert.ok(await button("+ Add block").isDisabled())
  await has("20 of 20 blocks ready")
  await page.setViewportSize({width:390,height:844})
  await page.locator(".blocks button").first().click()
  assert.equal((await shot("long-draft-390")).overflow,0)
  await field("config.tonnesPerOperation").fill("1")
  await has("exceeds the limit")
  assert.ok(await button("Run experiment →").isDisabled())
})
await test("Unresolved density fallback",async()=>{
  await configure()
  await field("config.blocks[0].hypotheses[0].variance").fill("1e-12")
  await click("Run experiment →")
  await has("Recorded playback")
  await click("Hierarchical TS")
  await has("This range cannot resolve every component.")
  assert.equal((await cells("Belief moments")).length,2)
  assert.equal(await page.locator(".plot svg.chart").count(),0)
  await shot("density-fallback")
})
await test("Numerical failure and recorded prefix limits",async()=>{
  await configure()
  await field("config.operationBudget").fill("2")
  await field('truth.trueMeanByBlock["survey-A"]').fill("1.5e154")
  await field("config.blocks[0].priorMeanGradeBelief.mean").fill("0")
  await field("config.blocks[0].hypotheses[0].variance").fill("1e-12")
  await field("config.blocks[0].hypotheses[1].variance").fill("1e12")
  await page.locator(".blocks button").nth(1).click()
  await click("Remove block")
  await click("Run experiment →")
  await has("Failure diagnostics")
  await expand("Simulation 1")
  await has("Last valid")
  await has("Common history ends at operation 1")
  await shot("failure")
  await click("Last")
  assert.equal(await cursor(),1)
  await page.getByRole("checkbox").check()
  await click("Last")
  assert.equal(await cursor(),2)
  await click("Hierarchical TS")
  assert.equal(await cursor(),1)
  await nav("Interpret")
  await has("cannot be assessed")
  await nav("Configure")
  await field("settings.replications").fill("15")
  await click("Run experiment →")
  await has("All 15 attempted simulations failed")
  obs.diagnostics=await page.locator("main section details:visible").count()
  assert.equal(await page.getByRole("heading",{name:"Paired simulations"}).count(),0)
  await shot("many-failures")
})
await test("Active computation pause, navigation, cancellation and runtime timing",async()=>{
  await configure()
  await field("settings.replications").fill("1000")
  await field("config.operationBudget").fill("200")
  await page.evaluate(()=>{
    window.slices=[]
    window.longTasks=[]
    new PerformanceObserver(entries=>window.longTasks.push(...entries.getEntries().map(e=>e.duration))).observe({type:"longtask"})
    const request=window.requestAnimationFrame
    window.requestAnimationFrame=cb=>request.call(window,t=>{
      const start=performance.now()
      cb(t)
      if(document.querySelector("progress"))window.slices.push(performance.now()-start)
    })
  })
  await click("Run experiment →")
  await has("Pause execution")
  await wait(800)
  await click("Pause execution")
  await has("Execution paused")
  const value=()=>page.locator("progress").getAttribute("value")
  const first=await value()
  await wait(300)
  assert.equal(first,await value())
  await click("Resume")
  await wait(350)
  await nav("Guide")
  await nav("Experiment")
  await has("Execution paused")
  assert.ok(Number(await value())>Number(first))
  await shot("paused")
  await click("Resume")
  await page.setViewportSize({width:390,height:844})
  await click("Cancel")
  await has("Cancelled")
  obs.timing=await page.evaluate(()=>{const times=window.slices.filter(t=>t>1).sort((a,b)=>a-b)
    return {n:times.length,median:times[Math.floor(times.length/2)],max:times.at(-1),longTasks:window.longTasks,heap:performance.memory?.usedJSHeapSize}})
  await shot("cancelled")
  await nav("Interpret")
  await has("cannot be assessed")
})
await test("Playback recording",async()=>{
  const videoContext=await context.browser().newContext({recordVideo:{dir:root,size:{width:1280,height:900}},viewport:{width:1280,height:900}})
  const videoPage=await videoContext.newPage()
  const video=videoPage.video()
  videoPage.on("requestfailed",r=>logs.events.push(["video request",r.url(),r.failure()]))
  videoPage.on("console",m=>{if(["error","warning"].includes(m.type()))logs.events.push([m.type(),m.text().slice(0,350),m.location().url])})
  videoPage.on("pageerror",e=>logs.events.push(["video exception",String(e)]))
  try{
    await videoPage.goto(base,{timeout:45000})
    await videoPage.getByText("Quick start →",{exact:true}).click()
    await videoPage.getByText("Recorded playback",{exact:true}).waitFor()
    await videoPage.getByText("Hierarchical TS",{exact:true}).first().click()
    await videoPage.getByLabel("Playback speed").selectOption("4")
    await videoPage.getByText("Play",{exact:true}).click()
    await wait(2900)
    await videoPage.getByText("Pause playback",{exact:true}).click()
    assert.ok(Number(await videoPage.getByLabel("Recorded operation").inputValue())>1)
  }finally{await videoContext.close();await video.saveAs(join(out,'before-playback.webm'))}
})
} finally {
  record()
  await context.close()
}
for(const event of logs.events) console.warn("Browser event",...event)
if(logs.scenarios.some(s=>s.assertions!=="passed")||logs.events.some(e=>e[0]!=="warning")) process.exitCode=1
