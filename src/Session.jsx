import {useState,useRef,useEffect} from "react"
import {CandlestickChart,ChartLine,Columns3,Maximize2,Minimize2} from "lucide-react"
import {day,fmt,pct} from "./common"
import {Chart,Ranges} from "./Charts"
import {priceRange,averages} from "./priceHistory"
import "./session.css"
import {sessionRows} from "./sessionRows"
import {clockTime} from "./marketQuotes"

function Sessions({bars,unit,quote}){
  const {rows,kind}=sessionRows(bars,quote)
  const label={trading:"In session",provisional:"Provisional",stale:"Last received",saved:"Latest close"}[kind]
  const pending=kind!=="saved"
  return <div className="session-wrap">
    {pending&&<div className="session-update" role="status">
      <span>{kind==="trading"?"Market open":kind==="stale"?"Waiting for quote":"Close pending"} · {clockTime(quote)}</span>
      <small>{kind==="trading"?"Latest price until close":"Updates when daily records arrive"}</small>
    </div>}
    <table className="sessions" aria-label="Latest and previous trading sessions">
      <thead><tr><th>Session · {unit}</th><th>Open</th><th>High</th><th>Low</th><th>{pending?"Last / Close":"Close"}</th></tr></thead>
      <tbody>{rows.map(([date,o,h,l,c],i)=>
        <tr key={date} className={!i&&pending?"forming":""}><th scope="row">{!i?label:pending&&i===1?"Latest close":"Prior close"}<small>{day(date)}</small></th>
          <td>{fmt(o)??"—"}</td><td className="green">{fmt(h)??"—"}</td><td className="red">{fmt(l)??"—"}</td><td>{fmt(c)}</td>
        </tr>)}</tbody>
    </table>
  </div>
}

export function PriceChart({bars,range,compare,symbol,intraday,unit="₹",setRange,quote}){
  const [line,setLine]=useState(false),[selection,toggle]=useState({line:[],candles:[]})
  const panel=useRef(null),[full,expand]=useState(false)
  useEffect(()=>{
    const sync=()=>expand(document.fullscreenElement===panel.current)
    const escape=e=>{
      if(e.key==="Escape"&&full){
        e.preventDefault()
        expand(false)
      }
    }
    document.addEventListener("fullscreenchange",sync)
    document.addEventListener("keydown",escape)
    return ()=>{
      document.removeEventListener("fullscreenchange",sync)
      document.removeEventListener("keydown",escape)
    }
  },[full])
  async function resize(){
    if(full){
      expand(false)
      if(document.fullscreenElement===panel.current)await document.exitFullscreen()
    }else{
      expand(true)
      try{await panel.current.requestFullscreen?.()}catch{/* CSS expansion on phones */}
    }
  }
  const mode=line?"line":"candles", average=selection[mode]
  function flip(n){
    toggle({...selection,[mode]:average.includes(n)?average.filter(d=>d!==n):[...average,n]})
  }
  return <div ref={panel} className={"price-chart"+(full?" expanded":"")}>
    {full?<div className="subhead chart-caption"><div><strong>{symbol}</strong> · {unit} <small>History from {day(bars[0][0])} · Latest {day(bars.at(-1)[0])}</small></div>
      <Ranges range={range} set={setRange}/></div>:<Sessions bars={bars} unit={unit} quote={quote}/>}
    {bars.length===1&&<p>One session available · Volume {fmt(bars[0][5],0)}. No previous close available.</p>}
    <div className="subhead plot-tools">
      <div className="plot-type">
        <button aria-pressed={!line} onClick={()=>setLine(false)}><CandlestickChart size={15}/>Candles</button>
        <button aria-pressed={line} onClick={()=>setLine(true)}><ChartLine size={15}/>Line</button>
      </div>
      {setRange&&<button className="chart-expand" onClick={resize} aria-label={full?"Exit full screen":"Full screen"}>
        {full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}<span>{full?"Exit full screen":"Full screen"}</span></button>}
      {!full&&compare&&bars.length>1&&<button className="compare-link" onClick={compare}><Columns3 size={15}/>Compare</button>}
    </div>
    {range!=="1D"&&<div className="ma-switches" role="group" aria-label="Daily moving averages">
      {averages.map(({days,color})=>{
        const enabled=bars.length>=days
        const value=enabled?bars.slice(-days).reduce((total,r)=>total+r[4],0)/days:null
        return <button key={days} disabled={!enabled} aria-label={days+" SMA"} style={{"--ma":color}}
          title={enabled?"Simple average of "+days+" recorded closes":"Needs "+days+" closing prices"}
          aria-pressed={enabled&&average.includes(days)} onClick={()=>flip(days)}>
          <span>{enabled&&average.includes(days)?"✓ ":""}{days} SMA</span><b>{enabled?fmt(value):"—"}</b>
        </button>
      })}
    </div>}
    <Chart {...{bars,range,line,average,symbol,intraday}}/>
  </div>
}

export function PriceHistory({bars,unit="₹"}){
  const {low,high,first,short,position}=priceRange(bars)
  const last=bars.at(-1)
  return <section id="history" tabIndex={-1} className="history-summary">
    <div className="subhead"><h3>{short?"Available range":"52-week range"}</h3>
      <small>{day(first)} – {day(last[0])}</small></div>
    <div className="extremes">
      <span>Low <strong>{unit}{fmt(low[3])}</strong><small>{day(low[0])}</small></span>
      <span>Close <strong>{unit}{fmt(last[4])}</strong></span>
      <span>High <strong>{unit}{fmt(high[2])}</strong><small>{day(high[0])}</small></span>
    </div>
    <div className="extent"><span style={{left:position+"%"}}/></div>
  </section>
}
