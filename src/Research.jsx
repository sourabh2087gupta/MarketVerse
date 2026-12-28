import {useStatements,JumpLinks,Analysis,Peers,sectorPeers} from "./Company"
import {PriceChart,PriceHistory} from "./Session"
import {Pin} from "./Watchlist"
import Quote from "./Quote"
import {useState,useEffect,useMemo} from "react"
import {Play,ChevronDown,Plus,X,History,ArrowUpRight,ArrowDownRight,RotateCcw} from "lucide-react"
import {fmt,pct,day,tone,load,useData,ErrorBox,Disclaimer,reduced} from "./common"
import {Chart,Ranges,colors} from "./Charts"

const percent=n=>fmt(n*100,2)+"%"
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
export function Share({stock:s,stocks,choose,status,watch,compare,open,pair}){
  const heading=<div className="symbol-group"><button onClick={choose} className="symbol">{s.symbol}<ChevronDown size={20}/></button><Pin symbol={s.symbol} watch={watch}/></div>
  const {data,error}=useData(s.file)
  const {data:next}=useData("next-india.json")
  const position=next?.rows.findIndex(r=>r[0]===s.symbol)??-1
  const [range,setRange]=useState("6M"), [at,pick]=useState(""),[step,setStep]=useState(0)
  const reports=useStatements(s.symbol,status?.statements)
  const peers=useMemo(()=>sectorPeers(stocks,s),[stocks,s])
  const row=data?.forecasts.findLast(r=>r[0]===s.date)
  const session=data?.bars.findIndex(r=>r[0]===at)
  const bars=useMemo(()=>at?data.bars.slice(0,session+1+step):data?.bars,[data,at,session,step])
  useEffect(()=>{
    if(!step||step>=5)return
    const timer=setTimeout(()=>setStep(step+1),440)
    return ()=>clearTimeout(timer)
  },[step])
  if(!s.file)return <><section>{heading}
    <p>{s.name} · BSE {s.code} · {s.isin}</p>
    {status&&<Quote stock={s}/>}
    <p>No matching trades were found in the saved exchange records. Charts and estimates need valid price history.</p>
  </section>
    {reports&&<div className="share company-grid"><Analysis stock={s} data={reports}/></div>}</>
  if(error)return <ErrorBox/>
  if(!data)return <div className="center">Loading prices…</div>
  const recent=data.bars.slice(0,-5)
  const final=bars.at(-1)
  const select=d=>{pick(d);setStep(0)}
  return <>
    <div className="share company-grid">
      <div className="stack company-main">
        <section className="quote-panel">
          <div className="subhead">{heading}<small>{s.cap&&s.cap!==s.sector?s.cap+" · ":""}{s.sector} · {s.exchange||"NSE"} {s.series} {s.code}</small></div>
          <p>{s.name}{s.archiveOnly?" · Historical prices only":s.exchange?" · Exchange prices"+(data.bars[0][0]<"2024-07-09"?" with earlier Yahoo Finance history":""):""}</p>
          <JumpLinks peers={!at&&peers.length>0&&s.move!=null}/>
          <Quote stock={s} enabled={!!status&&!at&&!s.archiveOnly} bars={bars}>
            {bars.length>1&&<Ranges range={range} set={setRange}/>}
          </Quote>
          <small>Daily history · {day(bars[0][0])} – {day(final[0])}</small>
          <PriceChart bars={bars} range={range} setRange={setRange} intraday={!at&&status?.intraday} symbol={s.symbol} compare={!at&&compare}/>
        </section>
        <PriceHistory bars={bars}/>
        <section className="machine"><div className="subhead"><h3><History size={19}/>Time machine</h3>
          <button disabled={!at} onClick={()=>select("")}><RotateCcw size={14}/>Latest</button></div>
          {recent.length?<><p>Pick a past session. Play reveals the next five closes.</p>
            <div className="controls">
              <input type="date" aria-label="Past session" min={recent[0][0]} max={recent.at(-1)[0]} value={at}
                onChange={e=>{const d=e.target.value;if(d)select(recent.findLast(r=>r[0]<=d)?.[0]||recent[0][0])}}/>
              <button className="primary" disabled={step>0&&step<5} onClick={()=>{
                if(!at)pick(recent.at(-1)[0])
                setStep(reduced()?5:1)
              }}><Play size={15}/>{step===5?"Replay":"Play"}</button>
              {step===5?<strong className={tone(final[4]-data.bars[session][4])}>Five-session move {pct(100*(final[4]/data.bars[session][4]-1))}</strong>:step>0?<small>Day {step} of 5</small>:null}
            </div><small>Non-trading dates use the previous available session.</small></>:<p>No completed replays yet.</p>}
        </section>
      </div>
      <div className="stack company-side">
        <Analysis stock={s} bars={bars} data={reports} replay={!!at}/>
        {!at&&(data.pending?<section>Refreshing exchange estimates…</section>:<Meter row={row}/>)}
        {!at&&position>=0&&next.asOf===s.date&&<section>
          <h3>Next session</h3><small>Based on the {day(s.date)} close · An estimate, not a guarantee</small><p>{percent(next.rows[position][1])} chance of a higher close · Rank {fmt(position+1,0)} of {fmt(next.rows.length,0)} Indian listings</p>
          <a className="link" href="#next">See next-session rankings →</a>
          <Disclaimer/>
        </section>}
      </div>
    </div>
    {!at&&<div className="company-grid report-grid">
      {peers.length>0&&s.move!=null&&<Peers stock={s} {...{peers,open,pair}}/>}
    </div>}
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
