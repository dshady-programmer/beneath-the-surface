// Separate visual recordings so the frame sampler can check the actual rendered
// track width, native integer input and operation text in the same browser paint.
import {createRequire} from "node:module"
import {join} from "node:path"
import {writeFileSync} from "node:fs"
import assert from "node:assert/strict"
const root=process.env.BTS_AUDIT_HOME
const {chromium}=createRequire(join(root,"package.json"))("playwright")
const browser=await chromium.launch({channel:"chromium"})
const out="milestone6-audit/after-"
const log={errors:[],checks:[]}
async function film(name,test){
  const page=await browser.newPage({viewport:{width:1440,height:1000},recordVideo:{dir:root,size:{width:1440,height:1000}}})
  page.setDefaultTimeout(12000)
  const video=page.video()
  page.on("pageerror",e=>log.errors.push(String(e)))
  const button=name=>page.getByRole("button",{name,exact:true})
  const click=async name=>{await button(name).click();await page.mouse.move(0,0)}
  const wait=ms=>page.waitForTimeout(ms)
  const slider=page.getByLabel("Recorded operation")
  const cursor=async()=>Number(await slider.inputValue())
  const position=()=>page.locator(".timeline").evaluate(e=>parseFloat(e.style.getPropertyValue("--played")))
  const follow=page.getByLabel("Follow chosen block")
  const speed=page.getByLabel("Playback speed")
  try{
    await page.goto("http://127.0.0.1:5179/",{timeout:60000})
    await click("Configure experiment")
    await wait(650)
    await page.evaluate(()=>{
      window.framesSeen=[]
      const sample=()=>{
        const slider=document.querySelector('[aria-label="Recorded operation"]')
        const fill=document.querySelector(".timeline i")
        const progress=!!document.querySelector("progress")
        const status=document.querySelector(".transport [role=status]")?.innerText
        const operation=document.querySelector(".transport strong")?.innerText
        const chart=document.querySelector(".blockTitle h3")?.innerText
        const choice=document.querySelector(".decision p strong:last-child")?.innerText
        window.framesSeen.push({ms:performance.now(),position:fill?.getBoundingClientRect().width,
          progress,status,operation,cursor:slider?.value,chart,choice})
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await click("Run experiment →")
    await slider.waitFor()
    assert.equal(await cursor(),0)
    assert.equal(await page.locator(".replay .track i").first().evaluate(e=>e.style.width),"0%")
    assert.equal(await page.locator(".totals dd").first().innerText(),"0.00 g")
    await test({click,wait,page,cursor,position,follow,speed,slider})
    const frames=await page.evaluate(()=>window.framesSeen)
    writeFileSync(out+name+"-frames.json",JSON.stringify(frames))
    const active=frames.filter(f=>f.cursor!==undefined)
    assert.equal(frames.some(f=>f.progress),false)
    assert.equal(active[0].cursor,"0")
    assert.ok(active.every(f=>f.operation.startsWith("Operation "+f.cursor+" of ")))
    const smooth=active.filter((f,i)=>i && f.cursor===active[i-1].cursor && f.position>active[i-1].position)
    assert.ok(smooth.length>15)
    log.checks.push({name,frames:frames.length,movingWithoutNewRecord:smooth.length})
  }finally{
    await page.close()
    await video.saveAs(out+name+".webm")
  }
}
try{
  await film("start-timeline",async({click,wait,page,cursor,position,speed,slider})=>{
    await wait(3350)
    assert.ok(await cursor()>=1)
    await click("Pause playback")
    const held=await position()
    await wait(850)
    assert.equal(await position(),held)
    assert.notEqual(held,Math.floor(held))
    log.pausePosition=held
    await click("Play")
    const resumed=await position()
    assert.ok(resumed>=held && resumed-held<0.35)
    await wait(750)
    const beforeSpeed=await position()
    await speed.selectOption("2")
    const switched=await position()
    assert.ok(switched>=beforeSpeed && switched-beforeSpeed<0.5)
    await wait(2000)
    const delta=(await position())-switched
    assert.ok(delta>3.7 && delta<4.6)
    log.twoSecondsAtDouble=delta
    await click("Pause playback")
    await wait(400)
    await slider.click({position:{x:240,y:20}})
    const n=await cursor()
    assert.ok(n>10 && n<90)
    assert.equal(await position(),n)
    await wait(550)
    await click("Play")
    await wait(1500)
    await click("Pause playback")
    await slider.press("End")
    await click("Previous")
    await click("Play")
    await page.getByText("Experiment complete",{exact:true}).waitFor()
    assert.equal(await position(),100)
    assert.equal(await cursor(),100)
    await wait(550)
  })
  await film("manual-inspection",async({click,wait,page,cursor,follow,speed,slider})=>{
    await click("Greedy")
    await wait(2050)
    await page.locator(".tracks button").nth(1).click()
    await page.mouse.move(0,0)
    assert.equal(await follow.isChecked(),false)
    const pinned=async()=>assert.equal(await page.locator(".blockTitle h3").innerText(),"Block B")
    const start=await cursor()
    await wait(3400)
    await pinned()
    await click("Pause playback")
    const end=await cursor()
    const frames=await page.evaluate(()=>window.framesSeen)
    const rows=frames.filter(f=>Number(f.cursor)>start && Number(f.cursor)<=end)
    assert.ok(rows.length && rows.every(f=>f.chart==="Block B" && f.choice==="Block A"))
    log.pinnedSteps=[...new Set(rows.map(f=>f.cursor))]
    assert.ok(log.pinnedSteps.length>=3)
    await click("Random")
    await pinned()
    await slider.press("ArrowRight")
    await pinned()
    await click("Compare blocks")
    assert.equal(await follow.isChecked(),false)
    await follow.check()
    assert.equal(await page.locator(".plots>div").count(),2)
    await click("Show one block")
    await speed.selectOption("2")
    await click("Play")
    await wait(2450)
    await click("Pause playback")
    const displayed=await page.locator(".blockTitle h3").innerText()
    assert.equal(displayed,await page.locator(".decision p strong").last().innerText())
    await wait(650)
  })
  assert.deepEqual(log.errors,[])
}finally{
  console.log(log)
  writeFileSync(out+"motion.json",JSON.stringify(log,null,2))
  await browser.close()
}
