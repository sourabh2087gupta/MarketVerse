import {clockTime} from "./marketQuotes"
import {signal,scenario,confidence,signalStyles} from "./forecast.js"
import {fmt,pct,tone,day} from "./common"

export function Direction({up,down}){
  const label=signal(up,down)
  const score=confidence(up,down)
  return <div className="direction">
    <strong className={signalStyles[label]}>{label}</strong>
    {score!=null&&<span className="confidence">Confidence <b>{fmt(score*100,1)}%</b></span>}
    {label==="Balanced"&&<span className="confidence">Equal odds</span>}
    {down!=null&&<div className="odds" aria-hidden="true"><i className="rise" style={{width:up*100+"%"}}/><i style={{width:Math.max(0,1-up-down)*100+"%"}}/><i className="fall" style={{width:down*100+"%"}}/></div>}
    <small>↑ {fmt(up*100,1)}%{down!=null&&" · ↓ "+fmt(down*100,1)+"%"}</small>
  </div>
}

export function Nowcast({stock:s,data,quote:q,enabled}){
  const next=scenario(data,s,q)
  const valid=q?.price&&q.sessionDate>=data.asOf
  const move=valid&&q.previousClose?100*(q.price/q.previousClose-1):null
  return <>
    <td>{valid?<>{fmt(q.price)} {move!=null&&<span className={tone(move)}>{pct(move)}</span>}
      <small>{q.stale?"Delayed":q.sessionOpen?clockTime(q):day(q.sessionDate)}</small></>:!enabled||q?"Unavailable":"Checking…"}</td>
    <td>{next?<Direction {...next}/>:<small>{!enabled?"Saved prices":!q?"Checking…":q.stale?"Quote unavailable":q.sessionOpen===false?"Market closed":"Needs a fresh quote"}</small>}</td>
  </>
}

export function ShareForecast({data,stock,asOf,quote:q,error,unit}){
  const up=data?.rows.find(r=>r[0]===stock.symbol)?.[1]
  const [down,warning]=data?.details?.[stock.symbol]||[]
  const next=scenario(data,stock,q)
  const message=error?"Forecast unavailable":!data?"Loading forecast…":data.asOf<asOf?"Waiting for updated estimates":
    !Number.isFinite(up)||!Number.isFinite(down)?"No forecast for this close":null
  return <div className="forecast-strip">
    <div className="forecast-line">
      <div><a className="link" href={unit==="$"?"#next/us":"#next"}>Next session ↗</a>
        <small>{day(data?.asOf||asOf)} close · Model estimate</small></div>
      {message?<small>{message}</small>:<Direction up={up} down={down}/>}
    </div>
    {!message&&warning&&<small className="risk-flag">{warning} · Use extra caution</small>}
    {!message&&next&&<div className="forecast-line">
      <div>Following session · Provisional<small>If today closes at {unit}{fmt(q.price)} · {clockTime(q)}</small></div>
      <Direction {...next}/>
    </div>}
  </div>
}
