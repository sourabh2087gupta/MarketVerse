import {chromium,expect} from "@playwright/test"
const base=process.env.BASE_URL
if(!base)throw Error("Set BASE_URL")
const browser=await chromium.launch({channel:"chrome"})
try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce"})
 const errors=[]
 page.on("pageerror",e=>errors.push(e.message))
 await page.goto(base+"#dashboard",{waitUntil:"domcontentloaded",timeout:90000})
 const rows=page.locator(".quote-panel .sessions tbody tr")
 await expect(rows.filter({hasText:"Latest close"})).toHaveCount(1,{timeout:30000})
 await expect(page.locator(".latestQuote strong")).toBeVisible({timeout:30000})
 console.log("Published session",await rows.allInnerTexts())
 const daily=await (await page.request.get(base+"data/RELIANCE.json")).json()
 const last=daily.bars.at(-1)
 const date=new Date(last[0]+"T00:00:00Z")
 date.setUTCDate(date.getUTCDate()+1)
 const next=date.toISOString().slice(0,10)
 let open=true
 await page.route("**/api/quote?symbol=RELIANCE*",route=>route.fulfill({json:{
   sessionOpen:open,sessionDate:next,asOf:next+"T12:00:00+05:30",open:1240.2,price:1242.3,low:1220.1,high:1249.8,previousClose:last[4]
 }}))
 for(const label of ["In session","Provisional"]){
   await page.reload({waitUntil:"domcontentloaded"})
   await expect(rows.first()).toContainText(label,{timeout:20000})
   await expect(rows.first().locator("td")).toHaveText(["1,240.20","1,249.80","1,220.10","1,242.30"])
   await expect(rows).toHaveCount(3)
   await expect(rows.last()).toContainText("Prior close")
   await expect(rows.nth(1).locator("td").last()).toHaveText(last[4].toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}))
   await expect(page.locator(".quote-panel .price")).toContainText("1,242.30")
   console.log(label,await rows.allInnerTexts())
   open=false
 }
 await page.unroute("**/api/quote?symbol=RELIANCE*")
 await page.reload({waitUntil:"domcontentloaded"})
 await expect(rows.filter({hasText:"Latest close"})).toHaveCount(1,{timeout:20000})
 await expect(page.locator(".latestQuote strong")).toBeVisible({timeout:25000})
 await rows.first().evaluate(el=>el.scrollIntoView({block:"center"}))
 await page.screenshot({path:".cache/verified-session.png"})
 console.log("Restored",await rows.allInnerTexts())
 expect(errors).toEqual([])
}finally{await browser.close()}
