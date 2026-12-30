import {useMemo,useState,useRef,useEffect,useContext} from "react"
import {ArrowUpRight,Search,CandlestickChart,X,ArrowDown,ArrowUp} from "lucide-react"
import {CloseReport,fmt,pct,day,useData} from "./common"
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
  const close=useContext(CloseReport)
  const [tracking,track]=useState(false)
  const [region,setRegion]=useState("india")
  const [query,search]=useState(""),[limit,more]=useState(size)
  const {data:model,error}=useData("radar-"+region+".json")
  const {data:sample,error:sampleError}=useData(region==="us"?"next-us.json":null)
  const [venues,setVenues]=useState({}),[descending,sort]=useState(true)
  const Direction=descending?ArrowDown:ArrowUp
  const us=region==="us",date=us?sample?.asOf:data.asOf,unit=us?"$":"₹"
  const stocks=useMemo(()=>us?Object.entries(sample?.companies||{}).map(([symbol,s])=>({...s,symbol,exchange:"US"})):data.stocks,[us,sample,data.stocks])
  const [selected,preview]=useState(null)
  const {matches:listings,eligible}=useMemo(()=>screen(stocks,date,model,"",true,query),[stocks,date,model,query])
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
  function change(key){setRegion(key);search("");more(size)}
  return <div className="radar">
    <div className="subhead">
      <h1>Trend Radar</h1>
      <div className="ranges">{[["india","India"],["us","US-listed sample"]].map(([key,label])=>
        <button key={key} aria-pressed={key===region} className={key===region?"chosen":""} onClick={()=>change(key)}>{label}</button>)}</div>
    </div>
    <div className="ranges radar-modes" role="group" aria-label="Trend Radar view">
      <button className={!tracking?"chosen":""} aria-pressed={!tracking} onClick={()=>track(false)}>Current matches</button>
      <button className={tracking?"chosen":""} aria-pressed={tracking} onClick={()=>{track(true);search("")}}>Forecast Tracker</button>
    </div>
    {tracking?(us&&!sample?<p>{sampleError?"US prices unavailable.":"Loading US prices…"}</p>:<RadarResults matches={matches} date={date} key={region} {...{region,stocks,open}}/>):<>
    {!us&&close?.latest>date&&<p role="status">The {day(close.latest)} close is in Forecast Tracker. Updating the screen and predictions. The list below is from {day(date)}.</p>}
    <div className="subhead rankfilters">
      <strong className="stack-rule">Close &gt; SMA 10 &gt; 20 &gt; 50 &gt; 200</strong>
      <label><Search size={16}/><input type="search" aria-label="Search Trend Radar" placeholder="Search name or ticker" value={query} onChange={e=>{search(e.target.value);more(size)}}/></label>
    </div>
    {us&&!sample?<p role="status">{sampleError?"US prices are unavailable.":"Loading US prices…"}</p>:!stocks.some(s=>s.sma)?
      <p role="status">This snapshot has no moving averages. Refresh the market data to calculate them.</p>:<>
      {selected&&<Preview intraday={intraday} stock={selected} unit={unit} close={()=>preview(null)}/>}
      <section>
        <div className="subhead"><h3>Matching shares <span className="green">{fmt(matches.length,0)}</span></h3>
          <small>{fmt(eligible,0)} eligible listings · {day(date)}</small></div>
        <p>Prediction is the estimated probability of a higher close next session. Gap measures the close above the nearest average. A dash means there is no current prediction.</p>
        <div className="mobile-sort">{sorting}</div>
        {(!model||model.asOf!==date)&&<p role="status">{!model&&!error?"Loading estimates…":"No estimates for this closing date."}</p>}
        {matches.length?<div className="scroll"><table aria-label="Shares above all four averages">
          <thead><tr><th>Share</th><th>Close ({unit})</th>{averages.map(a=><th key={a.days} style={{"--ink":a.color,color:a.color}}>{a.days} SMA</th>)}<th>Gap</th><th aria-sort={descending?"descending":"ascending"}>{sorting}</th></tr></thead>
          <tbody>{matches.slice(0,limit).map(group=><Match key={group.id} {...group} choose={symbol=>switchVenue(group.id,symbol)} open={open} preview={preview}/>)}</tbody>
        </table></div>:<p role="status">No matches. Try another name or clear the search. Each listing needs 200 recorded closes and a price on the date above.</p>}
        {limit<matches.length&&<button className="btn" onClick={()=>more(limit+size)}>Show more · {matches.length-limit} remaining</button>}
        <details><summary>How Trend Radar works</summary>
          <p>The close must exceed the 10-day average, followed by strictly lower 20, 50 and 200-day averages. Dual listings count once per ISIN. Select a venue on a row to see its data. The tracker scores the earlier screen after the next close.</p>
          {model&&model.asOf===date&&<><p>{fmt(model.records,0)} daily records from {day(model.firstInput)} through {day(date)}. Charts are available for {fmt(model.charts,0)} of {fmt(model.total,0)} listings. {fmt(model.since2000,0)} histories reach 2000. Listing dates and gaps affect coverage.</p>
          <p>Trend Radar averages two models, logistic regression and gradient boosting. They use past returns, distance from each moving average, volatility and trading gaps. The final fit used {fmt(model.trainCount,0)} examples. The separate Next session tab uses a shorter history.</p>
          <p>Predictions can be wrong.</p></>}
        </details>
      </section>
    </>}
    </>}
  </div>
}
