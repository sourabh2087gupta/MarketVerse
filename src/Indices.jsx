import {useState,useEffect,useRef} from "react"
import {ArrowLeft,ArrowUpRight,ChevronDown,ChevronUp,Maximize2,Minimize2} from "lucide-react"
import {Spark,day,fmt,pct,tone,useData,ErrorBox} from "./common"
import {Ranges} from "./Charts"
import {PriceChart} from "./Session"
import {priceRange,startOfRange} from "./priceHistory"
import "./indices.css"

export function Indices({markets,open}){
  const [region,filter]=useState("Highlights"),[expanded,show]=useState(false)
  const items=markets.filter(s=>["India","Global"].includes(s.region)&&(region==="Highlights"||s.region===region))
  return <div className="indices">
    <div className="subhead">
      <h2>Indices</h2>
      <div className="sizes">{["Highlights","India","Global"].map(r=><button key={r} aria-pressed={r===region}
        className={r===region?"active":""} onClick={()=>{filter(r);show(r!=="Highlights")}}>{r}</button>)}</div>
      {items.length>5&&<button className="all-markets" onClick={()=>show(!expanded)} aria-expanded={expanded}>
        {expanded?<>Show less <ChevronUp size={15}/></>:<>View all {items.length} <ChevronDown size={15}/></>}</button>}
    </div>
    <div className={"markets"+(expanded?" expanded":"")}>{items.slice(0,expanded?items.length:5).map(s=>
      <button key={s.symbol} onClick={()=>open(s)} title={s.name+" · "+day(s.date)}>
        <div><small>{s.name}</small><strong>{fmt(s.price)}</strong><em className={tone(s.move)}>{pct(s.move)}</em></div>
        <Spark stock={s}/><ArrowUpRight size={13}/></button>)}</div>
    {!items.length&&<p>Index histories unavailable. Run python -m pipeline.benchmarks to refresh.</p>}
  </div>
}

export function MarketDetail({market,intraday,compare}){
  const [range,set]=useState("6M"),[full,toggle]=useState(false)
  const panel=useRef(null)
  const {data,error}=useData(market.file)
  useEffect(()=>{
    const sync=()=>toggle(document.fullscreenElement===panel.current)
    const escape=e=>{if(e.key==="Escape")toggle(false)}
    document.addEventListener("fullscreenchange",sync)
    document.addEventListener("keydown",escape)
    return ()=>{document.removeEventListener("fullscreenchange",sync);document.removeEventListener("keydown",escape)}
  },[])
  async function expand(){
    if(full){
      if(document.fullscreenElement===panel.current)await document.exitFullscreen()
      toggle(false)
    }else{
      try{await panel.current.requestFullscreen()}catch{toggle(true)}
    }
  }
  if(error)return <ErrorBox/>
  if(!data)return <div className="center">Loading {market.name}…</div>
  const {bars}=data,last=bars.at(-1),change=last[4]-bars.at(-2)[4]
  const {low,high,first,short,position}=priceRange(bars)
  const index=["India","Global"].includes(market.region)
  const unit=index?"pts":market.region==="Commodity"?"USD":"₹"
  return <div ref={panel} className={"market-detail"+(full?" is-full":"")}>
    <div className="subhead">
      <a href="#dashboard"><ArrowLeft size={16}/>Overview</a>
      <button className="btn" onClick={expand}>{full?<><Minimize2 size={15}/>Exit full screen</>:<><Maximize2 size={15}/>Full screen</>}</button>
    </div>
    <section>
      <div className="subhead">
        <div><small>{market.market} · {index?"Index":market.region} · {market.symbol}</small><h1>{market.name}</h1></div>
        <div className="detail-price"><strong>{fmt(last[4])}</strong> <small>{unit}</small>
          <em className={tone(change)}>{change>0?"+":""}{fmt(change)} ({pct(change/bars.at(-2)[4]*100)})</em></div>
      </div>
      <div className="subhead detail-periods"><small>Latest daily record · {day(last[0])}</small>
        <Ranges range={range} set={set}/></div>
      <PriceChart bars={bars} range={range} compare={!full&&compare} unit={unit} intraday={intraday} symbol={market.symbol}/>
    </section>
    <section className="index-stats">
      <div><div className="subhead"><h3>{short?"Available range":"52-week range"}</h3><small>Since {day(first)}</small></div>
        <div className="extremes"><span>Low <strong>{fmt(low[3])}</strong>{day(low[0])}</span>
        <span>High <strong>{fmt(high[2])}</strong>{day(high[0])}</span></div>
        <div className="extent"><span style={{left:position+"%"}}/></div>
      </div>
      <div><h3>Performance</h3><div className="period-returns">
        {["1W","1M","3M","6M","1Y"].map(r=>{
          const start=startOfRange(last[0],r)
          const base=bars.findLast(b=>b[0]<=start)
          const value=base?100*(last[4]/base[4]-1):null
          return <button key={r} aria-pressed={range===r} onClick={()=>set(r)} title={base?"From "+day(base[0]):"Insufficient history"}>
            {r}<strong className={value==null?"":tone(value)}>{value==null?"—":pct(value)}</strong></button>
        })}
      </div></div>
    </section>
  </div>
}
