import {useMemo,useState,useRef,useEffect} from "react"
import {ArrowUpRight,Search,CandlestickChart,X} from "lucide-react"
import {fmt,pct,day,useData} from "./common"
import {averages} from "./priceHistory"
import {PriceChart} from "./Session"
import {Ranges} from "./Charts"
import {screen,groupListings} from "./trends"
import "./trends.css"

const chance=p=>Number.isFinite(p)?fmt(100*p,1)+"%":"—"
const historical=s=>Number.isInteger(s.upCount)?s.upCount/199:null
const venue=s=>(s.exchange||"NSE")+(s.sme?" SME":"")
const size=25

function Preview({stock:s,close,unit,intraday}){
  const dialog=useRef(null)
  const {data,error}=useData(s.file||s.chartFile)
  const [range,setRange]=useState("6M")
  useEffect(()=>{dialog.current.showModal()},[])
  return <dialog className="trend-chart" ref={dialog} onClose={close} aria-label="Candle preview">
    <div className="subhead">
      <h3>{s.ticker||s.symbol} · {venue(s)}</h3>
      <button aria-label="Close chart" onClick={()=>dialog.current.close()}><X size={22}/></button>
    </div>
    <p>{s.name}</p>
    <Ranges range={range} set={setRange}/>
    {error?<p>Chart unavailable.</p>:data?
      <PriceChart candles intraday={intraday} bars={data.bars} unit={unit} range={range} symbol={s.symbol}/>:<p>Loading prices…</p>}
  </dialog>
}

function Match({rows,open,preview}){
  const [symbol,choose]=useState("")
  const {stock:s,price,gap,prob}=rows.find(r=>r.stock.symbol===symbol)||rows[0]
  const code=s.ticker||s.symbol
  return <tr>
    <td>
      <div className="row-actions">
        <button className="link" onClick={()=>s.file?open(s):preview(s)}>{code}<ArrowUpRight size={14}/></button>
        <button aria-label={"Preview candles for "+code} title="Preview candles" onClick={()=>preview(s)}><CandlestickChart size={17}/></button>
      </div>
      <small>{s.name}</small>
      {rows.length===1?<small>{venue(s)}</small>:<div className="venues sizes">{rows.map(({stock})=>
        <button key={stock.symbol} aria-pressed={s===stock} className={s===stock?"active":""}
          onClick={()=>choose(stock.symbol)}>{venue(stock)}</button>)}</div>}
    </td>
    <td data-unit={s.exchange==="US"?"$":"₹"}>{fmt(price)}</td>
    {s.sma.map((v,i)=><td key={i} data-col={averages[i].days+" SMA"} style={{"--ink":averages[i].color}}>{fmt(v)}</td>)}
    <td className="green" data-col="Gap">{pct(gap)}</td>
    <td data-col={prob==null?"Past":"Model"}><small className="rate-source">{prob==null?"Past":"Model"}</small>{chance(prob??historical(s))}</td>
  </tr>
}

