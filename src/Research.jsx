import {useStatements,JumpLinks,Analysis} from "./Company"
import {PriceChart,PriceHistory} from "./Session"
import {Pin} from "./Watchlist"
import Quote,{useQuote} from "./Quote"
import {ShareForecast} from "./Forecast.jsx"
import {useState,useEffect,useContext} from "react"
import {ChevronDown,Plus,X,ArrowUpRight,ArrowDownRight} from "lucide-react"
import {applyHistory} from "./rollover"
import {CloseReport,useRevision,fmt,day,load,useData,ErrorBox,Disclaimer} from "./common"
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
export function GlobalShare({status,compare,data,error,ticker,select}){
  const symbols=Object.keys(data?.companies||{}).filter(k=>data.companies[k].chartFile).sort()
  if(error||data&&!symbols.length)return <section>Global share data is unavailable. Try again later.</section>
  if(!data)return <p>Loading US-listed shares…</p>
  const symbol=symbols.includes(ticker)?ticker:symbols[0]
  const company=data.companies[symbol]
  const stock={...company,symbol,file:company.chartFile,currency:"USD"}
  const picker=<select className="global-picker" aria-label="Global share" value={symbol} onChange={e=>select(e.target.value)}>
    {symbols.map(k=><option key={k} value={k}>{k} · {data.companies[k].name}</option>)}
  </select>
  return <Share key={symbol} stock={stock} status={status} picker={picker}
    compare={()=>compare({...stock,symbol:"US:"+symbol})}/>
}

export function Share({stock:s,choose,status,watch,compare,picker}){
  const us=s.currency==="USD", unit=us?"$":"₹"
  const symbol=us?"US:"+s.symbol:s.symbol
  const heading=picker||<div className="symbol-group"><button onClick={choose} className="symbol">{s.symbol}<ChevronDown size={20}/></button><Pin symbol={s.symbol} watch={watch}/></div>
  const {data,error}=useData(s.file,s.date)
  const bars=data?.bars
  const date=bars?.at(-1)?.[0]
  const market=us?"us":"india"
  const close=useContext(CloseReport)
  const asOf=[s.date,date,status?.daily?.[market],!us&&close?.latest].filter(Boolean).sort().at(-1)
  const {data:next,error:missing}=useData("next-"+market+".json",asOf)
  const [range,setRange]=useState("1D")
  const quote=useQuote(symbol,!!status&&!s.archiveOnly)
  const reports=useStatements(symbol,status?.statements)
  const row=data?.forecasts?.findLast(r=>r[0]===date)
  const prediction=<ShareForecast stock={s} data={next} quote={quote} asOf={asOf} error={missing} unit={unit}/>
  if(!s.file)return <><section>{heading}
    <p>{s.name} · BSE {s.code} · {s.isin}</p>
    {status&&<Quote quote={quote}/>}
    <p>No matching trades were found in the saved exchange records. Charts and estimates need valid price history.</p>
  </section>
    {reports&&<div className="share company-grid"><Analysis stock={s} data={reports}/></div>}</>
  if(!bars?.length)return <section>{heading}{prediction}{error||data?<ErrorBox/>:<p>Loading prices…</p>}</section>
  const final=bars.at(-1)
  return <>
    <div className="share company-grid">
      <div className="stack company-main">
        <section className="quote-panel">
          <div className="subhead">{heading}<small>{us?"US-listed · USD":<>{s.cap&&s.cap!==s.sector?s.cap+" · ":""}{s.sector} · {s.exchange||"NSE"} {s.series} {s.code}</>}</small></div>
          <p>{s.name}{s.archiveOnly?" · Historical prices only":s.exchange?" · Exchange prices"+(data.bars[0][0]<"2024-07-09"?" with earlier Yahoo Finance history":""):""}</p>
          <JumpLinks/>
          <Quote quote={quote} enabled={!!status&&!s.archiveOnly} bars={bars} unit={unit}>
            {bars.length>1&&<Ranges range={range} set={setRange}/>}
          </Quote>
          {prediction}
          <small>Saved history · {day(bars[0][0])} – {day(final[0])}</small>
          <PriceChart quote={quote} bars={bars} range={range} setRange={setRange} intraday={status?.intraday} symbol={symbol} unit={unit} compare={compare}/>
        </section>
        <PriceHistory bars={bars} unit={unit}/>
      </div>
      <div className="stack company-side">
        <Analysis stock={s} bars={bars} data={reports}/>
        {!us&&(data.pending||date<asOf?<section>Refreshing exchange estimates…</section>:<Meter row={row}/>)}
        <Disclaimer/>
      </div>
    </div>
  </>
}
export function Compare({group,add,remove,replace,intraday}){
  const close=useContext(CloseReport),revision=useRevision()
  const [range,set]=useState("1Y"),[data,update]=useState(),[error,fail]=useState(false)
  useEffect(()=>{
    let live=true;update(null);fail(false)
    Promise.all(group.map(async s=>({...applyHistory(s.file,await load(s.file),close),symbol:s.symbol}))).then(d=>{if(live)update(d)},()=>{if(live)fail(true)})
    return ()=>{live=false}
  },[group,close,revision])
  return <><h1>Compare shares</h1><p>Compare shares and indices over the same period. BSE and SME share prices are unadjusted.</p>
    <section><div className="subhead"><div className="controls">
      {group.map((s,i)=><button key={s.symbol} style={{color:colors[i]}} className="btn" title={(group.length===2?"Replace ":"Remove ")+s.symbol} onClick={()=>group.length===2?replace(i):remove(s)}>{s.symbol}{group.length>2?<X size={14}/>:<ChevronDown size={14}/>}</button>)}
      {group.length<5&&<button className="btn" onClick={add}><Plus size={15}/>Add share</button>}</div>
      <Ranges range={range} set={set}/></div>
      {error?<ErrorBox/>:data?<Chart comp={data} range={range} intraday={intraday}/>:<p>Loading…</p>}</section></>
}
