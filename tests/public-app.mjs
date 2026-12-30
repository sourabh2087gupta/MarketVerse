import {chromium,expect} from "@playwright/test"
import {spawn} from "node:child_process"
import {createInterface} from "node:readline"

const bundle=process.argv[2]
const server=bundle?spawn(process.env.PYTHON||"python",["-u","-c",`
from werkzeug.serving import make_server
import hosted
app=hosted.create_app()
server=make_server("127.0.0.1",0,app,threaded=True)
print("http://127.0.0.1:%d/"%server.server_port)
server.serve_forever()`],{cwd:bundle,stdio:["ignore","pipe","inherit"]}):null
const url=server?await new Promise((resolve,reject)=>{
  server.on("error",reject)
  server.on("exit",()=>reject(Error("Server stopped")))
  createInterface({input:server.stdout}).once("line",resolve)
}):process.env.BASE_URL
if(!url)throw Error("Pass a bundle path or set BASE_URL")
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",args:["--enable-unsafe-swiftshader"]})
try{
  if(server){
    const boot=await browser.newPage({serviceWorkers:"block",reducedMotion:"reduce"})
    let attempts=0
    await boot.route("**/data/index.json",route=>++attempts===1?
      route.fulfill({status:200,contentType:"text/html",body:"<h1>Waking service</h1>"}):route.continue())
    await boot.goto(url+"#dashboard",{waitUntil:"domcontentloaded"})
    await boot.waitForSelector(".chart canvas",{timeout:30000})
    expect(attempts).toBe(2)
    console.log("Recovered from host waiting page during startup")
    // Simulate a new published close while the installed view is still open.
    let latest=false
    await boot.route("**/data/tracker-india.json",route=>route.fulfill({json:{
      prior:latest?"2026-12-28":"2026-12-24",latest:latest?"2026-12-29":"2026-12-28",
      indices:{},rows:{RELIANCE:latest?[[1200,1210],[1211,1230],[.7,.3]]:[[1190,1200],[1200,1210],[.4,.6]]}
    }}))
    await boot.goto(url+"#tracker")
    await expect(boot.locator(".tr-period")).toContainText("Latest close 28 Dec 2026")
    latest=true
    await boot.evaluate(()=>window.dispatchEvent(new Event("online")))
    await expect(boot.locator(".tr-period")).toContainText("Latest close 29 Dec 2026 · Prior close 28 Dec 2026")
    await expect(boot.locator(".tr-list tbody")).toContainText("Correct")
    console.log("Tracker advanced both dates and graded the new close without a reload")
    // An independent exchange check can arrive while training is queued.
    const india=(await (await boot.request.get(url+"data/index.json")).json()).asOf
    const tomorrow=new Date(Date.parse(india)+86400000).toISOString().slice(0,10)
    await boot.route("**/api/status",r=>r.fulfill({json:{daily:{india},indiaClose:tomorrow}}))
    await boot.route("**/api/closing-report",r=>r.fulfill({json:{
      backup:true,prior:india,latest:tomorrow,indices:{},rows:{RELIANCE:[[1,2],[3,4],[.6,.3]]}
    }}))
    await boot.evaluate(()=>window.dispatchEvent(new Event("online")))
    await expect(boot.locator(".tr-period")).toContainText("closing files verified")
    await boot.goto(url+"#next")
    await expect(boot.locator(".forecast-overview")).toContainText("Updating next-session estimates")
    console.log("Verified independent close update while model training is pending")
    await boot.close()
  }
  for(const [width,height,device] of [[390,844,"iPhone"],[360,800,"Android"],[1366,820,"Laptop"],[320,640,"Android"],[844,390,"iPhone"]]){
    const mobile=device!=="Laptop"
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce",
      ...(mobile?{userAgent:"Mozilla/5.0 ("+device+") AppleWebKit/605.1.15 Mobile Safari/604.1"}:{})})
    const errors=[]
    page.on("pageerror",e=>errors.push(e.message))
    page.setDefaultTimeout(35000)
    if(server)await page.route("**/api/quote?*",route=>route.fulfill({json:{
      price:1226.40,previousClose:1228.80,low:1220.10,high:1237.70,asOf:"2030-01-02T12:29:00+05:30",sessionDate:"2030-01-02",sessionOpen:true
    }}))
    await page.addInitScript(()=>window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();e.stopImmediatePropagation()}))
    const response=await page.goto(url,{waitUntil:"domcontentloaded",timeout:100000})
    expect(response.status()).toBe(200)
    await page.waitForSelector(".intro-actions .install-app")
    const snap=where=>page.screenshot({path:".cache/public-"+where+"-"+width+".png"})
    if(server&&width===1366){
      await expect(page.locator(".asof")).toContainText("50/50",{timeout:20000})
      for(let x=710;x<1180;x+=12){
        await page.mouse.move(x,390)
        if(await page.locator(".bubble").count())break
      }
      await expect(page.locator(".bubble")).toContainText("1,226.40")
      await expect(page.locator(".bubble")).toContainText("12:29 IST")
      await expect(page.locator(".bubble")).toContainText("-0.20%")
      console.log("Verified intro candle price, direction and quote time")
    }
    await snap("intro")
    await page.getByLabel("Switch to light theme").click()
    await expect(page.locator(".daylight .sky canvas")).toBeVisible()
    await expect(page.locator(".daylight .horizon video")).toBeVisible()
    await snap("intro-light")
    await page.getByLabel("Switch to dark theme").click()
    await page.getByRole("button",{name:"Install app"}).click()
    await expect(page.locator(".install-help")).toContainText(device==="iPhone"?"Safari":device==="Android"?"Chrome":"Edge")
    await page.getByRole("button",{name:"Close install instructions"}).click()
    await page.getByText("Enter Dashboard").click()
    await page.waitForSelector(".chart canvas")
    if(server){
      await expect(page.locator(".latestQuote")).toContainText("Market open")
      await expect(page.locator(".quote-panel .price")).toContainText("₹1,226.40")
      await expect(page.locator(".quote-panel .price em")).toHaveText("-0.20%")
      await expect(page.locator(".latestQuote")).toContainText("Previous close ₹1,228.80")
    }
    await expect(page.locator("#peers,.machine")).toHaveCount(0)
    await expect(page.locator(".quote-panel .forecast-strip .confidence").first()).toContainText("Confidence")
    await snap("dashboard")
    await page.locator(".indices").getByText("Global",{exact:true}).click()
    const picker=page.getByLabel("Global share",{exact:true})
    await expect(picker).toHaveValue("AAPL")
    await expect(page.locator(".quote-panel")).toContainText("Apple Inc.")
    await expect(page.locator(".quote-panel .price")).toContainText("$")
    await expect(page.locator(".quote-panel .forecast-strip")).toContainText("Confidence")
    await picker.selectOption("MSFT")
    await expect(page.locator(".quote-panel")).toContainText("Microsoft")
    await expect(page.locator(".company-grid")).not.toContainText(/RELIANCE|₹/)
    await expect(page.locator(".company-grid .sessions")).toContainText("Session · $")
    await expect(page.locator(".chart canvas").first()).toBeVisible()
    await page.getByLabel("Search shares",{exact:true}).click()
    await expect(page.locator(".matches")).not.toContainText("RELIANCE")
    await page.getByPlaceholder("Search by name or symbol").fill("AAPL")
    await page.keyboard.press("Enter")
    await expect(picker).toHaveValue("AAPL")
    await expect(page.locator(".quote-panel")).toContainText("Apple Inc.")
    await snap("global")
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
    await page.locator(".indices").getByText("India",{exact:true}).click()
    await expect(page.locator(".symbol")).toContainText("RELIANCE")
    await page.locator(".indices").getByText("Highlights",{exact:true}).click()
    await expect(page.locator("main")).not.toContainText(/Track record/i)
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
    console.log(device,width,"overflow",overflow,"errors",errors)
    expect(overflow).toBeLessThanOrEqual(1)
    expect(errors).toEqual([])
    await page.goto(url+"#next")
    await page.waitForSelector(".ranks tbody tr")
    for(const label of ["Slightly bullish","Slightly bearish"]){
      await page.locator(".forecast-counts button").filter({hasText:label}).click()
      const forecast=page.locator(".ranks tbody td:nth-child(5) .direction").first()
      await expect(forecast.locator("strong")).toHaveText(label)
      await expect(forecast.locator(".confidence")).toHaveText(/Confidence [0-9.]+%/)
      const odds=(await forecast.locator("small").innerText()).match(/[0-9.]+/g).map(Number)
      expect(parseFloat(await forecast.locator(".confidence b").innerText())).toBe(odds[label==="Slightly bullish"?0:1])
    }
    await snap("confidence")
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
    await page.goto(url+"#tracker")
    await page.waitForSelector(".tr-list tbody tr")
    await page.getByRole("button",{name:"55%+ calls",exact:true}).click()
    await expect(page.locator(".tr-score")).toContainText("Calls at 55%+")
    await page.getByRole("button",{name:"All estimates",exact:true}).click()
    await expect(page.locator(".tr-score")).toContainText("All matched estimates")
    await page.screenshot({path:".cache/tracker-"+width+".png"})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
    await page.getByLabel("Search session results").fill("RELIANCE")
    await expect(page.locator(".tr-list tbody")).toContainText("RELIANCE")
    await page.locator(".tracker").getByText("US-listed sample").click()
    await expect(page.locator(".tr-period")).toContainText("USD")
    await expect(page.locator(".tr-list tbody tr").first()).toBeVisible()
    expect(errors).toEqual([])
    await page.goto(url+"#trends")
    await page.getByRole("button",{name:"Forecast Tracker",exact:true}).click()
    await expect(page.locator(".radar .tracker")).toBeVisible()
    await page.waitForSelector(".radar .tr-list tbody tr")
    await page.getByLabel("Result",{exact:true}).selectOption("Incorrect")
    await expect(page.locator(".tr-list tbody tr").first()).toContainText("Incorrect")
    await expect(page.locator(".radar-summary")).toContainText("earlier matches")
    await expect(page.getByRole("button",{name:"Ordered SMAs"})).toHaveCount(0)
    await expect(page.locator(".tr-score")).toContainText("Trend Radar")
    await snap("radar-results")
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
    await page.evaluate(()=>localStorage.setItem("orbit.watchlist.v1",'["RELIANCE"]'))
    await page.goto(url+"#watchlist")
    await page.reload({waitUntil:"domcontentloaded"})
    const lists=page.getByLabel("Active watchlist")
    const saved=page.locator(".watch-grid section").first()
    await expect(saved).toContainText("RELIANCE")
    await page.getByRole("button",{name:"Create watchlist"}).click()
    const button=name=>page.getByRole("button",{name,exact:true})
    await button("Large cap").click()
    await button("Create list").click()
    await expect(saved).not.toContainText("RELIANCE")
    await saved.locator(".saved-heading").getByText("Add share").click()
    await page.getByPlaceholder("Search by name or symbol").fill("INFY")
    await page.keyboard.press("Enter")
    await expect(saved).toContainText("INFY")
    await expect(page.locator('nav a[href="#watchlist"]')).toHaveText("Watchlist (2)")
    await expect(page.locator(".watch-columns").first()).toContainText("Change %")
    await button("Forecast Tracker").click()
    await expect(page.locator(".watch-result")).toHaveCount(1)
    await expect(page.locator(".watch-result")).toContainText(/Correct|Incorrect|No forecast|Missing close/)
    await expect(page.locator(".watch-result")).toContainText("INFY")
    await expect(page.locator(".watch-result .direction")).toContainText("Confidence")
    await lists.selectOption("0")
    await expect(page.locator(".watch-result")).toContainText("RELIANCE")
    await lists.selectOption("1")
    await button("Switch to light theme").click()
    await snap("light-tracker")
    await button("Shares").click()
    await button("Rename watchlist").click()
    await page.getByLabel("Watchlist name").fill("Large cap shares")
    await button("Save name").click()
    await page.reload({waitUntil:"domcontentloaded"})
    await expect(button("Switch to dark theme")).toBeVisible()
    await expect(saved).toContainText("Large cap shares")
    await expect(saved).toContainText("INFY")
    await snap("lists")
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
    await lists.selectOption("0")
    await expect(saved).toContainText("RELIANCE")
    await expect(saved).not.toContainText("INFY")
    await expect(saved.locator(".watch-signal")).toContainText("confidence")
    expect(errors).toEqual([])
    if(!mobile){
      await button("Presentation mode").click()
      for(const [i,title] of ["Overview","Trend Radar","Watchlist","Next session","Forecast Tracker","Market map","Global pulse","Compare"].entries()){
        await expect(page.locator(".guide strong")).toContainText(title)
        if(i===0||i===1||i===3||i===4){
          await page.waitForTimeout(300)
          await snap("tour-"+i)
        }
        await page.locator(".guide .primary").click()
      }
      await expect(page.locator(".guide")).toHaveCount(0)
      await page.goto(url+"#watchlist")
      await expect(saved).toContainText("RELIANCE")
      const session=await page.context().newCDPSession(page)
      await session.send("Page.enable")
      const result=await session.send("Page.getAppManifest")
      expect(result.errors.filter(e=>e.critical)).toEqual([])
      expect(JSON.parse(result.data).display).toBe("standalone")
      await page.evaluate(async()=>{await navigator.serviceWorker.ready})
      const checks=await session.send("Page.getInstallabilityErrors")
      console.log("Installation checks",checks.installabilityErrors)
      await page.context().setOffline(true)
      await page.reload({waitUntil:"domcontentloaded"})
      await expect(saved).toContainText("RELIANCE",{timeout:8000})
      await page.context().setOffline(false)
      await page.waitForSelector(".watch-grid",{timeout:35000})
      await expect(saved).toContainText("RELIANCE")
      console.log("Reconnected automatically with saved watchlist")
    }
    await page.close()
  }
}finally{
  await browser.close()
  server?.kill()
}
