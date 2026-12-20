// Capture the actual controls for the on-page manual, outside the submitted app.
import {createRequire} from "node:module"
import {join} from "node:path"
import {writeFileSync} from "node:fs"
const root=process.env.BTS_AUDIT_HOME
const {chromium}=createRequire(join(root,"package.json"))("playwright")
const browser=await chromium.launch({channel:"chromium"})
try{
  const page=await browser.newPage({viewport:{width:1280,height:960},reducedMotion:"reduce"})
  page.on("pageerror",e=>console.error(e))
  await page.goto("http://127.0.0.1:5179/")
  for(const name of ["Quick start →","Run without prediction","Hierarchical TS","Next"])
    await page.getByRole("button",{name,exact:true}).click({timeout:12000})
  await page.waitForTimeout(450)
  for(const [selector,file] of [[".transport","manual-timeline"],[".plots figure","manual-density"]]){
    const data=await page.locator(selector).screenshot({type:"png"})
    writeFileSync("app/"+file+".png",data)
  }
  await page.screenshot({path:"milestone6-audit/after-workspace.png",fullPage:true})
}finally{await browser.close()}
