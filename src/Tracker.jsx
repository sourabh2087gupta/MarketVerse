import {useMemo,useState} from "react"
import {ArrowUpRight,CheckCircle2,XCircle,Search} from "lucide-react"
import {day,fmt,pct,tone,useData,ErrorBox} from "./common"
import {evaluate,summarize} from "./tracker.js"
import "./Tracker.css"

const price=n=>n==null?"—":fmt(n)
const rate=(n,total)=>total?fmt(100*n/total,1)+"%":"—"
const size=20
const filters=["All results","Correct","Incorrect","Uncertain","No forecast","Missing close"]

function Market({market,values,open}){
  const {move,prior,latest}=evaluate(values)
  return <button className="tr-market" onClick={()=>open(market)}>
    <span>{market.name} <ArrowUpRight size={15}/></span>
    <strong>{price(latest?.[1])} <em className={move==null?"":tone(move)}>{move==null?"":pct(move)}</em></strong>
    <small>Prior close {price(prior?.[1])} · Open {price(latest?.[0])}</small>
  </button>
}

function Score({rows,report}){
  const {correct,total,coverage,higher,binary}=summarize(rows)
  const legacy=report.version===1
  return <section className="tr-score">
    <div><small>Directional accuracy</small><strong>{rate(correct,total)}</strong>
      <span>{fmt(total,0)} calls graded</span></div>
    <div className="tr-breakdown">
      <div><span className="green">{fmt(correct,0)} correct</span><span className="red">{fmt(total-correct,0)} incorrect</span></div>
      <div className={total?"tr-meter filled":"tr-meter"}><div style={{width:(total?100*correct/total:0)+"%"}}/></div>
      <small>{fmt(rows.length-total,0)} ungraded · {fmt(rows.length,0)} listings</small>
    </div>
    <div className="tr-notes">
      <b>{!report.recordedAt?"No eligible forecast saved":legacy?"Earlier model · Up estimates only":"Saved before the session"}</b>
      <p>{!report.recordedAt?"Grading starts when a forecast saved before the open has a matching close.":
        (legacy?"We count Up estimates of 55% or more. Lower scores have no Down call.":"Up or Down requires at least 55%.")} Only calls with both closes count.</p>
      {coverage>0&&<details><summary>Compare all {fmt(coverage,0)} matched estimates</summary>
        <p>At a 50% cutoff for higher vs flat or lower, the model scored {rate(binary,coverage)}. Always choosing flat or lower scored {rate(coverage-higher,coverage)}. One session cannot establish reliability.</p>
      </details>}
    </div>
  </section>
}

function Row({row:r,us,open}){
  const s=r.stock
  const label=<><b>{s.ticker||s.symbol}</b> <small>{us?"US":s.exchange||"NSE"}</small></>
  const verdict=r.result==="Correct"?"green":r.result==="Incorrect"?"red":""
  return <tr>
    <td>{us||!s.file?label:<button onClick={()=>open(s)}>{label}<ArrowUpRight size={14}/></button>}<small title={s.name}>{s.name}</small></td>
    {[r.prior,r.latest].map((pair,i)=><td key={i} data-label={i?"Latest close":"Prior close"}>
      <b>{price(pair?.[1])}</b><small>Open {price(pair?.[0])}</small></td>)}
    <td data-label="Prediction">{r.prediction}
      {Number.isFinite(r.up)&&<small>{r.prediction==="Down"?"Down":"Up"} {rate(r.probability,1)}</small>}</td>
    <td data-label="Actual" className={r.move?tone(r.move):""}>{r.actual}
      {r.move!==null&&<small>{pct(r.move)}</small>}</td>
    <td data-label="Result"><span className={"tr-badge "+verdict}>
      {verdict==="green"?<CheckCircle2 size={14}/>:verdict==="red"?<XCircle size={14}/>:null}{r.result}</span></td>
  </tr>
}

function Results({report,stocks,markets,open,us}){
  const [query,search]=useState(""),[result,choose]=useState(filters[0]),[venue,setVenue]=useState(""),[page,go]=useState(0)
  const rows=useMemo(()=>stocks.filter(s=>Object.hasOwn(report.rows,s.symbol)).map(stock=>({
    stock,...evaluate(report.rows[stock.symbol])
  })).sort((a,b)=>Number(b.called)-Number(a.called)||(b.probability??-1)-(a.probability??-1)),[stocks,report])
  const q=query.trim().toUpperCase()
  const filtered=rows.filter(({stock:s,result:r})=>(!venue||(s.exchange||"NSE")===venue)&&(result===filters[0]||r===result)&&
    (!q||[s.symbol,s.name,s.code].join(" ").toUpperCase().includes(q)))
  const start=page*size
  const change=set=>e=>{set(e.target.value);go(0)}
  return <>
    <p className="tr-period">Latest close <b>{day(report.latest)}</b> · Prior close <b>{day(report.prior)}</b> · {us?"USD":"INR"}</p>
    <div className="tr-markets">{Object.entries(report.indices).map(([id,values])=>{
      const market=markets.find(m=>m.symbol===id)
      return market&&<Market key={id} {...{market,values,open}}/>
    })}</div>
    <Score {...{rows,report}}/>
    <section className="tr-list">
      <div className="subhead">
        <div><h3>Session results</h3><small>Actual direction compares the two closes. A dash means no price was recorded.</small></div>
        <div className="tr-tools">
          <label><Search size={16}/><input aria-label="Search session results" placeholder="Find a share" value={query} onChange={change(search)}/></label>
          {!us&&<select aria-label="Exchange" value={venue} onChange={change(setVenue)}><option value="">All exchanges</option><option>NSE</option><option>BSE</option></select>}
          <select aria-label="Result" value={result} onChange={change(choose)}>{filters.map(f=><option key={f}>{f}</option>)}</select>
        </div>
      </div>
      <table><thead><tr><th>Share</th><th>Prior close<small>{day(report.prior)}</small></th><th>Latest close<small>{day(report.latest)}</small></th><th>Prediction</th><th>Actual</th><th>Result</th></tr></thead>
        <tbody>{filtered.slice(start,start+size).map(row=><Row key={row.stock.symbol} {...{row,us,open}}/>)}</tbody></table>
      {!filtered.length&&<p>No matching shares. Try another result or search.</p>}
      <div className="tr-pages"><span aria-live="polite">{filtered.length?fmt(start+1,0)+"–"+fmt(Math.min(filtered.length,start+size),0)+" of ":""}{fmt(filtered.length,0)} shares</span>
        <button disabled={!page} onClick={()=>go(page-1)}>Previous</button><button disabled={start+size>=filtered.length} onClick={()=>go(page+1)}>Next</button></div>
    </section>
  </>
}

export default function Tracker({stocks,markets,open}){
  const [region,set]=useState("india")
  const us=region==="us"
  const {data:report,error}=useData("tracker-"+region+".json")
  const {data:sample,error:missing}=useData(us?"next-us.json":null)
  const directory=useMemo(()=>us?Object.entries(sample?.companies||{}).map(([symbol,s])=>({...s,symbol})):stocks,[us,stocks,sample])
  return <div className="tracker">
    <div className="subhead"><h1>Forecast Tracker</h1><div className="ranges">
      {["india","us"].map(r=><button key={r} className={region===r?"chosen":""} onClick={()=>set(r)}>{r==="india"?"India":"US-listed sample"}</button>)}
    </div></div>
    {error||(us&&missing)?<ErrorBox/>:!report||!directory.length?<p>Loading completed sessions…</p>:
      <Results key={region} {...{report,markets,open,us}} stocks={directory}/>}
  </div>
}
