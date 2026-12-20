// Local Windows development audit. No automation libraries or user profile.
import { spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import assert from "node:assert/strict"
const out="milestone6-audit"
mkdirSync(out,{recursive:true})
const chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",
 ["--headless=new","--no-first-run","--disable-background-networking","--disable-extensions",
 "--remote-debugging-pipe","--user-data-dir="+mkdtempSync(join(tmpdir(),"surface-audit-")),"about:blank"],
 {stdio:["ignore","ignore","ignore","pipe","pipe"],windowsHide:true})
const pending=new Map()
let serial=0, sessionId, buffer=""
const errors=[]
chrome.stdio[4].setEncoding("utf8")
chrome.stdio[4].on("data",part=>{
  const messages=(buffer+part).split("\0")
  buffer=messages.pop()
  for(const raw of messages){
    const m=JSON.parse(raw)
    if(m.method==="Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description)
    if(m.method==="Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog",{accept:true})
    pending.get(m.id)?.(m)
    pending.delete(m.id)
  }
})
function send(method,params={},session=sessionId) {
  const id=++serial
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error("Timed out "+method)),30000)
    pending.set(id,m=>{ clearTimeout(timeout);m.error?reject(new Error(m.error.message)):resolve(m.result) })
    chrome.stdio[3].write(JSON.stringify({id,sessionId:session,method,params})+"\0")
  })
}
async function evaluate(expression) {
  const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true})
  if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description||expression)
  return r.result.value
}
async function waitFor(condition) {
  for(let i=0;i<160;i++){
    if(await evaluate(condition)) return
    await sleep(100)
  }
  throw Error("Timeout "+condition)
}
const click=async text=>{
  await evaluate(`[...document.querySelectorAll('button,summary')].find(b=>b.getClientRects().length&&b.innerText.trim()===${JSON.stringify(text)}).click()`)
  await sleep(100)
}
async function field(id,value){
  await evaluate(`(()=>{const input=document.getElementById(${JSON.stringify(id)})
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(String(value))})
    input.dispatchEvent(new Event("input",{bubbles:true}))})()`)
  await sleep(80)
}
const size=async(width,height=1000,mobile=false)=>{
  await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1})
  await sleep(200)
}
async function shot(name) {
  await evaluate("window.scrollTo(0,0)")
  await sleep(250)
  const [width,height,overflow]=await evaluate("[innerWidth,document.documentElement.scrollHeight,document.documentElement.scrollWidth-innerWidth]")
  console.log(name,width,height,"overflow",overflow)
  const {data}=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1}})
  writeFileSync(join(out,name+".png"),Buffer.from(data,"base64"))
  assert.ok(overflow<=0)
}
const includes=text=>waitFor("document.body.innerText.includes("+JSON.stringify(text)+")")
try {
  console.log((await send("Browser.getVersion")).product)
  const {targetId}=await send("Target.createTarget",{url:"about:blank"})
  sessionId=(await send("Target.attachToTarget",{targetId,flatten:true})).sessionId
  await send("Runtime.enable")
  await send("Page.enable")
  await size(1440)
  await send("Page.navigate",{url:"http://127.0.0.1:5179/"})
  await includes("Quick start")
  await shot("introduction")
  await size(390,844,true)
  await shot("mobile-introduction")
  await click("Configure experiment")
  await evaluate("document.querySelector('main input[type=checkbox]').click()")
  await includes("Effective Normal variance · 0.109")
  await evaluate("document.querySelector('main input[type=checkbox]').click()")
  await shot("mobile-configure")
  await size(1440)
  await shot("configure")
  await field("config.blocks[0].hypotheses[0].weight","1")
  await field("config.blocks[0].hypotheses[1].weight","0")
  await includes("One active hypothesis")
  await field("config.blocks[0].hypotheses[1].weight","1e-300")
  await field("config.blocks[0].hypotheses[0].variance","1e-12")
  await includes("cannot resolve every component")
  await click("Restore original defaults")
  await field("config.blocks[0].observationVariance","")
  await includes("Incomplete")
  await click("Review first error")
  assert.equal(await evaluate("document.activeElement.id"),"config.blocks[0].observationVariance")
  await field("config.blocks[0].observationVariance","1")
  await click("Introduction")
  await click("Quick start →")
  await includes("Recorded playback")
  await includes("Operation 0 of 100")
  await click("Next")
  await click("Hierarchical TS")
  await evaluate("document.querySelector('main .plot summary').click()")
  await includes("Mean grade (g/t)")
  assert.ok(await evaluate("document.querySelectorAll('main .plot tbody tr').length===401"))
  await evaluate("document.querySelector('main .plot summary').click()")
  await includes("Operation 1 of 100")
  await click("Play")
  await click("Next")
  await sleep(1050)
  await includes("Operation 2 of 100")
  await shot("single")
  await size(390,844,true)
  await shot("mobile-single")
  await size(1440)
  await click("Play")
  await click("Guide")
  await sleep(1100)
  await shot("guide")
  await click("Mathematics")
  await shot("mathematics")
  await click("Experiment")
  await includes("Operation 2 of 100")
  await click("Outcomes")
  await includes("Cumulative outcomes")
  await click("Regret")
  await includes("Allocation pseudo-regret")
  await click("RMSE")
  await includes("Root mean square error")
  await click("Last")
  await includes("Operation 100 of 100")
  await click("First")
  await includes("Operation 0 of 100")
  await click("Configure")
  await field("settings.replications",30)
  await click("Continue to prediction →")
  await shot("predict")
  await evaluate(`(()=>{
    const [metric,strategy]=document.querySelectorAll("main .reading select")
    for(const [input,value] of [[metric,"realizedReward"],[strategy,"greedy"]]){
      input.value=value
      input.dispatchEvent(new Event("change",{bubbles:true}))
    }
    for(const [tag,value] of [["input","65"],["textarea","Test prediction for UI verification"]]){
      const input=document.querySelector("main .reading "+tag)
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),"value").set.call(input,value)
      input.dispatchEvent(new Event("input",{bubbles:true}))
    }
  })()`)
  await sleep(140)
  await evaluate(`(()=>{
    const original=requestAnimationFrame
    window.auditTimes=[]
    window.requestAnimationFrame=cb=>original(t=>{
      const start=performance.now()
      cb(t)
      const duration=performance.now()-start
      queueMicrotask(()=>{
        const h=document.body.offsetHeight
        window.auditTimes.push([duration,performance.now()-start-duration,h])
      })
    })
  })()`)
  await click("Record and run")
  await includes("Paired simulations")
  await shot("repeated")
  console.log("Integrated frame timing [callback ms, following microtasks + forced layout ms, height]",
    await evaluate("window.auditTimes.slice(-4)"))
  await click("Expected allocation reward (g)")
  await includes("Oracle expected")
  await click("Pseudo-regret (g)")
  await click("Realized reward (g)")
  await size(390,844,true)
  await shot("mobile-repeated")
  await size(720,500)
  await shot("narrow-reflow")
  await size(1440)
  await evaluate("document.documentElement.style.zoom='200%'")
  await sleep(260)
  console.log("CSS zoom reflow",await evaluate("[innerWidth,document.documentElement.scrollWidth]"))
  await shot("zoom-200")
  await evaluate("document.documentElement.style.zoom=''")
  await size(1440)
  await click("Interpret")
  await includes("Test prediction for UI verification")
  await shot("interpret")
  await click("Configure")
  await field("settings.replications",1)
  await field("config.operationBudget",2)
  await field('truth.trueMeanByBlock["survey-A"]',"1.5e154")
  await field("config.blocks[0].priorMeanGradeBelief.mean",0)
  await field("config.blocks[0].hypotheses[0].variance","1e-12")
  await field("config.blocks[0].hypotheses[1].variance","1e12")
  await evaluate("document.querySelectorAll('.blocks button')[1].click()")
  await sleep(120)
  await click("Remove block")
  await click("Run experiment →")
  await includes("Failure diagnostics")
  await evaluate("document.querySelector('main section details').open=true")
  await shot("failure")
  await click("Configure")
  await click("Restore original defaults")
  await field("settings.replications",1000)
  await field("config.operationBudget",200)
  await click("Run experiment →")
  await includes("Pause execution")
  const pauseStart=performance.now()
  await click("Pause execution")
  await includes("Execution paused")
  console.log("Pause latency incl 100ms test wait",performance.now()-pauseStart)
  const paused=await evaluate("document.body.innerText")
  await sleep(250)
  assert.equal(await evaluate("document.body.innerText"),paused)
  await click("Resume")
  await size(390,844,true)
  await click("Cancel")
  await includes("Cancelled")
  await shot("cancelled")
  await click("Configure")
  await click("Restore original defaults")
  await field("config.blocks[0].name","LongUnbrokenBlockName".repeat(8))
  for(let i=2;i<10;i++) await click("+ Add hypothesis")
  for(let i=2;i<20;i++) await click("+ Add block")
  await includes("20 of 20 blocks ready")
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth"))
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
  assert.ok(await evaluate("matchMedia('(prefers-reduced-motion:reduce)').matches"))
  await evaluate("document.querySelector('main').focus()")
  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9})
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9})
  assert.equal(await evaluate("document.activeElement.innerText"),"Configure")
  await size(1440)
  console.log("Long fields, reduced motion, keyboard and pause/cancel passed")
  for(const fixture of [[5,3,200,100,30],[20,10,500,500,20],[10,3,10000,10,10]]){
    const measured=await evaluate("("+benchmark.toString()+")("+JSON.stringify(fixture)+")")
    console.log(JSON.stringify(measured))
    assert.equal(measured.status,"complete")
  }
  await evaluate("("+strictAudit.toString()+")()")
  await includes("Quick start")
  await click("Quick start →")
  await includes("Recorded playback")
  await click("Play")
  await evaluate("window.auditRoot.unmount()")
  await sleep(1050)
  assert.equal(await evaluate("document.querySelectorAll('main').length"),1)
  assert.equal(await evaluate("document.querySelector('main').getClientRects().length"),0)
  console.log("StrictMode commits and component render durations",await evaluate("window.renderSamples"))
  assert.deepEqual(errors,[])
} catch(e) {
  console.error(e,errors,await evaluate("document.body.innerText.slice(0,900)").catch(()=>null))
  process.exitCode=1
} finally {
  const closed=new Promise(resolve=>chrome.once("exit",resolve))
  chrome.kill()
  await closed
  console.log("Chrome exited")
}

