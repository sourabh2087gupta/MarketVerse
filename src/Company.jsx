import {useEffect,useRef,useState} from "react"
import {ArrowUpRight,ArrowDown,ChevronLeft,ChevronRight,ChartNoAxesCombined,Check,Minus,ChartColumn,Users} from "lucide-react"
import {fmt,day,pct,tone,reduced} from "./common"
import {companyNotes,priceNotes,money} from "./analysis"
import "./company.css"

export function useStatements(symbol,enabled){
  const [saved,set]=useState(null)
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    fetch("./api/statements?symbol="+encodeURIComponent(symbol),{signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(!controller.signal.aborted)set({symbol,data:data?.annual?data:null})})
      .catch(()=>{if(!controller.signal.aborted)set({symbol,data:null})})
    return ()=>controller.abort()
  },[symbol,enabled])
  return !enabled?null:saved?.symbol===symbol?saved.data:undefined
}

function jump(id){
  const el=document.getElementById(id)
  el?.focus({preventScroll:true})
  el?.scrollIntoView({behavior:reduced()?"instant":"smooth",block:"start"})
}

export function JumpLinks({financials,peers}){
  return <div className="company-links">
    <button onClick={()=>jump("analysis")}>Pros &amp; cons</button>
    {financials&&<button onClick={()=>jump("results")}>Financials</button>}
    {peers&&<button onClick={()=>jump("peers")}>Peers</button>}
    <button onClick={()=>jump("history")}>Price history</button>
  </div>
}

function Source({data}){
  return <small className="source">
    <a href={"https://finance.yahoo.com/quote/"+encodeURIComponent(data.ticker)+"/financials/"} target="_blank" rel="noreferrer">Yahoo Finance <ArrowUpRight size={13}/></a>
    {data.stale?"Cached on ":"Checked "}{day(data.checked)}
  </small>
}

export function Analysis({stock,bars,data,replay}){
  const [prices,select]=useState(false)
  const company=data&&companyNotes(data.annual,stock.sector==="Financial Services",data.currency)
  const showing=!!company&&!prices&&!replay
  const notes=showing?company:bars?.length?priceNotes(bars):null
  return <section className="analysis" id="analysis" tabIndex={-1}>
    <div className="subhead">
      <h2>Analysis</h2>
      {company&&!replay&&bars?.length>0&&<div className="switcher">
        <button aria-pressed={showing} onClick={()=>select(false)}>Company</button>
        <button aria-pressed={!showing} onClick={()=>select(true)}>Price</button>
      </div>}
    </div>
    {showing?<p>Year ended {day(notes.last)} · Compared with {day(notes.first)}</p>:
      <p>{replay?"Replay":data===undefined?"Checking company reports…":!company?"Comparable annual reports unavailable.":""}
      {notes&&<> Price history · {day(notes.first)} – {day(notes.last)}</>}</p>}
    {notes?<div className="aspects">
      {[[notes.pros,"Pros",Check],[notes.cons,"Cons",Minus]].map(([lines,title,Icon])=>
        <div key={title}>
          <h3><Icon size={18} strokeWidth={2.4}/>{title}</h3>
          {lines.length?<ul>{lines.map(line=><li key={line}>{line.split(/((?:₹|US\$)[\d,]+(?:\.\d+)?(?: crore| lakh| million)?|[−-]?[\d.]+%)/g).map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)}</li>)}</ul>:
            <p>{!showing&&bars.length<2?"A second close is needed.":showing?"No "+(title==="Pros"?"improvements":"declines")+" stood out in the annual figures checked.":"No "+(title==="Pros"?"gains":"declines")+" appeared in the price checks."}</p>}
        </div>)}
    </div>:<p>There isn’t enough history to summarize this listing.</p>}
    {showing?<><button className="report-jump" onClick={()=>jump("results")}>Explore financials <ArrowDown size={15}/></button>
      <Source data={data}/></>:<small>These observations describe past prices. Trading gaps and corporate actions can affect the changes.</small>}
  </section>
}

const fields=[
  ["sales","Operating revenue"],["profit","Net profit"],["operating","Operating income"],
  ["margin","Net margin (%)"],["cashFlow","Operating cash flow"],["debt","Total debt"],["cash","Cash & equivalents"],["equity","Shareholders’ equity"]
]
const month=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{month:"short",year:"numeric"})

