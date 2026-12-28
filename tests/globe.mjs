import {chromium,expect} from "@playwright/test"
import {preview} from "vite"

const server=await preview({preview:{host:"127.0.0.1",port:4196}})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",args:["--enable-unsafe-swiftshader"]})
try{
  for(const phone of [false,true]){
    const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1366,height:850},hasTouch:phone,reducedMotion:"reduce"})
    const errors=[]
    page.on("pageerror",e=>errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0]+"#world")
    const pin=name=>page.locator(".market-pin[aria-label^='"+name+"']")
    const tip=page.getByRole("tooltip")
    const chart=page.locator(".market-chart")
    await expect(pin("Nasdaq")).toBeVisible({timeout:20000})
    if(phone)await pin("Nasdaq").tap()
    else{
      await pin("S&P 500").hover()
      await expect(tip).toContainText("S&P 500")
      await pin("Nasdaq").hover()
      await expect(tip).toContainText("Nasdaq")
      await expect(chart).toContainText("S&P 500")
      await pin("Nasdaq").click()
    }
    await expect(tip).toContainText(/Nasdaq.*New York.*Close.*%/)
    await expect(chart).toHaveAttribute("href","#index/%5EIXIC")
    await page.locator(".globe-panel").screenshot({path:".cache/globe-"+(phone?"phone":"desktop")+".png"})
    await page.locator(".world button").filter({hasText:"Nikkei"}).first().click()
    await expect(tip).toHaveCount(0)
    await expect(pin("Nasdaq")).toBeHidden()
    await expect(pin("Nikkei")).toBeVisible()
    await chart.click()
    await expect(page).toHaveURL(/#index\/%5EN225/)
    expect(errors).toEqual([])
    await page.close()
  }
}finally{
  await browser.close()
  await server.close()
}
