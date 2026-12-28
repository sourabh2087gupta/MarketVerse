import {chromium,expect} from "@playwright/test"
const base=process.env.BASE_URL
if(!base)throw Error("Set BASE_URL to the running app")
const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"})
  page.setDefaultTimeout(40000)
  const errors=[]
  page.on("pageerror",e=>errors.push(e.message))
  const btn=name=>page.getByRole("button",{name,exact:true})
  let first=true
  await page.route("**/data/listings.json",async route=>{
    if(first){first=false;return route.fulfill({status:503,body:"Starting"})}
    return route.continue()
  })
  await page.goto(base+"#dashboard",{waitUntil:"domcontentloaded",timeout:90000})
  await page.waitForSelector(".quote-panel .latestQuote strong")
  await expect(btn("1D")).toHaveAttribute("aria-pressed","true")
  await expect(btn("Candles")).toHaveAttribute("aria-pressed","true")
  await page.waitForSelector(".indices .index-stamp b")
  await page.waitForSelector(".chart canvas")
  console.log(await page.locator(".markets").innerText(),await page.locator(".latestQuote").innerText())
  await page.screenshot({path:".cache/current-app.png"})
  await page.locator(".markets button").first().click()
  await page.waitForSelector(".market-detail .chart canvas")
  await expect(page.locator(".detail-periods")).toContainText(/Market open|Market closed/)
  console.log(await page.locator(".detail-price").innerText())
  await page.locator('nav a[href="#next"]').click()
  await page.waitForSelector(".ranks tbody tr")
  await expect(page.locator(".ranks tbody tr").first()).toContainText("Large cap")
  await expect(page.locator(".rank-options select").last()).toHaveValue("size")
  await page.getByLabel("Company size").selectOption("Mid cap")
  await expect(page.locator(".ranks tbody tr").first()).toContainText("Mid cap")
  await page.getByLabel("Company size").selectOption("")
  await page.getByLabel("Sort by").selectOption("down")
  await page.getByPlaceholder("Find in rankings").fill("RELIANCE")
  await expect(page.locator(".ranks tr td:nth-child(5) .direction").first()).toBeVisible()
  await page.waitForSelector(".ranks tbody tr td:nth-child(6) small",{timeout:40000})
  await page.locator(".ranks tbody tr").first().scrollIntoViewIfNeeded()
  console.log(await page.locator(".ranks tbody tr").first().innerText())
  await page.screenshot({path:".cache/current-next.png"})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()
  expect(errors).toEqual([])
}finally{await browser.close()}
