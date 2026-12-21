// Development-only Playwright verification after owner review. Load the isolated install explicitly.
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
import {names,fmt,weight,grams} from "../app/labels.ts"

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
const out=process.env.BTS_AUDIT_OUTPUT || "milestone6-audit"
mkdirSync(out,{recursive:true})
const logs={browser:context.browser()?.version(),playwright:external("playwright/package.json").version,
  scenarios:[],events:[],observations:{},states:[],dimensions:[],snapshots:[]}
const obs=logs.observations
const page=context.pages()[0]
page.setDefaultTimeout(18000)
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
const nav=async name=>{if(await button("Navigation menu").isVisible() && !(await page.locator("nav.stages").getByRole("button",{name,exact:true}).isVisible()))await click("Navigation menu"); await page.locator("header nav,nav.stages").getByRole("button",{name,exact:true}).click();await wait(60)}
const field=id=>page.locator("[id="+JSON.stringify(id)+"]")
const has=async s=>page.waitForFunction(s=>document.body.innerText.includes(s),s,{timeout:10000})
const text=()=>page.locator("body").innerText()
const open=async()=>{await page.goto(base);await button("Quick start →").waitFor()}
const configure=async()=>{await open();await click("Configure experiment")}
const quick=async()=>{await open();await click("Quick start →");await click("Run without prediction");await paused()}
const paused=async()=>{
  await page.locator(".replay").waitFor()
  if(await button("Pause playback").isVisible())await click("Pause playback")
  await has("Paused")
}
const expand=async name=>page.locator("summary:visible").filter({hasText:name}).first().click()
const record=()=>writeFileSync(join(out,"after-assertions.json"),JSON.stringify(logs,null,2))
async function shot(label,fullPage=true) {
  await wait(240)
  const dimensions=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
    overflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth),
    smallText:[...new Set([...document.querySelectorAll("main *,header *,footer *")].filter(e=>e.getClientRects().length&&
      [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<16).map(e=>e.tagName))],
    smallTargets:[...document.querySelectorAll("button,input,select,summary,textarea")].filter(e=>e.getClientRects().length&&
      (e.getBoundingClientRect().width<44||e.getBoundingClientRect().height<44)).map(e=>e.innerText||e.type)}))
  logs.dimensions.push({label,...dimensions})
  const path=join(out,"after-"+label+".png")
  await page.screenshot({path,fullPage})
  logs.snapshots.push(path)
  return dimensions
}
async function test(title,fn){
  if(process.env.CASE && !new RegExp(process.env.CASE).test(title))return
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
// Navigation already records the active run identity without exposing it as interface copy.
const id=async()=>page.evaluate(()=>history.state.experiment)
const cursor=()=>page.getByRole("slider",{name:"Recorded operation"}).inputValue().then(Number)
async function sample(label,loc,state) {
  const s=await loc.evaluate(el=>{
    const css=getComputedStyle(el)
    let node=el
    while(getComputedStyle(node).backgroundColor==="rgba(0, 0, 0, 0)")node=node.parentElement
    const bg=getComputedStyle(node).backgroundColor
    const lum=c=>c.match(/[0-9]+/g).slice(0,3).map(x=>Number(x)/255).reduce((n,x,i)=>
      n+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0)
    const [a,b]=[lum(css.color),lum(bg)].sort((a,b)=>a-b)
    return {fg:css.color,bg,ratio:+((b+.05)/(a+.05)).toFixed(2),outline:css.outline,
      pressed:el.getAttribute("aria-pressed"),disabled:el.matches(":disabled"),focus:el.matches(":focus-visible")}
  })
  logs.states.push({label,state,...s})
}
async function states(label,loc,selected=false) {
  await page.mouse.move(1,1);await wait(200)
  await sample(label,loc,selected?"selected":"default")
  await loc.hover();await wait(200)
  await sample(label,loc,selected?"selected hover":"hover")
  if(selected) await shot("hover-"+label,false)
  await page.mouse.down();await wait(200)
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
await test("Navigation, persistent header and browser history",async()=>{
  await open()
  // Verify the distinction between grade, contained grams and recovery before Quick start.
  await has("concentration of a valuable mineral or element")
  await has("does not model how much processing would recover")
  await shot("introduction")
  assert.match(await page.title(),/^Beneath the Surface/)
  assert.ok(await page.locator('link[rel="icon"]').evaluate(async link=>{
    const icon=new Image();icon.src=link.href;await icon.decode();return icon.naturalWidth>0
  }))
  assert.match(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollbarColor),/137, 81, 43/)
  const header=await page.locator("header").elementHandle()
  await page.keyboard.press("Tab")
  assert.equal(await page.evaluate(()=>document.activeElement.innerText),"Introduction")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await field("settings.seed").fill("314")
  for(const name of ["Execute","Interpret"]){
    assert.ok(await button(name).isDisabled())
    await sample(name,button(name),"disabled")
  }
  const dimensions=()=>page.locator("header").evaluate(e=>[e.offsetHeight,e.offsetWidth,getComputedStyle(e.querySelector("button[aria-current]")).font])
  const headerSize=await dimensions()
  for(const section of ["Guide","Mathematics","About","Introduction"]){
    await nav(section)
    assert.doesNotMatch(await page.locator("main").textContent(),/confidence interval|statistically significant/i)
    assert.ok(await header.evaluate(e=>e===document.querySelector("header")))
    assert.deepEqual(await dimensions(),headerSize)
    await shot(section.toLowerCase()+"-page",false)
    await nav("Experiment")
    assert.equal(await field("settings.seed").inputValue(),"314")
  }
  await click("Sources and assumptions")
  await has("About the project")
  await page.goBack()
  assert.equal(await field("settings.seed").inputValue(),"314")
  await page.goForward()
  await has("About the project")
  await nav("Experiment")
  assert.equal(await field("settings.seed").inputValue(),"314")
})
await test("Quick Start, optional prediction and replacement",async()=>{
  await open()
  await click("Quick start →")
  await shot("brief")
  assert.equal(await page.locator(".replay").count(),0)
  await click("Run without prediction")
  await paused()
  assert.equal(await cursor(),0)
  await shot("quick-start")
  await expand("Scenario and settings")
  await has("Seed 42")
  const first=await id()
  await expand("Work details")
  await has("400 extractions")
  await click("Maybe later")
  await nav("Interpret")
  await has("without a prediction")
  assert.equal(await page.locator("textarea").count(),0)
  await nav("Guide")
  await click("Quick start →")
  accept=false
  await click("Run without prediction")
  await nav("Experiment")
  await nav("Execute")
  assert.equal(await id(),first)
  accept=true
  await nav("Guide")
  await click("Quick start →")
  await click("Make a prediction")
  await page.getByLabel("Metric").selectOption("realizedReward")
  await page.getByLabel("Expected strategy").selectOption("greedy")
  await page.getByLabel("Confidence").fill("70")
  await page.locator("textarea").fill("Teaching example")
  await click("Record and run")
  await paused()
  assert.notEqual(await id(),first)
  await click("Customize this scenario")
  assert.equal(await field("settings.seed").inputValue(),"42")
})
await test("All six presets, direct execution and capacity stops",async()=>{
  await configure()
  obs.presets=[]
  for(const [i,p] of presets.entries()){
    await page.getByLabel("Simulated scenario").selectOption(String(i))
    await has("What to investigate")
    await page.mouse.move(0,0)
    await page.evaluate(()=>window.scrollTo(0,0))
    const controls=await page.locator(".scenarioActions>*").evaluateAll(els=>els.map(e=>[e.offsetTop,e.offsetHeight]))
    assert.ok(controls.every(([top,height])=>top===controls[0][0] && height===controls[0][1]))
    await shot("preset-"+(i+1),false)
    await expand("Full scenario briefing")
    await has("Maximum operations")
    assert.equal((await cells("Starting estimates and reserves")).length,p.blocks.length)
    assert.equal(await field("config.operationBudget").inputValue(),p.budget)
    await expand("Original scenario settings")
    assert.equal((await cells("Scenario inputs")).length,p.blocks.length)
    await click("Run experiment →")
    await paused()
    await click("Last")
    assert.equal(await cursor(),Number(p.budget))
    const reference=launch(defaults(i)).runner.run().replications[0].outcomes.random
    const stop={budget:"Operation limit reached",reserves:"No block has enough rock for another operation",both:"Operation limit reached and no further extraction possible"}
    assert.equal(await page.locator(".decision p").last().innerText().then(s=>s.split("Interpret results")[0].trim()),"Stopped · "+stop[reference.stopReason])
    await expand("Recorded values");await has(fmt(reference.pseudoRegret)+" g")
    obs.presets.push(p.name)
    await nav("Configure")
  }
})
await test("Custom edits, errors and focus across blocks, warnings and restore",async()=>{
  await configure()
  await page.getByLabel("Simulated scenario").selectOption("-1")
  await click("Customize scenario")
  await field("config.blocks[0].name").fill("North seam")
  await field("config.blocks[0].reserveTonnes").fill("1050")
  await page.locator(".blocks button").nth(1).click()
  await field("config.blocks[1].reserveTonnes").fill("2050")
  await has("3,100 tonnes")
  await has("30 possible operations")
  await has("3,000 tonnes in 30 operations")
  await has("100 tonnes cannot be extracted")
  await has("North seam (4 g/t)")
  await page.evaluate(()=>window.scrollTo(0,0))
  await shot("custom-capacity")
  await field("config.operationBudget").fill("10")
  await has("1,000 tonnes in 10 operations")
  await field("config.operationBudget").fill("100")
  await page.locator(".blocks button").first().click()
  await field("config.blocks[0].observationVariance").fill("")
  await page.locator(".blocks button").nth(1).click()
  assert.ok(await button("Run experiment →").isDisabled())
  await page.locator(".blocks .needsInput").first().scrollIntoViewIfNeeded()
  await sample("Ready",page.locator(".blocks .ready").first(),"valid")
  await sample("Incomplete",page.locator(".blocks .needsInput").first(),"invalid")
  assert.notEqual(logs.states.at(-1).fg,logs.states.at(-2).fg)
  await shot("invalid-unopened")
  await shot("readiness",false)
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
  await expand("Reveal or edit")
  await field('truth.trueMeanByBlock["survey-A"]').fill("0")

  await page.locator(".blocks button").nth(1).click()
  await field("config.blocks[1].reserveTonnes").fill("0")
  await has("fewer operations than the budget allows")
  await has("allows negative grades")
  assert.ok(!(await text()).includes("Signed grades"))
  await click("Run without prediction")
  await paused()
  await click("Last")
  await has("Stopped · No block has enough rock for another operation")
  await has("50 t left over after all possible operations")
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
await test("Prediction via Configure, confidence, evidence, reveal continuity and draft preservation",async()=>{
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
  assert.equal((await page.locator(".prediction").boundingBox()).x,(await page.locator("main").boundingBox()).x)
  await click("Record and run")
  await paused()
  await click("Last")
  await click("Interpret results →")
  await has("60% confidence")
  assert.equal(await page.locator("textarea").count(),0)
  assert.equal((await cells("Observed outcomes"))[0].length,3)
  await expand("How are these rewards calculated?")
  await has("500 − 300 = 200 g")
  await shot("interpret-rewards")
  await expand("How are these rewards calculated?")
  const old=obs.dialogs||0
  await nav("Execute")
  assert.equal(await cursor(),100)
  await nav("Interpret")
  await nav("Execute")
  await click("First")
  await button("Interpret").last().click()
  assert.equal(obs.dialogs||0,old)
  await page.goBack()
  assert.equal(await cursor(),0)
  await page.goForward()
  await has("60% confidence")
  await shot("interpret")
  await click("Customize this scenario")
  await field("settings.seed").fill("98")
  await click("Continue to prediction →")
  assert.equal(await page.getByLabel("Confidence").inputValue(),"")
  await click("Skip and run")
  await paused()
  await expand("Scenario and settings")
  await has("Seed 98")
  accept=false
  const count=obs.dialogs
  await nav("Interpret")
  await button("Interpret").last().click()
  assert.equal(obs.dialogs,count+2)
  accept=true
  await nav("Interpret")
  await nav("Execute")
  await nav("Interpret")
  assert.equal(obs.dialogs,count+3)
})
await test("Playback, all four campaigns against separate engine replay",async()=>{
  await quick()
  const ref=launch(defaults()).runner.run()
  await has("Before the first extraction")
  await expand("Recorded values")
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
      for(const selector of [".decision details",".plots>div>details"]){
        const el=page.locator(selector).first()
        if(!await el.evaluate(d=>d.open)) await el.locator("summary").click()
      }
      const body=await text()
      const ensure=value=>assert.ok(body.includes(value),key+" "+t+" missing "+value)
      ensure("chose "+chosen.name)
      ensure("Observed "+fmt(record.observedMeanGrade)+" g/t")
      ensure("≈ "+fmt(record.reward)+" g")
      assert.deepEqual((await cells("Cumulative values")).map(r=>r[1]),[step.state.cumulativeReward,step.evaluation.expectedAllocationReward,step.evaluation.oracleExpectedReward,step.evaluation.pseudoRegret,estimationError(step.state,ref.metadata.snapshot.truth)].map((v,i)=>fmt(v)+(i===4?" g/t":" g")))
      const feasible=await cells("Feasible blocks before extraction")
      const expected=[]
      for(const [i,b] of blocks.entries()){
        const count=step.state.blocks[i].extractionCount
        const reserve=await page.locator(".tracks button").nth(i).innerText()
        const remaining=b.extractionCapacity-count
        assert.ok(reserve.includes("Operations · "+count+" completed · "+remaining+" remaining"))
        assert.ok(reserve.includes(fmt(b.reserveTonnes-100*count)+" t left"))
        if(prior.blocks[i].extractionCount<b.extractionCapacity){
          expected.push([b.name+(b.id===chosen.id?" · chosen":""),key==="random"?"Equal":fmt(key==="greedy"?beliefMean(prior.blocks[i].currentMeanGradeBelief):record.decision.sampledMeans[b.id])])
        }
      }
      assert.deepEqual(feasible,expected)
      const moments=b=>[fmt(beliefMean(b)),fmt(beliefVariance(b)),fmt(Math.sqrt(beliefVariance(b)))]
      assert.deepEqual(await cells("Belief moments"),[["Before "+t,...moments(record.beliefBefore)],["After "+t,...moments(record.beliefAfter)]])
      if(key==="hierarchicalTS"){
        if(t===1){await has("increased uncertainty");await has("Its probability rose")}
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
      const selected=STRATEGIES.at(-1)
      const rows=await cells("Cumulative rewards (g)")
      assert.equal(rows.length,3)
      for(const [i,step] of ref.details[selected].transitions.slice(0,t).entries()){
        assert.deepEqual(rows[i+1].slice(1),[step.state.cumulativeReward,step.evaluation.expectedAllocationReward,step.evaluation.oracleExpectedReward].map(v=>fmt(v)))
      }
      await has("R and M track "+names[selected])
      for(const label of ["Realized reward (R)","Expected reward (M)","Oracle reward (O)"])await has(label)
      await expand("View numerical table")
      await expand("How are these rewards calculated?")
      await has("500 − 300 = 200 g")
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:960})
        await wait(250)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
        await page.locator(".evidence").screenshot({path:join(out,"after-rewards-"+width+".png")})
      }
      await expand("How are these rewards calculated?")
      await click("Regret")
      await has("expected grams forgone")
      await click("RMSE")
      await has("Root mean square error")
      await click("Beliefs")
    }
  }
  await click("First")
  await click("Next")
  const picked=ref.details.hierarchicalTS.transitions[0].operation.decision.chosenBlockId
  await page.locator(".tracks button").nth(picked.endsWith("A")?1:0).click()
  await has("Unchanged this step")
  const unchanged=await cells("Belief moments")
  assert.deepEqual(unchanged[0].slice(1),unchanged[1].slice(1))
  await shot("unchanged")
  await page.getByLabel("Follow chosen block").check()
  await has("Chosen at 1")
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
  assert.equal(obs.markers,0)
  assert.deepEqual(obs.axes[0].axis,obs.axes[1].axis)
  await click("Compare blocks")
  await page.getByLabel("Belief comparison").selectOption("prior")
  await shot("comparison")
  const axes=await page.locator(".chart").evaluateAll(svgs=>svgs.map(svg=>svg.textContent))
  assert.equal(axes.length,2)
  assert.equal(axes[0],axes[1])
  await has("Initial prior")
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
  await button("Pause playback").waitFor()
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
  await click("Rerun with the same settings")
  await paused()
  assert.notEqual(await id(),first)
  await speed.selectOption("4")
  await page.locator(".tracks").scrollIntoViewIfNeeded()
  await click("Play")
  await wait(400)
  await click("Pause playback")
})

