// Local editorial evidence. Use the isolated browser install, never the course bundle.
import assert from "node:assert/strict"
import {createRequire} from "node:module"
import {join} from "node:path"
import {mkdirSync,writeFileSync,readFileSync} from "node:fs"
const {chromium}=createRequire(join(process.env.BTS_AUDIT_HOME,"package.json"))("playwright")
const browser=await chromium.launch({channel:"chromium"})
const before=process.argv.includes("--before")
const dir=process.env.BTS_AUDIT_OUTPUT || "milestone6-audit/operations"
mkdirSync(dir,{recursive:true})
const prefix=join(dir,before?"before-":"after-")
const rows=[],errors=[],prompts=[]
try {
  const page=await browser.newPage({reducedMotion:"reduce",locale:"en-US"})
  page.setDefaultTimeout(25000)
  page.on("pageerror",error=>errors.push(String(error)))
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())})
  page.on("dialog",d=>d.accept())
  const click=name=>page.getByRole("button",{name,exact:true}).first().click()
  const field=id=>page.locator("[id="+JSON.stringify(id)+"]")
  const home=()=>page.goto("http://127.0.0.1:5179/")
  async function snap(label,selector) {
    if(!label.startsWith("hover"))await page.mouse.move(0,0)
    await page.waitForTimeout(120)
    const dimensions=await page.evaluate(()=>({
      overflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth),
      height:document.documentElement.scrollHeight,
      words:document.querySelector("main").innerText.trim().split(/\s+/).length
    }))
    if(!before)assert.doesNotMatch(await page.locator("main").textContent(),/\bloads?\b|\bochre\b/i)
    rows.push({label,...dimensions})
    assert.equal(dimensions.overflow,0,label)
    const path=prefix+label+".png"
    if(selector)await page.locator(selector).screenshot({path})
    else await page.screenshot({path,fullPage:true})
  }
  async function toggle(name,key="Enter"){
    const summary=page.locator("summary:visible").filter({hasText:name}).first()
    const open=()=>summary.evaluate(e=>e.parentElement.open)
    const wasOpen=await open()
    await summary.focus()
    await summary.press(key)
    assert.equal(await open(),!wasOpen)
    if(!wasOpen){
      const style=await summary.evaluate(e=>{
        const box=e.nextElementSibling
        return [box.getBoundingClientRect().left-e.getBoundingClientRect().left,getComputedStyle(box).backgroundColor,getComputedStyle(box).paddingLeft]
      })
      assert.ok(style[0]>0 && style[1]!=="rgba(0, 0, 0, 0)" && parseFloat(style[2])>0,name)
    }
  }
  async function execute(repeated=false){
    await click("Run experiment →")
    if(repeated)await page.getByRole("heading",{name:"Paired simulations"}).waitFor()
    else await click("Last")
    await click("Interpret")
    await page.locator(".results").waitFor()
  }
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:width===390?844:960})
    await home()
    await click("Sources and assumptions")
    await snap("about-"+width)
    if(!before){
      const h=await page.locator("article h2").allTextContents()
      assert.deepEqual(h,["Model assumptions","Limitations and further questions","Sources and references"])
      const about=await page.locator("article").innerText()
      assert.match(about,/I developed the research question/)
      assert.match(about,/All experiments use simulated grades/)
      assert.match(about,/AI assistance was used/)
    }
    const links=await page.locator("article a").evaluateAll(as=>as.map(a=>a.href))
    assert.equal(links.length,6)
    for(const link of links)assert.ok(readFileSync("SOURCES.md","utf8").includes(link))
    await home()
    await click("Configure experiment")
    await snap("configure-"+width)
    if(!before){
      assert.equal(await page.locator("main details[open],main details details").count(),0)
      await toggle("Tonnes per operation and capacity")
      const summary=page.locator(".planning summary").first()
      await summary.hover()
      await page.waitForTimeout(220)
      const layout=await summary.evaluate(s=>{
        const header=getComputedStyle(s), body=s.nextElementSibling
        return {inset:parseFloat(header.paddingRight), radius:parseFloat(header.borderRadius),
          gap:body.getBoundingClientRect().top-s.getBoundingClientRect().bottom,
          distinct:header.backgroundColor!==getComputedStyle(body).backgroundColor}
      })
      assert.ok(layout.inset>=10 && layout.radius===4 && layout.gap>=5 && layout.distinct)
      await snap("hover-"+width,".planning")
      await toggle("Random seed","Space")
      await snap("settings-"+width,".planning")
      await toggle("Tonnes per operation and capacity","Space")
      await toggle("Random seed")
      await toggle("How the two")
      await toggle("How observed grades")
      await toggle("How survey")
      await snap("priors-"+width,".inspector>div")
      await home()
      await click("Configure experiment")
    }
    await execute()
    await snap("interpret-"+width)
    await snap("explore-"+width,".results section:last-child")
    if(!before) {
      const final=page.locator(".results section:last-child")
      assert.equal(await final.locator("h2").innerText(),"Explore further")
      assert.match(await final.innerText(),/Repeating here preserves the seed.*Change the random seed.*More simulations/s)
    }
    if(!before){
      const prompt=page.locator(".results section:last-child p").first()
      assert.equal(await prompt.evaluate(e=>getComputedStyle(e).fontStyle),"normal")
      assert.equal(await prompt.evaluate(e=>getComputedStyle(e).fontSize===getComputedStyle(document.body).fontSize),true)
      await click("Repeat with the same settings")
      await click("Last")
      await toggle("How remaining operations")
      assert.match(await page.locator(".reserves").innerText(),/Operations · \d+ completed · \d+ remaining/)
      await snap("reserve-"+width,".reserves")
      await click("Interpret")
      await click("Customize this scenario")
      await field("settings.replications").fill("4")
      await execute(true)
      await toggle("How to read SD")
      await snap("uncertainty-"+width,".results section:nth-last-child(2)")
      await snap("repeated-"+width)
    }
    console.log("Checked",width)
  }
  if(!before){
    await page.setViewportSize({width:1440,height:960})
    const topics=["Block A","leave Block B","accuracy","twice as many","extra rock","oracle"]
    for(const [i,topic] of topics.entries()){
      await home()
      await click("Configure experiment")
      await page.getByLabel("Simulated scenario").selectOption(String(i))
      if(i%2)await field("settings.replications").fill("3")
      await execute(i%2===1)
      const prompt=await page.locator(".results section:last-child p").first().innerText()
      assert.ok(prompt.includes(topic),prompt)
      prompts.push(prompt)
      assert.equal(await page.locator("main details details").count(),0)
      await snap("preset-"+(i+1),".results section:last-child")
    }
    for(const singleBlock of [true,false]){
      await home()
      await click("Configure experiment")
      await page.getByLabel("Simulated scenario").selectOption("-1")
      await field("config.blocks[0].name").fill("West ridge")
      if(singleBlock)await field("config.blocks[0].reserveTonnes").fill("0")
      else await field("settings.replications").fill("4")
      await execute(!singleBlock)
      const prompt=await page.locator(".results section:last-child p").first().innerText()
      assert.ok(prompt.includes(singleBlock?"Block B":"West ridge"),prompt)
      prompts.push(prompt)
      await snap("custom-"+(singleBlock?"single":"repeated"),".results section:last-child")
    }
    assert.equal(new Set(prompts).size,8)
    await home()
    await click("Configure experiment")
    await field("config.blocks[0].observationVariance").fill("4")
    await page.locator(".blocks button").nth(1).click()
    await field("config.blocks[1].observationVariance").fill("100")
    const warning=page.locator(".panel .warning")
    assert.equal(await warning.count(),1)
    assert.match(await warning.innerText(),/Block A 15\.866%.*Block B 30\.854%/)
    await snap("warnings",".panel")
    await field("config.blocks[1].reserveTonnes").fill("")
    assert.ok(await page.locator(".panel .error").first().isVisible())
    assert.ok(await page.locator(".inspector .error").first().isVisible())
    console.log("Verified six presets, two custom contexts and visible warnings")
  }
  assert.deepEqual(errors,[])
} finally {
  writeFileSync(prefix+"observations.json",JSON.stringify({rows,errors,prompts},null,2))
  await browser.close()
}
