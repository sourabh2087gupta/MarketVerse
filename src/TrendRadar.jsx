import {useMemo,useState,useRef,useEffect} from "react"
import {ArrowUpRight,Search,CandlestickChart,X,ArrowDown,ArrowUp} from "lucide-react"
import {fmt,pct,day,useData} from "./common"
import {averages} from "./priceHistory"
import {PriceChart} from "./Session"
import {Ranges} from "./Charts"
import Quote,{useQuote} from "./Quote"
import {screen,groupListings} from "./trends"
import {RadarResults} from "./Tracker.jsx"
import "./trends.css"

const chance=p=>Number.isFinite(p)?fmt(100*p,1)+"%":"—"
const venue=s=>(s.exchange||"NSE")+(s.sme?" SME":"")
const size=25

function Preview({stock:s,close,unit,intraday}){
  const dialog=useRef(null)
  const {data,error}=useData(s.file||s.chartFile)
  const [range,setRange]=useState("1D")
  const quote=useQuote(unit==="$"?"US:"+s.symbol:s.symbol,!!intraday)
  useEffect(()=>{dialog.current.showModal()},[])
  return <dialog className="trend-chart" ref={dialog} onClose={close} aria-label="Candle preview">
    <div className="subhead">
      <h3>{s.ticker||s.symbol} · {venue(s)}</h3>
      <button aria-label="Close chart" onClick={()=>dialog.current.close()}><X size={22}/></button>
    </div>
    <p>{s.name}{data&&" · History from "+day(data.bars[0][0])}</p>
    <Quote quote={quote} unit={unit} enabled={!!intraday} bars={data?.bars}><Ranges range={range} set={setRange}/></Quote>
    {error?<p>Chart unavailable.</p>:data?
      <PriceChart quote={quote} setRange={setRange} intraday={intraday} bars={data.bars} unit={unit} range={range} symbol={unit==="$"?"US:"+s.symbol:s.symbol}/>:<p>Loading prices…</p>}
  </dialog>
}

function Match({id,rows,current,choose,open,preview}){
  const {stock:s,price,gap,prob}=current
  const code=s.ticker||s.symbol
  return <tr id={"match-"+id}>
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
    <td data-col="Prediction"><strong className="prediction">{chance(prob)}</strong></td>
  </tr>
}

