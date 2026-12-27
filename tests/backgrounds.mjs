import {chromium,expect} from "@playwright/test"
import {mkdirSync} from "node:fs"
mkdirSync(".cache",{recursive:true})
const url=process.env.BASE_URL||"http://127.0.0.1:4180/"
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",args:["--enable-unsafe-swiftshader"]})
const errors=[]
try{
  const p=await browser.newPage({viewport:{width:1366,height:820},reducedMotion:"no-preference"})
  p.on("pageerror",err=>errors.push(err.message))
  p.on("response",r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  const v=p.locator("video")
  const click=name=>p.getByRole("button",{name,exact:true}).click()
  async function moving(name){
    await expect(v).toHaveCount(1)
    expect((await v.getAttribute("src")).split("?")[0]).toBe("./media/"+name+".mp4")
    await p.waitForFunction(()=>{const m=document.querySelector("video");return m&&!m.paused&&m.currentTime>.25&&m.videoWidth>0&&m.muted&&m.loop})
    const start=await v.evaluate(m=>m.currentTime)
    await p.waitForFunction(t=>document.querySelector("video").currentTime!==t,start)
    console.log(name,await v.evaluate(m=>[m.duration,m.videoWidth,m.videoHeight,m.currentTime]))
  }
  const snap=name=>p.screenshot({path:".cache/video-"+name+".jpg",quality:80})
  for(const name of ["orbit-rise","tidal-flow"]){
    const r=await p.request.get(url+"media/"+name+".mp4",{headers:{Range:"bytes=0-1"}})
    expect(r.status()).toBe(206)
    expect((await r.body()).length).toBe(2)
    expect((await p.request.head(url+"media/"+name+".jpg")).status()).toBe(200)
  }
  await p.addInitScript(()=>localStorage.setItem("orbit.background.paused","true"))
  await p.goto(url)
  await moving("orbit-rise")
  await p.waitForSelector(".sky canvas")
  await p.waitForTimeout(1800)
  await snap("intro")
  await expect(p.getByRole("button",{name:/background video/i})).toHaveCount(0)
  await click("Enter Dashboard")
  await p.waitForSelector(".chart canvas")
  await moving("tidal-flow")
  await snap("overview")
  const handle=await v.elementHandle()
  for(const route of ["trends","watchlist","next","map","world","compare","record","dashboard"]){
    await p.locator('nav a[href="#'+route+'"]').click()
    await expect(p.getByRole("button",{name:/background video/i})).toHaveCount(0)
    await moving("tidal-flow")
    expect(await handle.evaluate(m=>m===document.querySelector("video"))).toBeTruthy()
    if(route==="world")await snap("world")
  }
  await p.setViewportSize({width:390,height:844})
  await snap("phone-dashboard")
  await click("MarketVerse home")
  await moving("orbit-rise")
  await p.waitForTimeout(1500)
  await snap("phone")
  await p.emulateMedia({reducedMotion:"reduce"})
  await expect(v).toHaveJSProperty("paused",true)
  await click("Skip intro")
  await expect(v).toHaveJSProperty("paused",true)
  await p.emulateMedia({reducedMotion:"no-preference"})
  await moving("tidal-flow")
  expect(errors).toEqual([])
  console.log("Passed background checks")
}finally{await browser.close()}
