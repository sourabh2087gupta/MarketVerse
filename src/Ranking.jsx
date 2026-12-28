import {useMemo,useState} from "react"
import {ArrowUpRight,Search} from "lucide-react"
import {day,fmt,pct,tone,useData,Disclaimer,Spark} from "./common"

import {caps,orderRows} from "./forecast.js"
import {Direction,Nowcast} from "./Forecast.jsx"
import {marketState,useQuotes} from "./marketQuotes"

export default function Ranking({stocks,open,enabled}){
  const [sort,order]=useState("size"),[cap,restrict]=useState("")
  const [region,setRegion]=useState("india"),[filter,choose]=useState(""),[query,search]=useState(""),[limit,more]=useState(10)
  const {data,error}=useData("next-"+region+".json")
  const directory=useMemo(()=>new Map(stocks.map(s=>[s.symbol,s])),[stocks])
  const us=region==="us"
  function reset(){search("");choose("");restrict("");order("size");more(10)}
  const q=query.toUpperCase().trim()
  const rows=useMemo(()=>orderRows(data?.rows.map(([symbol,p])=>{
    const stock=us?{...data.companies[symbol],symbol}:directory.get(symbol)
    const [down,warning]=data.details?.[symbol]||[]
    return {stock,p,down,warning}
  }).filter(({stock:s})=>s&&(!cap||s.cap===cap)&&(!filter||(filter==="SME"?s.sme:(s.exchange||"NSE")===filter))&&
    (!q||[s.symbol,s.name,s.code||""].join(" ").toUpperCase().includes(q)))||[],us&&sort==="size"?"up":sort),[data,directory,us,cap,filter,q,sort])
  const key=s=>(us?"US:":"")+s.symbol
  const liveKeys=rows.slice(0,Math.min(limit,10)).map(({stock})=>key(stock))
  const reference=us?"^GSPC":"^NSEI"
  const quotes=useQuotes([reference,...liveKeys],enabled)
  const selected=quotes[reference]
  return <>
    <div className="subhead">
      <h1>Next session</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} className={key===region?"chosen":""} onClick={()=>{setRegion(key);reset()}}>{label}</button>)}</div>
    </div>
    <p>The closing forecast starts at the saved close. While the market is open, the last column estimates the following session if today ends at the quoted price.</p>
    {error?<p>Next-session results are unavailable. Five-day results are still available on each Indian share page.</p>:!data?<p>Loading estimates…</p>:<>
      <section className="rank-summary">
        <div><small>Matching listings</small><h2>{fmt(rows.length,0)}</h2><small>{us?"US sample":"NSE and BSE"}</small></div>
        <div><small>Last close</small><h2>{day(data.asOf)}</h2><small>{selected?marketState(selected):"Checking market…"}</small></div>
      </section>
      <section className="ranks">
        <div className="subhead"><h3>{us?"US-listed":"Indian"} shares</h3><small>{fmt(data.rows.length,0)} eligible {us?"of "+Object.keys(data.companies).length+" US-listed companies":"Indian listings"}</small></div>
        <div className="subhead rankfilters">
          {!us&&<div className="sizes">{["","NSE","BSE","SME"].map(v=><button key={v} className={v===filter?"active":""} onClick={()=>{choose(v);more(10)}}>{v||"All"}</button>)}</div>}
          <label><Search size={15}/><input placeholder="Find in rankings" value={query} onChange={e=>{search(e.target.value);more(10)}}/></label>
        </div>
        <div className="rank-options">
          {!us&&<label>Company size<select value={cap} onChange={e=>{restrict(e.target.value);more(10)}}>
            <option value="">All sizes</option>{caps.map(c=><option key={c}>{c}</option>)}</select></label>}
          <label>Sort by<select value={us&&sort==="size"?"up":sort} onChange={e=>{order(e.target.value);more(10)}}>
            {!us&&<option value="size">Large caps first</option>}
            <option value="up">Highest up probability</option>
            <option value="down">Highest down probability</option>
            <option value="name">Company name</option></select></label>
        </div>
        <p>Up and down are estimated probabilities. The remainder is unchanged. Below 55% in both directions is uncertain. Quotes may be delayed.</p>
        <Disclaimer/>
        <div className="scroll"><table><thead><tr><th>#</th><th>Company</th><th>{us?"30 sessions":"Exchange"}</th><th>Saved close</th><th>Closing forecast</th><th>Latest · {us?"$":"₹"}</th><th>Following session</th></tr></thead>
          <tbody>{rows.slice(0,limit).map(({stock:s,p,down,warning},i)=><tr key={s.symbol}>
            <td>{i+1}</td><td>{us?<strong>{s.symbol}</strong>:<button className="link" data-venue={s.exchange||"NSE"} onClick={()=>open(s)}>{s.ticker||s.symbol}<ArrowUpRight size={14}/></button>}<small>{s.name}{!us&&" · "+s.cap}</small>{warning&&<small className="risk-flag">{warning}</small>}</td>
            <td>{us?<Spark stock={s}/>:<>{s.exchange||"NSE"} {s.sme?"SME":""}</>}</td>
            <td>{us?"$":"₹"}{fmt(s.price)}<small className={tone(s.move)}>{pct(s.move)}</small></td>
            <td><Direction up={p} down={down}/></td>
            {i<10?<Nowcast stock={s} data={data} quote={quotes[key(s)]}/>:<td colSpan={2}><small>Search to refresh this row</small></td>}
          </tr>)}</tbody></table></div>
        {!rows.length&&<p>No eligible match. A model score needs 61 valid sessions, positive volume and the latest close.</p>}
        {limit<rows.length&&<button className="btn" onClick={()=>more(limit+25)}>Show more</button>}
        <details><summary>How to read these rankings</summary><p>The first ten results check quotes every 30 seconds. The intraday estimate uses the current move as a possible closing return. Quotes over 20 minutes old are excluded. {us?"The US model uses logistic regression and estimates flat days from their historical frequency.":"The Indian model uses boosted trees, trend, volume, turnover and repeated price moves. The size order uses company groups, then up probability."} Each model uses up to 420 sessions.</p>
        <p>{us?"This is a selected US-listed sample, including international companies.":"A company traded on both exchanges may appear twice. BSE and SME prices are unadjusted. Large price changes and trading gaps can exclude a share."} Past returns and the current roster can bias results. Model probabilities can be poorly calibrated.</p></details>
      </section>
    </>}
  </>
}