export default function TrendRadar({data,open,intraday}){
  const [region,setRegion]=useState("india"),[filter,filterBy]=useState("")
  const [ordered,order]=useState(false),[query,search]=useState(""),[limit,more]=useState(size)
  const {data:model,error}=useData("next-"+region+".json")
  const us=region==="us",date=us?model?.asOf:data.asOf,unit=us?"$":"₹"
  const stocks=useMemo(()=>us?Object.entries(model?.companies||{}).map(([symbol,s])=>({...s,symbol,exchange:"US"})):data.stocks,[us,model,data.stocks])
  const [selected,preview]=useState(null)
  const {matches:listings,eligible,above}=useMemo(()=>screen(stocks,date,model,filter,ordered,query),[stocks,date,model,filter,ordered,query])
  const matches=useMemo(()=>groupListings(listings),[listings])
  function change(key){setRegion(key);filterBy("");search("");more(size)}
  return <div className="radar">
    <div className="subhead">
      <h1>Trend Radar</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} aria-pressed={key===region} className={key===region?"chosen":""} onClick={()=>change(key)}>{label}</button>)}</div>
    </div>
    <p>Shares that closed above their 10, 20, 50 and 200-day simple moving averages.</p>
    <div className="subhead rankfilters">
      <div className="sizes">
        {!us&&["","NSE","BSE","SME"].map(v=><button key={v} aria-pressed={v===filter} className={v===filter?"active":""}
          onClick={()=>{filterBy(v);more(size)}}>{v||"All"}</button>)}
        <button aria-pressed={ordered} className={ordered?"active":""} onClick={()=>{order(!ordered);more(size)}}>SMA 10 &gt; 20 &gt; 50 &gt; 200</button>
      </div>
      <label><Search size={16}/><input type="search" aria-label="Search Trend Radar" placeholder="Search name or ticker" value={query} onChange={e=>{search(e.target.value);more(size)}}/></label>
    </div>
    {us&&!model?<p role="status">{error?"US prices are unavailable.":"Loading US prices…"}</p>:!stocks.some(s=>s.sma)?
      <p role="status">This snapshot has no moving averages. Refresh the market data to calculate them.</p>:<>
      {selected&&<Preview intraday={!us&&intraday} stock={selected} unit={unit} close={()=>preview(null)}/>}
      <div className="trend-breadth" aria-label="Eligible listings above each average">
        {averages.map(({days,color},i)=>{
          const portion=eligible?100*above[i]/eligible:0
          return <div key={days} style={{"--ink":color}}>
            <span>Above {days} SMA</span>
            <div><b>{fmt(above[i],0)}</b> <small>{eligible?fmt(portion,1)+"%":"—"}</small></div>
            <div className="trend-track"><div style={{width:portion+"%"}}/></div>
          </div>
        })}
      </div>
      <section>
        <div className="subhead"><h3>Matching shares <span className="green">{fmt(matches.length,0)}</span></h3>
          <small>{fmt(eligible,0)} eligible listings · {day(date)}</small></div>
        <p>Gap measures the close above the nearest average. “Model” estimates the chance of a higher next close. “Past” shows the up rate over 199 changes when no estimate is available.</p>
        {(!model||model.asOf!==date)&&<p role="status">{!model&&!error?"Loading estimates…":"No estimates for this closing date."}</p>}
        {matches.length?<div className="scroll"><table aria-label="Shares above all four averages">
          <thead><tr><th>Share · A–Z</th><th>Close ({unit})</th>{averages.map(a=><th key={a.days} style={{color:a.color}}>{a.days} SMA</th>)}<th>Gap</th><th>Up rate</th></tr></thead>
          <tbody>{matches.slice(0,limit).map(rows=><Match key={rows[0].stock.isin||rows[0].stock.symbol} rows={rows} open={open} preview={preview}/>)}</tbody>
        </table></div>:<p role="status">No matches. Try another name or clear the filters. Each listing needs 200 recorded closes and a price on the date above.</p>}
        {limit<matches.length&&<button className="btn" onClick={()=>more(limit+size)}>Show more · {matches.length-limit} remaining</button>}
        <details><summary>How Trend Radar works</summary>
          <p>Each average includes the closing session shown above. The optional order filter also requires the 10-day average to exceed the 20-day, the 20-day to exceed the 50-day and the 50-day to exceed the 200-day. The four counts above the list measure eligible exchange listings before the order filter. The list groups matches with the same ISIN, showing NSE first when both qualify. Trading gaps and unadjusted BSE or SME prices can distort comparisons.</p>
          <p>The gap measures past prices. A wider gap does not imply a higher chance of future gains. The separate <a className="link" href="#next">Next session</a> model requires recent consecutive prices and positive volume and can be wrong.</p>
        </details>
      </section>
    </>}
  </div>
}
