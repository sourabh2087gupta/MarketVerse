import { createContext, useContext, useEffect, useState } from "react"
import {dataPath} from "./endpoints"

export const CloseReport=createContext(null)
export const LightTheme=createContext(false)
export const fmt=(n, digits=2)=>n?.toLocaleString("en-IN",{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const pct=n=>(n>0?"+":"")+fmt(n)+"%"
export const day=d=>d?new Date(d+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):""
export const tone=n=>n<0?"red":"green"
export const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches
export const webgl=()=>{try{return Boolean(document.createElement("canvas").getContext("webgl2"))}catch{return false}}
const cache=new Map()
async function readMarketData(file,refresh=false){
  for(let attempt=0;attempt<3;attempt++){
    const ctrl=new AbortController()
    const timer=setTimeout(()=>ctrl.abort(),15000)
    try{
      const res=await fetch(dataPath(file),{cache:refresh||attempt?"reload":"no-cache",signal:ctrl.signal})
      if(res.ok){
        const data=await res.json()
        if(file==="index.json"&&(!data?.stocks?.length||!Array.isArray(data.world)))throw Error(file)
        if(file==="listings.json"&&!Array.isArray(data?.stocks))throw Error(file)
        return data
      }
      if(res.status<500&&res.status!==429)break
    }catch{/* An interrupted download or host waiting page can also arrive with HTTP 200. */}
    finally{clearTimeout(timer)}
    if(attempt<2)await new Promise(done=>setTimeout(done,1000*(attempt+1)))
  }
  throw Error(file)
}
export function load(file){
  if(!cache.has(file))cache.set(file,readMarketData(file).then(data=>{
      if(/^(BSE|SME)-/.test(file)&&data.bars&&data.featureVersion!==2)
        return {...data,forecasts:[],archive:{},pending:true}
      return data
  }).catch(e=>{cache.delete(file);throw e}))
  return cache.get(file)
}
const dataDate=d=>d.bars?.at(-1)?.[0]||d.asOf||d.latest
export function useData(file,minimumDate){
  const [state,set]=useState({})
  const overlay=useContext(CloseReport)
  useEffect(()=>{
    if(!file)return
    let live=true
    load(file).then(async data=>{
      if(live&&minimumDate&&dataDate(data)<minimumDate){
        const fresh=await readMarketData(file,true).catch(()=>null)
        if(live&&fresh&&dataDate(fresh)>=minimumDate){
          data=fresh
          cache.set(file,Promise.resolve(fresh))
        }
      }
      if(live)set(previous=>previous.file===file&&previous.data&&dataDate(previous.data)>dataDate(data)?previous:{file,data})
    }).catch(()=>live&&set({file,error:true}))
    if(!/^(tracker|next|radar)-(india|us)\.json$/.test(file))return ()=>{live=false}
    // Recheck the report even when a suspended PWA missed the release change.
    let checking=false
    async function sync(){
      if(!live||checking||document.hidden||!navigator.onLine)return
      checking=true
      try{
        const fresh=await readMarketData(file,true)
        if(!live||!fresh.rows||!dataDate(fresh)||(file.startsWith("tracker-")&&!(fresh.prior<fresh.latest)))return
        const old=await cache.get(file)?.catch(()=>null)
        if(!live||old&&dataDate(old)>dataDate(fresh))return
        if(old&&dataDate(old)===dataDate(fresh)){
          set(previous=>previous.data===old?previous:{file,data:old})
          return
        }
        cache.set(file,Promise.resolve(fresh))
        set({file,data:fresh})
      }catch{/* Keep the dated report and retry automatically. */}
      finally{checking=false}
    }
    const timer=setInterval(sync,120000)
    document.addEventListener("visibilitychange",sync)
    window.addEventListener("online",sync)
    window.addEventListener("pageshow",sync)
    return ()=>{
      live=false
      clearInterval(timer)
      document.removeEventListener("visibilitychange",sync)
      window.removeEventListener("online",sync)
      window.removeEventListener("pageshow",sync)
    }
  },[file,minimumDate])
  const current=state.file===file?state:{}
  if(file==="tracker-india.json"&&overlay&&(!current.data||overlay.latest>current.data.latest))
    return {file,data:overlay}
  return current
}
export {default as Logo} from "./Brand"
export function Spark({stock:s}){
  const a=s.spark, min=Math.min(...a),range=Math.max(...a)-min||1
  const points=a.map((n,i)=>[i*100/(a.length-1),28-26*(n-min)/range]).join(" ")
  return <svg className={"spark "+tone(s.move)} viewBox="0 0 100 32" preserveAspectRatio="none" aria-label={s.quote?.spark?.length>1?"Intraday prices":"30-session close history"}>
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"/>
  </svg>
}
export function ErrorBox(){return <div className="center">Couldn’t load the market data. <button className="btn" onClick={()=>location.reload()}>Retry</button></div>}
export function Disclaimer(){return <div className="disclaimer">For learning only, not investment advice.</div>}
