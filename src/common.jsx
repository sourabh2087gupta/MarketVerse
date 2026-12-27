import { useEffect, useState } from "react"

export const fmt=(n, digits=2)=>n?.toLocaleString("en-IN",{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const pct=n=>(n>0?"+":"")+fmt(n)+"%"
export const day=d=>d?new Date(d+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):""
export const tone=n=>n<0?"red":"green"
export const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches
export const webgl=()=>{try{return Boolean(document.createElement("canvas").getContext("webgl2"))}catch{return false}}
const cache=new Map()
export function load(file){
  if(!cache.has(file))cache.set(file,fetch("./data/"+encodeURIComponent(file)).then(r=>{
    if(!r.ok)throw Error(file)
    return r.json().then(data=>{
      if(/^(BSE|SME)-/.test(file)&&data.bars&&data.featureVersion!==2)
        return {...data,forecasts:[],archive:{},pending:true}
      return data
    })
  }).catch(e=>{cache.delete(file);throw e}))
  return cache.get(file)
}
export function useData(file){
  const [state,set]=useState({})
  useEffect(()=>{
    if(!file)return
    let live=true
    load(file).then(data=>live&&set({file,data}),()=>live&&set({file,error:true}))
    return ()=>{live=false}
  },[file])
  return state.file===file?state:{}
}
export function Logo({onClick}){
  return <button className="brand" onClick={onClick} aria-label="MarketVerse home"><img width="38" height="38" src="./marketverse.svg" alt=""/>MarketVerse</button>
}
export function Spark({stock:s}){
  const a=s.spark, min=Math.min(...a),range=Math.max(...a)-min||1
  const points=a.map((n,i)=>[i*100/(a.length-1),28-26*(n-min)/range]).join(" ")
  return <svg className={"spark "+tone(s.move)} viewBox="0 0 100 32" preserveAspectRatio="none" aria-label="30-session close history">
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"/>
  </svg>
}
export function ErrorBox(){return <div className="center">Couldn’t load the market data. <button className="btn" onClick={()=>location.reload()}>Retry</button></div>}
export function Disclaimer(){return <div className="disclaimer">For learning only, not investment advice.</div>}
