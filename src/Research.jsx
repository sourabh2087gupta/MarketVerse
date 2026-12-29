import {useStatements,JumpLinks,Analysis} from "./Company"
import {PriceChart,PriceHistory} from "./Session"
import {Pin} from "./Watchlist"
import Quote,{useQuote} from "./Quote"
import {ShareForecast} from "./Forecast.jsx"
import {useState,useEffect} from "react"
import {ChevronDown,Plus,X,ArrowUpRight,ArrowDownRight} from "lucide-react"
import {fmt,day,load,useData,ErrorBox,Disclaimer} from "./common"
import {Chart,Ranges,colors} from "./Charts"

function Meter({row}){
  if(!row)return <section><h3>Estimate unavailable</h3><p>The model needs at least 61 consecutive price sessions with valid volume and market data. A recent listing, gap or extreme price change can interrupt that history.</p></section>
  const [date,p,vol,reasons]=row
  return <section className="meter">
    <div className="subhead"><h3>Five-day estimate</h3><small>{day(date)}</small></div>
    <div className="dial" style={{"--chance":p*360+"deg"}}><div><strong>{fmt(p*100,1)}%</strong><small>chance up</small></div></div>
    <p>Probability of a higher close in five trading sessions.</p>
    <div className="risk"><span>Daily risk</span><strong>{vol>=2?"High":vol>=1?"Moderate":"Low"} · {fmt(vol)}% volatility</strong></div>
    <h4>Largest model influences</h4>
    {reasons.map(([name,effect])=><div className="reason" key={name}>{name}{effect>=0?<span className="green"><ArrowUpRight size={16}/>Raises</span>:<span className="red"><ArrowDownRight size={16}/>Lowers</span>}</div>)}
    <Disclaimer/>
  </section>
}
export function Share({stock:s,choose,status,watch,compare}){
  const heading=<div className="symbol-group"><button onClick={choose} className="symbol">{s.symbol}<ChevronDown size={20}/></button><Pin symbol={s.symbol} watch={watch}/></div>
  const {data,error}=useData(s.file)
  const {data:next}=useData("next-india.json")
  const position=next?.rows.findIndex(r=>r[0]===s.symbol)??-1
  const [range,setRange]=useState("1D")
  const quote=useQuote(s.symbol,!!status&&!s.archiveOnly)
  const reports=useStatements(s.symbol,status?.statements)
  const row=data?.forecasts.findLast(r=>r[0]===s.date)
  const bars=data?.bars
  if(!s.file)return <><section>{heading}
    <p>{s.name} · BSE {s.code} · {s.isin}</p>
    {status&&<Quote quote={quote}/>}
    <p>No matching trades were found in the saved exchange records. Charts and estimates need valid price history.</p>
  </section>
    {reports&&<div className="share company-grid"><Analysis stock={s} data={reports}/></div>}</>
  if(error)return <ErrorBox/>
  if(!data)return <div className="center">Loading prices…</div>
  const final=bars.at(-1)
  return <>
    <div className="share company-grid">
      <div className="stack company-main">
        <section className="quote-panel">
          <div className="subhead">{heading}<small>{s.cap&&s.cap!==s.sector?s.cap+" · ":""}{s.sector} · {s.exchange||"NSE"} {s.series} {s.code}</small></div>
          <p>{s.name}{s.archiveOnly?" · Historical prices only":s.exchange?" · Exchange prices"+(data.bars[0][0]<"2024-07-09"?" with earlier Yahoo Finance history":""):""}</p>
          <JumpLinks/>
          <Quote quote={quote} enabled={!!status&&!s.archiveOnly} bars={bars}>
            {bars.length>1&&<Ranges range={range} set={setRange}/>}
          </Quote>
          <small>Saved history · {day(bars[0][0])} – {day(final[0])}</small>
          <PriceChart quote={quote} bars={bars} range={range} setRange={setRange} intraday={status?.intraday} symbol={s.symbol} compare={compare}/>
        </section>
        <PriceHistory bars={bars}/>
      </div>
      <div className="stack company-side">
        <Analysis stock={s} bars={bars} data={reports}/>
        {(data.pending?<section>Refreshing exchange estimates…</section>:<Meter row={row}/>)}
        {position>=0&&next.asOf===s.date&&<section>
          <ShareForecast stock={s} data={next} probability={next.rows[position][1]} enabled={!!status}/>
          <Disclaimer/>
        </section>}
      </div>
    </div>
  </>
}
export function Compare({group,add,remove,replace,intraday}){
  const [range,set]=useState("1Y"),[data,update]=useState(),[error,fail]=useState(false)
  useEffect(()=>{
    let live=true;update(null);fail(false)
    Promise.all(group.map(async s=>({...await load(s.file),symbol:s.symbol}))).then(d=>{if(live)update(d)},()=>{if(live)fail(true)})
    return ()=>{live=false}
  },[group])
  return <><h1>Compare shares</h1><p>Compare shares and indices over the same period. BSE and SME share prices are unadjusted.</p>
    <section><div className="subhead"><div className="controls">
      {group.map((s,i)=><button key={s.symbol} style={{color:colors[i]}} className="btn" title={(group.length===2?"Replace ":"Remove ")+s.symbol} onClick={()=>group.length===2?replace(i):remove(s)}>{s.symbol}{group.length>2?<X size={14}/>:<ChevronDown size={14}/>}</button>)}
      {group.length<5&&<button className="btn" onClick={add}><Plus size={15}/>Add share</button>}</div>
      <Ranges range={range} set={set}/></div>
      {error?<ErrorBox/>:data?<Chart comp={data} range={range} intraday={intraday}/>:<p>Loading…</p>}</section></>
}