await test("Reproduce added blocks from Execute and Interpret",async()=>{
  await configure()
  await expand("Random seed and reproducibility")
  await has("identical visible settings and seed")
  await click("+ Add block")
  await click("Run experiment →")
  let previous
  for(const action of ["Rerun with the same settings","Repeat with the same settings",null]){
    await paused()
    const current=await id()
    assert.ok(current && current!==previous)
    previous=current
    await expand("Scenario and settings")
    await has("Seed 42")
    assert.equal((await cells("Scenario inputs")).length,3)
    assert.equal(await page.getByText("Advanced reproduction details").count(),0)
    assert.ok(!(await text()).includes(current))
    await click("Last")
    await click("Interpret results →")
    const totals=await cells("Observed outcomes")
    if(action==="Rerun with the same settings"){
      obs.customTotals=totals
      await nav("Execute")
    }else assert.deepEqual(totals,obs.customTotals)
    if(action)await click(action)
  }
})
await test("Repeated statistics, same-seed replay, changes in seed and count",async()=>{
  await configure()
  const labels=["Realized reward","Expected reward","Pseudo-regret"]
  const metrics=["realizedReward","expectedAllocationReward","pseudoRegret"]
  const stats=(s,grade=false)=>[grade?fmt(s.mean):grams(s.mean),fmt(s.sampleSD),fmt(s.estimatedSE),String(s.count)]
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
      await click("Rerun with the same settings")
      await has("Paired simulations")
      assert.deepEqual(await read(),first)
      assert.notEqual(await id(),original)
    }
    if(seed===314) assert.notDeepEqual(await read(),first)
    for(const [j,label] of labels.entries()){
      await click(["Realized reward (R)","Expected reward (M)","Pseudo-regret"][j])
      await page.mouse.move(1,1)
      assert.deepEqual(await cells(label+" in grams"),STRATEGIES.map(k=>[names[k],...stats(ref.summaries[k][metrics[j]])]))
      if(j===1) await has("Oracle reward (O)")
      if(s===9 && seed===42 && j===1)await shot("repeated")
    }
    await expand("Allocation by block")
    assert.deepEqual(await cells("Mean allocation"),STRATEGIES.flatMap(k=>ref.summaries[k].allocations.map((a,i)=>
      [names[k],d.blocks[i].name,fmt(a.meanOperations),fmt(a.meanTonnes)])))
    await expand("Learning · final RMSE")
    assert.deepEqual(await cells("Final root mean square error"),STRATEGIES.map(k=>[names[k],...stats(ref.summaries[k].rmse,true)]))
    await page.getByRole("combobox",{name:/Reference/}).selectOption("standardTS")
    await page.getByRole("combobox",{name:/Candidate/}).selectOption("hierarchicalTS")
    const signed=x=>x===0?"0.00":(x>0?"+":"")+grams(x)
    const diff=compareStrategies(ref,"hierarchicalTS","standardTS")
    assert.deepEqual((await cells("Paired differences")).map(row=>row.slice(1)),
      [diff.realizedRewardDifference,diff.expectedRewardDifference,diff.regretReduction].map(d=>[signed(d.mean),fmt(d.sampleSD),fmt(d.estimatedSE)]))
    const performance=await cells("Performance comparison")
    for(const [j,key] of metrics.entries())assert.deepEqual(performance[j].slice(1,3),["standardTS","hierarchicalTS"].map(k=>grams(ref.summaries[k][key].mean)))
    const allocation=await cells("Allocation differences")
    assert.equal(allocation.length,d.blocks.length*3)
    assert.equal(allocation[2][3],signed(ref.summaries.hierarchicalTS.allocations[0].meanOperations-ref.summaries.standardTS.allocations[0].meanOperations)+" pp")
    await click("Swap strategies")
    assert.equal((await cells("Paired differences"))[0][1],signed(-diff.realizedRewardDifference.mean))
    await expand("How are these differences")
    if(s===9 && seed===42)await shot("strategy-comparison")
    await nav("Interpret")
    await expand("Comparing two strategies in Execute")
    await has("uncertainty in their mean difference")
    assert.doesNotMatch(await page.locator("main").textContent(),/confidence interval|statistically significant/i)
    const table=await cells("Observed outcomes")
    assert.deepEqual(table,STRATEGIES.map(k=>[names[k],grams(ref.summaries[k].realizedReward.mean),
      grams(ref.summaries[k].pseudoRegret.mean),fmt(ref.summaries[k].realizedReward.sampleSD),fmt(ref.summaries[k].realizedReward.estimatedSE),String(s)]))
    if(s===9)await shot("repeated-interpret")
    obs.repeated.push({s,seed})
    await nav("Configure")
  }
})
await test("Guide links, investigations, exercises, keyboard menu",async()=>{
  await open()
  await nav("Guide")
  await page.setViewportSize({width:1920,height:1080})
  await shot("guide-wide",false)
  const aside=page.locator(".manual aside")
  assert.equal((await aside.boundingBox()).x,(await page.locator("main").boundingBox()).x)
  assert.ok((await aside.boundingBox()).width>350)
  assert.equal(await aside.evaluate(e=>getComputedStyle(e).scrollbarWidth),"thin")
  await page.setViewportSize({width:1440,height:960})
  await shot("guide",false)
  await page.locator("aside summary").first().press("Enter")
  await page.locator("aside").getByText("Your first experiment").press("Enter")
  assert.equal(await page.evaluate(()=>document.activeElement.id),"topic0-0")
  assert.equal(await page.locator("article.manual section").count(),12)
  assert.ok(await page.locator("article.manual img").evaluateAll(imgs=>imgs.length===2&&imgs.every(i=>i.complete && i.naturalWidth>0)))
  for(const p of presets) {
    await click("Investigate "+p.name)
    assert.equal(await page.locator(".brief h1").innerText(),p.name)
    assert.equal(await page.locator(".replay").count(),0)
    await nav("Guide")
  }
  await click("Open Mathematics")
  await page.getByLabel(/Illustrative observation/).press("ArrowLeft")
  await has("1.9 g/t")
  await click("Use 2 g/t")
  await has("0.233092379")
  for(const [name,sum] of [["3.8, 4.5, 3.2",3.53],["3.8, 5, 3",3.24],["2.3, 4.7, 3.2",.22]]){
    await click(name)
    await has(fmt(Math.sqrt(sum/3)))
  }
  await page.setViewportSize({width:390,height:844})
  await click("Navigation menu")
  await shot("mobile-menu",false)
  await page.keyboard.press("Tab")
  await page.keyboard.press("Escape")
  assert.ok(await button("Navigation menu").evaluate(e=>document.activeElement===e))
  await nav("Guide")
  assert.equal(await button("Navigation menu").getAttribute("aria-expanded"),"false")
  await shot("guide-mobile",false)
  await expand("Guide contents")
  await shot("mobile-contents",false)
  await page.locator(".mobileContents").getByText("Reading the simulation workspace").click()
  assert.equal(await page.evaluate(()=>document.activeElement.id),"chapter5")
  await shot("mobile-walkthrough",false)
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
  await shot("field-focus",false)
  await states("select",page.getByLabel("Simulated scenario"))
  await states("checkbox",page.getByRole("checkbox"))
  obs.checkLabel=await page.getByRole("checkbox").evaluate(e=>{
    const {width,height}=e.labels[0].getBoundingClientRect()
    return {width,height}
  })
  await shot("keyboard-focus",false)
  await page.emulateMedia({reducedMotion:"reduce"})
  await click("Run experiment →")
  await paused()
  await states("strategy",button("Random"),true)
  await states("follow",page.getByLabel("Follow chosen block"),true)
  await states("reserve",page.locator(".tracks button").first(),true)
  await states("metric",button("Beliefs"),true)
  await states("timeline",page.getByRole("slider",{name:"Recorded operation"}))
  await nav("Configure")
  await field("settings.replications").fill("3")
  await click("Run experiment →")
  await has("Paired simulations")
  await states("repeated",button("Realized reward (R)"),true)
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
  await click("Run without prediction")
  await paused()
  await click("Next")
  await click("Hierarchical TS")
  obs.layouts=[]
  for(const width of [390,720,1024,1440]){
    await page.setViewportSize({width,height:width===390?844:960})
    const dims=await shot("playback-"+width)
    obs.layouts.push(await page.evaluate(()=>({
      width:innerWidth,decisionY:document.querySelector(".decision").offsetTop,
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
  assert.match(await page.locator(".scroll:visible").first().evaluate(e=>getComputedStyle(e).scrollbarColor),/137, 81, 43/)
  await click("Swap strategies")
  await page.locator(".compare").scrollIntoViewIfNeeded()
  await shot("strategy-mobile",false)
  const scroll=page.locator(".scroll:visible").first()
  await scroll.focus()
  await page.keyboard.press("End")
  await page.keyboard.press("ArrowRight")
  await wait(240)
  obs.mobileScroll=await scroll.evaluate(e=>[e.clientWidth,e.scrollWidth,e.scrollLeft])
  for(const p of ["Guide","Mathematics","About"]){
    await nav(p)
    assert.equal((await shot(p.toLowerCase()+"-390",false)).overflow,0)
  }
})
await test("Native Chromium tab zoom via isolated extension",async()=>{
  await page.emulateMedia({reducedMotion:"reduce"})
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
    const path=join(out,"after-native-plot-200.png")
    writeFileSync(path,Buffer.from(snap.data,"base64"))
    logs.snapshots.push(path)
    await cdp.detach()
    await nav("Configure")
    assert.equal((await shot("native-configure-200",false)).overflow,0)
  }finally{await zoom(1)}
})
await test("Narrow keyboard journey and confirmation safeguards",async()=>{
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({reducedMotion:"reduce"})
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
  assert.equal(await page.getByLabel("Simulated scenario").inputValue(),"1")
  await tabTo(button("Run experiment →"))
  await page.keyboard.press("Space")
  await paused()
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
  await has("without a prediction")
  obs.bottomInterpretAsked=obs.dialogs>beforeDialogs
  await click("Customize this scenario")
  await field("settings.seed").fill("314")
  await nav("Execute")
  accept=false
  await click("Copy settings to draft")
  await nav("Configure")
  assert.equal(await field("settings.seed").inputValue(),"314")
})
await test("Rock remaining scrolls with the Guide scrollbar",async()=>{
  await configure()
  for(let i=2;i<7;i++)await click("+ Add block")
  await click("Run experiment →")
  await paused()
  const tracks=page.locator(".replay .tracks")
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900})
    assert.equal(await tracks.evaluate(e=>getComputedStyle(e).scrollbarWidth),"thin")
    await tracks.locator("button").first().focus()
    await tracks.locator("button").last().focus()
    assert.ok(await tracks.evaluate(e=>e.scrollTop>0))
    await tracks.screenshot({path:join(out,"after-rock-"+width+".png")})
  }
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
  await paused()
  await click("Hierarchical TS")
  await has("A peak is too narrow to draw reliably at this scale.")
  assert.equal((await cells("Belief moments")).length,2)
  assert.equal(await page.locator(".plot svg.chart").count(),0)
  await shot("density-fallback")
})
await test("Numerical failure and recorded prefix limits",async()=>{
  await configure()
  await field("config.operationBudget").fill("2")
  await expand("Reveal or edit")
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
  await page.getByLabel(/Inspect individual/).check()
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
  assert.equal(obs.diagnostics,5)
  await page.getByRole("button",{name:/Show more failures/}).click()
  assert.equal(await page.locator("main section details:visible").count(),15)
  await shot("many-failures")
})
await test("Reading widths, Execute heading, settings and resumed results",async()=>{
  const heading=()=>page.locator("main h1:visible").first().evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight])
  const edges=e=>[e.getBoundingClientRect().left,e.getBoundingClientRect().right]
  for(const width of [1920,390]){
    await page.setViewportSize({width,height:width===390?844:1080})
    await configure()
    const standard=await heading()
    await quick()
    assert.deepEqual(await heading(),standard)
    await shot("execute-title-"+width,false)
    await expand("Scenario and settings")
    await has("Reliability hypotheses")
    assert.match((await cells("Scenario inputs"))[0].at(-1),/weight .+, variance /)
    assert.ok(!(await text()).includes(await id()))
    assert.equal(await page.getByText("Advanced reproduction details").count(),0)
    await click("Last")
    await click("Interpret results →")
    const main=await page.locator("main").boundingBox()
    const results=await page.locator(".results").boundingBox()
    assert.equal(results.x,main.x)
    assert.deepEqual(await page.locator(".results section p").first().evaluate(edges),await page.locator(".results").evaluate(edges))
    if(width>1000)assert.ok(results.width>850 && results.width<main.width)
    await shot("results-width-"+width,false)
    for(const name of ["About","Mathematics"]){
      await nav(name)
      const article=page.locator("article.reading")
      const box=await article.boundingBox()
      assert.ok(Math.abs(box.x-main.x-(main.width-box.width)/2)<1)
      if(width>1000)assert.ok(box.width>850 && box.width<main.width)
      if(name==="Mathematics"){
        const prose=await article.locator("p").first().evaluate(edges)
        const formulas=article.locator(".formula")
        assert.equal(await formulas.count(),6)
        for(const formula of await formulas.all())assert.deepEqual(await formula.evaluate(edges),prose)
      }
      assert.equal((await shot(name+"-width-"+width,false)).overflow,0)
    }
    await nav("Guide")
    for(const [i,fig] of (await page.locator(".manual figure").all()).entries()){
      const prose=await fig.evaluate(e=>[e.previousElementSibling.getBoundingClientRect().left,e.previousElementSibling.getBoundingClientRect().right])
      for(const selector of ["figcaption",".excerpt"])assert.deepEqual(await fig.locator(selector).evaluate(edges),prose)
      if(width>1000)assert.deepEqual(await fig.locator("img").evaluate(edges),prose)
      await fig.screenshot({path:join(out,"after-guide-figure-"+i+"-"+width+".png")})
    }
  }
  await page.setViewportSize({width:1440,height:960})
  await configure()
  await field("settings.replications").fill("100")
  await click("Run experiment →")
  await page.waitForFunction(()=>/[1-9]\d* of 100 simulations completed/.test(document.body.innerText))
  await has("Computing")
  assert.ok(await page.locator("progress").isVisible())
  await shot("running-count",false)
  await click("Pause execution")
  await has("Execution paused")
  const count=()=>page.locator("main [role=status]:visible").first().innerText()
  const frozen=await count()
  assert.match(frozen,/[1-9]\d* of 100 simulations completed/)
  await wait(250)
  assert.equal(await count(),frozen)
  await click("Resume")
  await has("Paired simulations")
  await expand("Executed settings")
  await has("Reliability hypotheses")
  assert.ok(!(await text()).includes(await id()))
  const summaries=async()=>{
    const tables=[]
    for(const [label,table] of [["Realized reward (R)","Realized reward"],["Expected reward (M)","Expected reward"],["Pseudo-regret","Pseudo-regret"]]){
      await click(label)
      tables.push(await cells(table+" in grams"))
    }
    return tables
  }
  const resumed=await summaries()
  await click("Rerun with the same settings")
  await has("Paired simulations")
  assert.deepEqual(await summaries(),resumed)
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
await test("Stable transport across digit boundaries and narrow layouts",async()=>{
  await quick()
  obs.transport=[]
  for(const width of [1440,1024,720,390,320]){
    await page.setViewportSize({width,height:900})
    const points=await page.evaluate(async()=>{
      const input=document.querySelector('[aria-label="Recorded operation"]')
      const rows=[]
      for(const n of [0,1,9,10,11,98,99,100]){
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,String(n))
        input.dispatchEvent(new Event("input",{bubbles:true}))
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        const measure=s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.x,b.width]}
        rows.push({n,operation:document.querySelector(".transport strong").innerText,
          bounds:[...measure(".controls"),...measure(".timeline"),...measure(".controls .primary")]})
      }
      return rows
    })
    for(const row of points){
      assert.equal(row.operation,"Operation "+row.n+" of 100")
      assert.deepEqual(row.bounds,points[0].bounds)
    }
    obs.transport.push({width,bounds:points[0].bounds})
    assert.equal((await shot("end-"+width,false)).overflow,0)
  }
})
await test("Slow frame preparation, cancellation, navigation and no autoplay on return",async()=>{
  await configure()
  // Delay browser scheduling, leaving simulation functions unmodified.
  await page.evaluate(()=>{
    const request=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>request(t=>setTimeout(()=>fn(t),1800))
  })
  await click("Run experiment →")
  await wait(370)
  assert.ok((await text()).includes("Preparing experiment"))
  assert.equal(await cursor(),0)
  assert.equal(await page.locator("progress").count(),0)
  await shot("preparing",false)
  await button("Cancel").evaluate(el=>el.click())
  await wait(70)
  assert.ok((await text()).includes("Cancelled"))
  await wait(700)
  assert.equal(await page.locator(".replay").count(),0)
  await configure()
  await click("Run experiment →")
  await nav("Guide")
  await nav("Experiment")
  await wait(1500)
  assert.equal(await cursor(),0)
  if(await button("Resume preparation").isVisible())await click("Resume preparation")
  await has("Paused")
  await wait(1200)
  assert.equal(await cursor(),0)
})
await test("Summary of runtime events",async()=>{
  assert.equal(logs.events.length,0)
})
} finally {
  record()
  await context.close()
}
for(const event of logs.events) console.warn("Browser event",...event)
if(logs.scenarios.some(s=>s.assertions!=="passed")||logs.events.some(e=>e[0]!=="warning" && !String(e[2]).endsWith("/favicon.ico"))) process.exitCode=1
