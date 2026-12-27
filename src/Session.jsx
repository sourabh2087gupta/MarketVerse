import {useState} from "react"
import {CandlestickChart,ChartLine,Columns3} from "lucide-react"
import {day,fmt,pct} from "./common"
import {Chart} from "./Charts"
import {priceRange,averages} from "./priceHistory"
import "./session.css"

function Sessions({bars,unit}){
  return <div className="session-wrap">
    <table className="sessions" aria-label="Latest and previous trading sessions">
      <thead><tr><th>Session · {unit}</th><th>Open</th><th>High</th><th>Low</th><th>Close</th></tr></thead>
      <tbody>{bars.slice(-2).reverse().map(([date,o,h,l,c],i)=>
        <tr key={date}><th scope="row">{i?"Previous":"Latest"}<small>{day(date)}</small></th>
          <td>{fmt(o)}</td><td className="green">{fmt(h)}</td><td className="red">{fmt(l)}</td><td>{fmt(c)}</td>
        </tr>)}</tbody>
    </table>
  </div>
}

export function PriceChart({bars,range,compare,symbol,intraday,unit="₹",candles=false}){
  const [line,setLine]=useState(!candles),[selection,toggle]=useState({line:[],candles:averages.map(a=>a.days)})
  const mode=line?"line":"candles", average=selection[mode]
  function flip(n){
    toggle({...selection,[mode]:average.includes(n)?average.filter(d=>d!==n):[...average,n]})
  }
  return <>
    <Sessions bars={bars} unit={unit}/>
    {bars.length===1&&<p>One session available · Volume {fmt(bars[0][5],0)}. No previous close available.</p>}
    <div className="subhead plot-tools">
      <div className="plot-type">
        <button aria-pressed={!line} onClick={()=>setLine(false)}><CandlestickChart size={15}/>Candles</button>
        <button aria-pressed={line} onClick={()=>setLine(true)}><ChartLine size={15}/>Line</button>
      </div>
      {compare&&bars.length>1&&<button className="compare-link" onClick={compare}><Columns3 size={15}/>Compare</button>}
    </div>
    {range!=="1D"&&<div className="ma-switches" role="group" aria-label="Daily moving averages">
      {averages.map(({days,color})=>{
        const enabled=bars.length>=days
        const value=enabled?bars.slice(-days).reduce((total,r)=>total+r[4],0)/days:null
        return <button key={days} disabled={!enabled} aria-label={days+" SMA"} style={{"--ma":color}}
          title={enabled?"Simple average of "+days+" recorded closes":"Needs "+days+" closing prices"}
          aria-pressed={enabled&&average.includes(days)} onClick={()=>flip(days)}>
          <span>{days} SMA</span><b>{enabled?fmt(value):"—"}</b>
        </button>
      })}
    </div>}
    <Chart {...{bars,range,line,average,symbol,intraday}}/>
  </>
}

export function PriceHistory({bars,symbol}){
  const {low,high,first,short,position}=priceRange(bars)
  const last=bars.at(-1)
  return <section id="history" tabIndex={-1} className="history-summary">
    <div className="subhead"><h3>{short?"Available range":"52-week range"}</h3>
      <small>{day(first)} – {day(last[0])}</small></div>
    <div className="extremes">
      <span>Low <strong>₹{fmt(low[3])}</strong><small>{day(low[0])}</small></span>
      <span>Close <strong>₹{fmt(last[4])}</strong></span>
      <span>High <strong>₹{fmt(high[2])}</strong><small>{day(high[0])}</small></span>
    </div>
    <div className="extent"><span style={{left:position+"%"}}/></div>
    <div><a className="link" href={"#record/"+encodeURIComponent(symbol)}>View track record →</a></div>
  </section>
}