// Measure the real browser engine and scheduler in isolation from React paint.
// Browser automation loads the served modules only in this development test.
async function benchmark([B,K,C,T,S]){
  const {blockDraft,defaults,launch}=await import("/app/scenarios.ts")
  const {computeSlice}=await import("/app/timing.ts")
  const d=defaults()
  d.seed="20261216"
  d.budget=String(T)
  d.replications=String(S)
  d.blocks=Array.from({length:B},(_,i)=>{
    const b=blockDraft("b"+i,"Block "+i,2+i%4,3,1,C)
    b.variance="1"
    b.hypotheses=Array.from({length:K},(_,j)=>({id:"h"+i+"-"+j,name:"Scale "+j,weight:String(1/K),variance:String((j+1)/10)}))
    return b
  })
  const begin=performance.now()
  const {runner}=launch(d)
  const durations=[]
  let generation=0,execution=0,finalCall=0
  const proxy={get progress(){return runner.progress},advance(n,work){
    const before=runner.progress
    const start=performance.now()
    runner.advance(n,work)
    const elapsed=performance.now()-start
    const after=runner.progress
    if(after.status!=="running") finalCall=elapsed
    else if(before.operations===after.operations) generation+=elapsed
    else execution+=elapsed
  }}
  while(runner.progress.status==="running"){
    await new Promise(requestAnimationFrame)
    const start=performance.now()
    computeSlice(proxy)
    durations.push(performance.now()-start)
  }
  durations.sort((a,b)=>a-b)
  return {B,K,C,T,S,status:runner.progress.status,wall:performance.now()-begin,median:durations[Math.floor(durations.length/2)],
    longest:durations.at(-1),frames:durations.length,generation,execution,finalCall,heapMiB:performance.memory?.usedJSHeapSize/1048576}
}

async function strictAudit(){
  // Use the exact dependency URLs served by Vite so hooks share one React.
  const entry=await (await fetch("/dev/main.tsx")).text()
  const app=await (await fetch("/app/App.tsx")).text()
  const reactPath=app.match(/"([^"]+\/react\.js[^"]*)"/)[1]
  const domPath=entry.match(/"([^"]+\/react-dom_client\.js[^"]*)"/)[1]
  const React=(await import(reactPath)).default
  const {createRoot}=(await import(domPath)).default
  const App=(await import("/app/App.tsx")).default
  document.getElementById("root").hidden=true
  const host=document.createElement("div")
  document.body.appendChild(host)
  window.renderSamples=[]
  window.auditRoot=createRoot(host)
  window.auditRoot.render(React.createElement(React.StrictMode,null,
    React.createElement(React.Profiler,{id:"lab",onRender:(_,phase,ms)=>window.renderSamples.push([phase,ms])},
      React.createElement(App))))
}
