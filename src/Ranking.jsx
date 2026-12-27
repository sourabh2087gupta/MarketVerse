import {useMemo,useState} from "react"
import {ArrowUpRight,Search} from "lucide-react"
import {day,fmt,pct,tone,useData,Disclaimer,Spark} from "./common"

const percent=n=>fmt(n*100,1)+"%"

export default function Ranking({stocks,open}){
  const [region,setRegion]=useState("india"),[filter,choose]=useState(""),[query,search]=useState(""),[limit,more]=useState(10)
  const {data,error}=useData("next-"+region+".json")
  const directory=useMemo(()=>new Map(stocks.map(s=>[s.symbol,s])),[stocks])
  const us=region==="us"
  function reset(){search("");choose("");more(10)}
  const q=query.toUpperCase().trim()
  const rows=data?.rows.map(([symbol,p],i)=>{
    const stock=us?{...data.companies[symbol],symbol}:directory.get(symbol)
    return {stock,p,rank:i+1}
  }).filter(({stock:s})=>s&&(!filter||(filter==="SME"?s.sme:(s.exchange||"NSE")===filter))&&
    (!q||[s.symbol,s.name,s.code||""].join(" ").toUpperCase().includes(q)))||[]
  return <>
    <div className="subhead">
      <h1>Next session</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} className={key===region?"chosen":""} onClick={()=>{setRegion(key);reset()}}>{label}</button>)}</div>
    </div>
    <p>Ranked by estimated probability of closing higher on the next trading day. A high rank can still mean a probability below 50%.</p>
    {error?<p>Next-session results are unavailable. Five-day results are still available on each Indian share page.</p>:!data?<p>Loading estimates…</p>:<>
      <section className="rank-summary">
        <div><small>Top 10 closed higher</small><h2>{percent(data.topRate)}</h2><small>{fmt(data.topCount,0)} past estimates</small></div>
        <div><small>All listings · Up rate</small><h2>{percent(data.upRate)}</h2><small>{fmt(data.count,0)} observations</small></div>
        <div><small>Direction accuracy</small><h2>{percent(data.accuracy)}</h2><small>Majority baseline {percent(data.baseline)}</small></div>
        <div><small>Historical test · 90 sessions</small><h3>{us?"US sample":"NSE and BSE"}</h3><small>{day(data.start)} – {day(data.end)}</small></div>
      </section>
      <section className="ranks">
        <div className="subhead"><h3>Highest estimates · {day(data.asOf)}</h3><small>{fmt(data.rows.length,0)} eligible {us?"of "+Object.keys(data.companies).length+" US-listed companies":"Indian listings"}</small></div>
        <div className="subhead rankfilters">
          {!us&&<div className="sizes">{["","NSE","BSE","SME"].map(v=><button key={v} className={v===filter?"active":""} onClick={()=>{choose(v);more(10)}}>{v||"All"}</button>)}</div>}
          <label><Search size={15}/><input placeholder="Find in rankings" value={query} onChange={e=>{search(e.target.value);more(10)}}/></label>
        </div>
        <Disclaimer/>
        <div className="scroll"><table><thead><tr><th>Rank</th><th>Company</th><th>{us?"30 sessions":"Exchange"}</th><th>Close</th><th>Daily move</th><th>Chance up</th></tr></thead>
          <tbody>{rows.slice(0,limit).map(({stock:s,p,rank})=><tr key={s.symbol}>
            <td>{rank}</td><td>{us?<strong>{s.symbol}</strong>:<button className="link" data-venue={s.exchange||"NSE"} onClick={()=>open(s)}>{s.ticker||s.symbol}<ArrowUpRight size={14}/></button>}<small>{s.name}</small></td>
            <td>{us?<Spark stock={s}/>:<>{s.exchange||"NSE"} {s.sme?"SME":""}</>}</td>
            <td>{us?"$":"₹"}{fmt(s.price)}</td><td className={tone(s.move)}>{pct(s.move)}</td>
            <td><strong>{percent(p)}</strong><div className="chance-line"><b style={{width:percent(p)}}/></div></td>
          </tr>)}</tbody></table></div>
        {!rows.length&&<p>No eligible match. A model score needs 61 valid sessions, positive volume and the latest close.</p>}
        {limit<rows.length&&<button className="btn" onClick={()=>more(limit+25)}>Show more</button>}
        <details><summary>How to read these rankings</summary><p>The one-day logistic model uses recent returns, volatility, relative volume and moving averages. It is trained separately for each region using up to 420 sessions. The historical test holds out the last 90 completed forecasts with a one-session gap. Top 10 is the fraction of each day’s ten highest scores that finished higher, averaged across those dates. Filters keep the original ranks and region-wide statistics.</p>
        <p>{us?"This is a selected US-listed sample, including international companies.":"A company traded on both exchanges may appear twice. BSE and SME prices are unadjusted. Large price changes and trading gaps can exclude a share."} Past returns and the current roster can bias results. Model probabilities can be poorly calibrated.</p></details>
      </section>
    </>}
  </>
}