export function Financials({data}){
  const [quarter,choose]=useState(false),[selected,set]=useState("profit")
  const usd=data.currency==="USD"
  const display=n=>!Number.isFinite(n)?"—":usd?(n/1e6).toLocaleString("en-US",{maximumFractionDigits:2}):fmt(n/1e7,Math.abs(n)>=1e10?0:2)
  const quarterly=quarter||!data.annual.length
  const all=(quarterly?data.quarterly:data.annual).map(row=>({...row,
    margin:row.sales>0&&Number.isFinite(row.profit)?100*row.profit/row.sales:null}))
  const container=useRef(null)
  const [capacity,resize]=useState(3),[offset,move]=useState(0)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize(Math.max(2,Math.floor((entry.contentRect.width-(entry.contentRect.width<480?96:160))/88))))
    observer.observe(container.current)
    return ()=>observer.disconnect()
  },[])
  const oldest=Math.max(0,all.length-capacity)
  const first=oldest-Math.min(oldest,offset)
  const rows=all.slice(first,first+capacity)
  const visible=fields.filter(([key])=>all.some(r=>Number.isFinite(r[key])))
  const [key,label]=visible.find(([id])=>id===selected)||visible[0]
  const values=rows.map(r=>r[key]).filter(Number.isFinite)
  const hi=Math.max(0,...values),lo=Math.min(0,...values)
  const span=hi-lo||1,zero=100*(-lo/span)
  const value=(id,n,exact=false)=>id==="margin"?Number.isFinite(n)?fmt(n)+"%":"—":exact?money(n,data.currency):display(n)
  return <section ref={container} id="results" tabIndex={-1} className="results">
    <div className="subhead">
      <h2><ChartColumn size={20}/>Financials</h2>
      <div className="switcher">
        <button disabled={!data.annual.length} aria-pressed={!quarterly} onClick={()=>{move(0);choose(false)}}>Annual</button>
        <button disabled={!data.quarterly.length} aria-pressed={quarterly} onClick={()=>{move(0);choose(true)}}>Quarterly</button>
      </div>
    </div>
    <p>{usd?"USD million":"₹ crore"} · Select a row to chart its history.</p>
    <div className="subhead"><h3>{label}</h3>
      {oldest>0&&<div className="period-pages">
        <button aria-label="Earlier periods" disabled={first===0} onClick={()=>move(Math.min(oldest,offset+capacity))}><ChevronLeft size={18}/></button>
        <small>{first+1}–{first+rows.length} of {all.length}</small>
        <button aria-label="Later periods" disabled={first===oldest} onClick={()=>move(Math.max(0,Math.min(oldest,offset)-capacity))}><ChevronRight size={18}/></button>
      </div>}
    </div>
    <div className="bar-plot" aria-label={label+" by period"}>
      {rows.map(r=>{
        const v=r[key],valid=Number.isFinite(v)
        return <div key={r.date} title={day(r.date)+" · "+value(key,v,true)}>
          <b>{value(key,v)}</b>
          <div className="bar-track">
            <span style={{bottom:zero+"%"}}/>
            {valid&&<div className={v<0?"negative":""} style={{height:100*Math.abs(v)/span+"%",bottom:(zero+Math.min(0,v)*100/span)+"%"}}/>}
          </div>
          <small>{month(r.date)}</small>
        </div>
      })}
    </div>
    <div className="scroll"><table>
      <thead><tr><th>Period ending</th>{rows.map(r=><th key={r.date}>{month(r.date)}</th>)}</tr></thead>
      <tbody>{visible.map(([id,title])=><tr key={id} className={key===id?"highlight":""}>
        <th scope="row"><button aria-pressed={key===id} onClick={()=>set(id)}>{title}</button></th>
        {rows.map(r=><td key={r.date} title={value(id,r[id],true)}>{value(id,r[id])}</td>)}
      </tr>)}</tbody>
    </table></div>
    <small>Figures are rounded. A dash marks a missing value. Periods without reports are omitted.</small>
    <Source data={data}/>
  </section>
}

export function sectorPeers(stocks,s){
  if(!s.sector||/^(Other|BSE|NSE)/.test(s.sector))return []
  return stocks.filter(p=>p.file&&p.sector===s.sector&&p.date===s.date&&p.symbol!==s.symbol&&
    (p.exchange||"NSE")===(s.exchange||"NSE")&&Number.isFinite(p.move))
    .sort((a,b)=>Number(b.cap===s.cap)-Number(a.cap===s.cap)||a.symbol.localeCompare(b.symbol))
    .slice(0,12)
}

export function Peers({stock,peers,pair,open}){
  const [more,set]=useState(false)
  return <section id="peers" tabIndex={-1}>
    <h2><Users size={20}/>Sector peers</h2>
    <p>{stock.sector} · {stock.exchange||"NSE"} · {day(stock.date)}</p>
    <div className="scroll"><table><thead><tr><th>Listing</th><th>Close</th><th>Change</th><th>Chart</th></tr></thead>
      <tbody>{[stock,...peers.slice(0,more?12:4)].map(p=><tr key={p.symbol} className={p===stock?"highlight":""}>
        <td>{p===stock?<strong>{p.symbol}</strong>:<button onClick={()=>open(p)}>{p.symbol}</button>}<small>{p.name}</small></td>
        <td>₹{fmt(p.price)}</td><td className={p.move?tone(p.move):""}>{p.move==null?"—":pct(p.move)}</td>
        <td>{p===stock?"Selected":<button title={"Compare with "+p.symbol} aria-label={"Compare with "+p.symbol} onClick={()=>pair(p)}><ChartNoAxesCombined size={18}/></button>}</td>
      </tr>)}</tbody></table></div>
    <div className="subhead"><small>Companies of the same size appear first, then others alphabetically.</small>
      {peers.length>4&&<button className="link" onClick={()=>set(!more)}>{more?"Show fewer":"Show more peers"}</button>}</div>
  </section>
}