export default function TrendRadar({data,open,intraday}){
  const [tracking,track]=useState(false)
  const [region,setRegion]=useState("india"),[filter,filterBy]=useState("")
  const [ordered,order]=useState(false),[query,search]=useState(""),[limit,more]=useState(size)
  const {data:model,error}=useData("radar-"+region+".json")
  const {data:sample,error:sampleError}=useData(region==="us"?"next-us.json":null)
  const [venues,setVenues]=useState({}),[descending,sort]=useState(true)
  const Direction=descending?ArrowDown:ArrowUp
  const us=region==="us",date=us?sample?.asOf:data.asOf,unit=us?"$":"₹"
  const stocks=useMemo(()=>us?Object.entries(sample?.companies||{}).map(([symbol,s])=>({...s,symbol,exchange:"US"})):data.stocks,[us,sample,data.stocks])
  const [selected,preview]=useState(null)
  const {matches:listings,eligible,above}=useMemo(()=>screen(stocks,date,model,filter,ordered,query),[stocks,date,model,filter,ordered,query])
  const matches=useMemo(()=>groupListings(listings,venues,descending),[listings,venues,descending])
  function switchVenue(id,symbol){
    const next={...venues,[id]:symbol}
    setVenues(next)
    const index=groupListings(listings,next,descending).findIndex(row=>row.id===id)
    if(index>=limit)more(index+1)
    requestAnimationFrame(()=>document.getElementById("match-"+id)?.scrollIntoView({block:"nearest"}))
  }
  const sorting=<button className="sort-prediction" onClick={()=>sort(!descending)}>
    Prediction <Direction size={15}/></button>
  function change(key){setRegion(key);filterBy("");search("");more(size)}
  return <div className="radar">
    <div className="subhead">
      <h1>Trend Radar</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} aria-pressed={key===region} className={key===region?"chosen":""} onClick={()=>change(key)}>{label}</button>)}</div>
    </div>
    <div className="ranges radar-modes" role="group" aria-label="Trend Radar view">
      <button className={!tracking?"chosen":""} aria-pressed={!tracking} onClick={()=>track(false)}>Current matches</button>
      <button className={tracking?"chosen":""} aria-pressed={tracking} onClick={()=>track(true)}>Forecast Tracker</button>
    </div>
    {tracking?(us&&!sample?<p>{sampleError?"US prices unavailable.":"Loading US prices…"}</p>:<RadarResults key={region} {...{region,stocks,open}}/>):<>
    <p>Shares above all four daily averages at the {day(date)} close. Prediction estimates the chance of a higher close next session. Prices can fall even at a high probability.</p>
    <div className="subhead rankfilters">
      <div className="sizes">
        {!us&&["","NSE","BSE","SME"].map(v=><button key={v} aria-pressed={v===filter} className={v===filter?"active":""}
          onClick={()=>{filterBy(v);more(size)}}>{v||"All"}</button>)}
        <button aria-pressed={ordered} className={ordered?"active":""} onClick={()=>{order(!ordered);more(size)}}>SMA 10 &gt; 20 &gt; 50 &gt; 200</button>
      </div>
      <label><Search size={16}/><input type="search" aria-label="Search Trend Radar" placeholder="Search name or ticker" value={query} onChange={e=>{search(e.target.value);more(size)}}/></label>
    </div>
    {us&&!sample?<p role="status">{sampleError?"US prices are unavailable.":"Loading US prices…"}</p>:!stocks.some(s=>s.sma)?
      <p role="status">This snapshot has no moving averages. Refresh the market data to calculate them.</p>:<>
      {selected&&<Preview intraday={intraday} stock={selected} unit={unit} close={()=>preview(null)}/>}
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
        <p>Prediction is the estimated probability of a higher close next session. Gap measures the close above the nearest average. A dash means there is no current prediction.</p>
        <div className="mobile-sort">{sorting}</div>
        {(!model||model.asOf!==date)&&<p role="status">{!model&&!error?"Loading estimates…":"No estimates for this closing date."}</p>}
        {matches.length?<div className="scroll"><table aria-label="Shares above all four averages">
          <thead><tr><th>Share</th><th>Close ({unit})</th>{averages.map(a=><th key={a.days} style={{color:a.color}}>{a.days} SMA</th>)}<th>Gap</th><th aria-sort={descending?"descending":"ascending"}>{sorting}</th></tr></thead>
          <tbody>{matches.slice(0,limit).map(group=><Match key={group.id} {...group} choose={symbol=>switchVenue(group.id,symbol)} open={open} preview={preview}/>)}</tbody>
        </table></div>:<p role="status">No matches. Try another name or clear the filters. Each listing needs 200 recorded closes and a price on the date above.</p>}
        {limit<matches.length&&<button className="btn" onClick={()=>more(limit+size)}>Show more · {matches.length-limit} remaining</button>}
        <details><summary>How Trend Radar works</summary>
          <p>Each average includes the closing session shown above. The optional order filter also requires the 10-day average to exceed the 20-day, the 20-day to exceed the 50-day and the 50-day to exceed the 200-day. The four counts above the list measure eligible exchange listings before the order filter. The list groups matches with the same ISIN, showing NSE first when both qualify. Trading gaps and unadjusted BSE or SME prices can distort comparisons.</p>
          {model&&model.asOf===date&&<><p>{fmt(model.records,0)} daily records from {day(model.firstInput)} through {day(date)}. Charts are available for {fmt(model.charts,0)} of {fmt(model.total,0)} listings. {fmt(model.since2000,0)} histories reach 2000. Listing dates and gaps affect coverage.</p>
          <p>Trend Radar averages two models, logistic regression and gradient boosting. They use past returns, distance from each moving average, volatility and trading gaps. The final fit used {fmt(model.trainCount,0)} examples. The separate Next session tab uses a shorter history.</p>
          <p>Predictions can be wrong.</p></>}
        </details>
      </section>
    </>}
    </>}
  </div>
}
