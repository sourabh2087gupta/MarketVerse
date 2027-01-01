import {useMemo,useState,useContext} from "react"
import {ArrowUpRight,Search} from "lucide-react"
import {CloseReport,day,fmt,pct,tone,useData,Disclaimer,Spark} from "./common"

import "./Ranking.css"
import {caps,orderRows,signal,signalStyles} from "./forecast.js"
import {Direction,Nowcast} from "./Forecast.jsx"
import {marketState,useQuotes} from "./marketQuotes"

const titles={Relative:"Market-relative model",Expanded:"Market-relative model with more training samples",Combined:"Market-relative ensemble",Momentum:"Volume and momentum model",Diversified:"Momentum and tree ensemble",Pressure:"Trading pressure model",Ensemble:"Pressure and candle ensemble",Linear:"Logistic regression",Boosted:"Boosted trees",Candle:"Candle and volume model",Randomized:"Randomized trees",Blend:"Combined tree models"}
const labels=["All","Up","Slightly bullish","Slightly bearish","Down","Flat","Balanced","Unavailable"]
const perPage=10

export default function Ranking({stocks,open,enabled,initialRegion="india",daily}){
  const [direction,pick]=useState("All"),[quiet,hide]=useState(false)
  const [sort,order]=useState("size"),[cap,restrict]=useState("")
  const [region,setRegion]=useState(initialRegion),[filter,choose]=useState(""),[query,search]=useState(""),[page,go]=useState(0)
  const {data,error}=useData("next-"+region+".json",daily?.[region])
  const directory=useMemo(()=>new Map(stocks.map(s=>[s.symbol,s])),[stocks])
  const us=region==="us"
  const close=useContext(CloseReport)
  const latest=(!us&&close?.latest)||daily?.[region]
  const pending=latest&&((!us&&close&&!data)||data?.asOf<latest)
  function reset(){pick("All");hide(false);search("");choose("");restrict("");order("size");go(0)}
  const q=query.toUpperCase().trim()
  const candidates=useMemo(()=>orderRows(data?.rows.map(([symbol,p])=>{
    const stock=us?{...data.companies[symbol],symbol}:directory.get(symbol)
    const [down,warning]=data.details?.[symbol]||[]
    return {stock,p,down,warning,label:signal(p,down)}
  }).filter(({stock:s,warning})=>s&&(!quiet||!warning)&&(!cap||s.cap===cap)&&(!filter||(filter==="SME"?s.sme:(s.exchange||"NSE")===filter))&&
    (!q||[s.symbol,s.name,s.code||""].join(" ").toUpperCase().includes(q)))||[],us&&sort==="size"?"up":sort),[data,directory,us,cap,filter,q,sort,quiet])
  const key=s=>(us?"US:":"")+s.symbol
  const counts=useMemo(()=>labels.map(l=>l==="All"?candidates.length:candidates.filter(r=>r.label===l).length),[candidates])
  const rows=direction==="All"?candidates:candidates.filter(r=>r.label===direction)
  const start=page*perPage
  const visible=rows.slice(start,start+perPage)
  const liveKeys=visible.map(({stock})=>key(stock))
  const reference=us?"^GSPC":"^NSEI"
  const quotes=useQuotes([reference,...liveKeys],enabled)
  const selected=quotes[reference]
  return <>
    <div className="subhead">
      <h1>Next session</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} className={key===region?"chosen":""} onClick={()=>{setRegion(key);reset()}}>{label}</button>)}</div>
    </div>

    {pending?<section className="forecast-overview" role="status">
      <div><small>{us?"US sample":"NSE and BSE"} · Latest close</small><h2>{day(latest)}</h2>
        {!us&&close&&<p>Prior close {day(close.prior)}</p>}</div>
      <div><h3>Updating next-session estimates</h3><p>The closing files are verified. New forecasts will appear here automatically.</p>
      <a className="link" href="#tracker">Check the completed forecasts →</a></div>
    </section>:error?<p>Next-session results are unavailable. Five-day results are still available on each Indian share page.</p>:!data?<p>Loading estimates…</p>:<>
      {selected?.sessionOpen===false&&selected.sessionDate>data.asOf&&<p role="status">Quotes have reached {day(selected.sessionDate)}. Waiting for final market files. Estimates below use the {day(data.asOf)} close.</p>}
      <section className="forecast-overview">
        <div className="forecast-session">
          <small>{us?"US sample":"NSE and BSE"} · Last close</small>
          <h2>{day(data.asOf)}</h2>
          <span className={"feed-status "+(selected?.sessionOpen&&!selected.stale?"green":"")}>{!enabled?"Saved prices":selected?marketState(selected):"Checking market…"}</span>
        </div>
        <div>
          <div className="forecast-counts" role="group" aria-label="Filter by closing forecast">
            {labels.map((label,i)=>(i<5||counts[i]>0||direction===label)&&<button key={label} aria-pressed={direction===label} onClick={()=>{pick(label);go(0)}}>
              <strong className={signalStyles[label]}>{fmt(counts[i],0)}</strong>{label}</button>)}
          </div>
          <div className="balance" aria-hidden="true">{counts.slice(1).map((n,i)=>n>0&&<i key={i} className={signalStyles[labels[i+1]]} style={{flexGrow:n}}/>)}</div>
          <small>{fmt(data.rows.length,0)} scored out of {fmt(us?Object.keys(data.companies).length:stocks.length,0)} listings · <a className="green" href="#tracker">Check results →</a></small>
        </div>
      </section>
      <section className="ranks">
        <div className="subhead"><h3>{us?"US-listed":"Indian"} shares</h3><small>{fmt(rows.length,0)} matches</small></div>
        <div className="subhead rankfilters">
          {!us&&<div className="sizes">{["","NSE","BSE","SME"].map(v=><button key={v} className={v===filter?"active":""} onClick={()=>{choose(v);go(0)}}>{v||"All"}</button>)}</div>}
          <label><Search size={15}/><input placeholder="Find in rankings" value={query} onChange={e=>{search(e.target.value);go(0)}}/></label>
        </div>
        <div className="rank-options">
          {!us&&<label>Company size<select value={cap} onChange={e=>{restrict(e.target.value);go(0)}}>
            <option value="">All sizes</option>{caps.map(c=><option key={c}>{c}</option>)}</select></label>}
          <label>Sort by<select value={us&&sort==="size"?"up":sort} onChange={e=>{order(e.target.value);go(0)}}>
            {!us&&<option value="size">Large caps first</option>}
            <option value="up">Highest up probability</option>
            <option value="down">Highest down probability</option>
            <option value="name">Company name</option></select></label>
          <label className="quiet-filter"><input type="checkbox" checked={quiet} onChange={e=>{hide(e.target.checked);go(0)}}/>Hide flagged shares</label>
        </div>
        <p className="forecast-note">Confidence is the model’s estimated chance of the indicated direction. Flat means an unchanged close is the most likely outcome. Below 55%, a directional forecast is marked slightly bullish or slightly bearish. The following session estimate assumes today ends at the latest quote. Quotes may be delayed.</p>
        <Disclaimer/>
        <div className="scroll"><table><thead><tr><th>#</th><th>Company</th><th>{us?"30 sessions":"Exchange"}</th><th>Saved close</th><th>Closing forecast</th><th>Latest · {us?"$":"₹"}</th><th>Following session</th></tr></thead>
          <tbody>{visible.map(({stock:s,p,down,warning},i)=><tr key={s.symbol}>
            <td>{start+i+1}</td><td>{us?<strong>{s.symbol}</strong>:<button className="link" data-venue={s.exchange||"NSE"} onClick={()=>open(s)}>{s.ticker||s.symbol}<ArrowUpRight size={14}/></button>}<small>{s.name}{!us&&" · "+s.cap}</small>{warning&&<small className="risk-flag">{warning}</small>}</td>
            <td>{us?<Spark stock={s}/>:<>{s.exchange||"NSE"} {s.sme?"SME":""}</>}</td>
            <td>{us?"$":"₹"}{fmt(s.price)}<small className={tone(s.move)}>{pct(s.move)}</small></td>
            <td><Direction up={p} down={down}/></td>
            <Nowcast stock={s} data={data} quote={quotes[key(s)]} enabled={enabled}/>
          </tr>)}</tbody></table></div>
        {!rows.length&&<p>No eligible match. A model score needs {data.modelVersion>=4?21:61} valid sessions, positive volume and the latest close.</p>}
        {rows.length>perPage&&<div className="rank-pages">
          <button className="btn" disabled={!page} onClick={()=>go(page-1)}>← Previous</button>
          <small aria-live="polite">{start+1}–{start+visible.length} of {fmt(rows.length,0)}</small>
          <button className="btn" disabled={start+perPage>=rows.length} onClick={()=>go(page+1)}>Next →</button>
        </div>}
        <details><summary>How to read these rankings</summary><p>Each page checks quotes every 30 seconds. The remainder after up and down is the estimated chance of an unchanged close. The intraday estimate uses the current move as a possible closing return. Quotes over 20 minutes old are excluded. The closing model is {titles[data.models?.close]||(us?"Logistic regression":"Boosted trees")}. The provisional model is {titles[data.models?.scenario]||(us?"Logistic regression":"Boosted trees")}. The daily job compares models on earlier sessions and tests the choice on 90 later sessions. Scores require {data.modelVersion>=4?21:61} consecutive sessions with volume and a current close. Each model uses up to 420 sessions.</p>
        <p>{us?"This is a selected US-listed sample, including international companies.":"A company traded on both exchanges may appear twice. BSE and SME prices are unadjusted. Large price changes and trading gaps can exclude a share."} Past returns and the current roster can bias results. Model probabilities can be poorly calibrated.</p></details>
      </section>
    </>}
  </>
}
