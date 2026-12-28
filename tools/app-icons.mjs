import {chromium} from "@playwright/test"
import {readFile} from "node:fs/promises"

const logo=await readFile("public/marketverse.svg","utf8")
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome"})
try{
  const page=await browser.newPage()
  for(const size of [180,192,512,"maskable"]){
    const edge=size==="maskable"?512:size
    await page.setViewportSize({width:edge,height:edge})
    await page.setContent(`<style>body{margin:0;display:grid;place-items:center;height:100vh;background:radial-gradient(at top left,#13373d,#050b12 90%)}svg{width:${size==="maskable"?68:80}%}</style>${logo}`)
    await page.screenshot({path:"public/app-"+size+".png"})
  }
}finally{await browser.close()}
