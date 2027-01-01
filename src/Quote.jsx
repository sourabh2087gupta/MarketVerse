import {fmt,pct,tone,day} from "./common"
import {marketState,useQuotes} from "./marketQuotes"

export function useQuote(symbol,enabled){
  return useQuotes([symbol],enabled,15000,true)[symbol]
}

export default function Quote({quote:q,enabled=true,bars=[],unit="₹",children}){
  const last=bars.at(-1)
  const verified=last&&q?.sessionDate===last[0]&&q.sessionOpen===false
  const current=!verified&&q?.price&&(!last||q.sessionDate>=last[0]||(!q.sessionDate&&q.asOf.slice(0,10)>=last[0]))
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
      {verified?<span><strong>Market closed</strong> · Verified close {day(last[0])}</span>:current?<><span><strong className={q.sessionOpen&&!q.stale?"open":"closed"}>{q.stale?"Last received":marketState(q)}</strong> · {when} IST</span>
        {previous>0&&<span>Previous close {unit}{fmt(previous)}</span>}
        {q.low!=null&&q.high!=null&&<span>Day low {unit}{fmt(q.low)} · Day high {unit}{fmt(q.high)}</span>}
        <small>Yahoo Finance · {q.stale?"Refresh failed · Retrying": "Checks every 15 seconds"} · May be delayed</small>
      </>:<span>{q?"Current quote unavailable":"Checking latest quote…"}{last&&" · Saved close "+day(last[0])}</span>}
    </div>:last&&<small>Historical close · {day(last[0])}</small>}
  </>
}
