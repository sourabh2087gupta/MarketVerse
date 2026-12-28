import {useEffect,useState} from "react"
import {fmt,pct,tone,day} from "./common"

export function useQuote(symbol,enabled){
  const [saved,save]=useState()
  useEffect(()=>{
    if(!enabled)return
    let busy=false
    const controller=new AbortController()
    async function update(){
      if(document.hidden||busy)return
      busy=true
      try{
        const response=await fetch("./api/quote?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:controller.signal})
        if(!response.ok)throw Error()
        const q=await response.json()
        if(!(q.price>0)||!Number.isFinite(Date.parse(q.asOf)))throw Error()
        if(!controller.signal.aborted)save(old=>old?.symbol===symbol&&Date.parse(q.asOf)<Date.parse(old.asOf)
          ?{...old,stale:true}:{...q,symbol})
      }catch{
        if(!controller.signal.aborted)save(old=>old?.symbol===symbol?{...old,stale:true}:{symbol,unavailable:true})
      }finally{busy=false}
    }
    update()
    const timer=setInterval(update,15000)
    document.addEventListener("visibilitychange",update)
    window.addEventListener("online",update)
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",update);window.removeEventListener("online",update)}
  },[symbol,enabled])
  return enabled&&saved?.symbol===symbol?saved:null
}

export default function Quote({stock,enabled=true,bars=[],unit="₹",children}){
  const q=useQuote(unit==="$"?"US:"+stock.symbol:stock.symbol,enabled)
  const last=bars.at(-1)
  const current=q?.price&&(!last||q.sessionDate>=last[0]||(!q.sessionDate&&q.asOf.slice(0,10)>=last[0]))
  const price=current?q.price:last?.[4]
  const previous=current?q.previousClose:bars.at(-2)?.[4]
  const change=previous>0?100*(price/previous-1):null
  const when=current&&new Date(q.asOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",second:"2-digit",day:"numeric",month:"short",year:"numeric"})
  return <>
    <div className="subhead price">
      <div aria-live="polite" aria-atomic="true">{price!=null?unit+fmt(price):"—"}
        {change!=null&&<em className={tone(change)}>{pct(change)}</em>}
      </div>
      {children}
    </div>
    {enabled?<div className="latestQuote">
      {current?<><span><strong>{q.stale?"Last received":q.sessionOpen===false?"Last traded":"Latest quote"}</strong> · {when} IST</span>
        {previous>0&&<span>Previous close {unit}{fmt(previous)}</span>}
        {q.low!=null&&q.high!=null&&<span>Day low {unit}{fmt(q.low)} · Day high {unit}{fmt(q.high)}</span>}
        <small>Yahoo Finance · {q.stale?"Refresh failed · Retrying": "Checks every 15 seconds"} · May be delayed</small>
      </>:<span>{q?"Current quote unavailable":"Checking latest quote…"}{last&&" · Saved close "+day(last[0])}</span>}
    </div>:last&&<small>Historical close · {day(last[0])}</small>}
  </>
}
