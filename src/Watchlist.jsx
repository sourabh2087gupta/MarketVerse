import {useEffect,useState,useMemo,useRef,useContext} from "react"
import {Star,Plus,TrendingUp,TrendingDown,ChevronDown,Pencil,Trash2,X} from "lucide-react"
import {CloseReport,day,fmt,pct,tone,useData} from "./common"
import {listKey,readLists,updateLists} from "./watchlists.js"
import {marked,useQuotes} from "./marketQuotes"
import {signal,confidence} from "./forecast.js"
import {Direction} from "./Forecast.jsx"
import {evaluate,summarize} from "./tracker.js"
import "./watchlist.css"

export function useWatchlist(){
  const [state,set]=useState(readLists)
  const [temporary,warn]=useState(false)
  useEffect(()=>{
    const sync=e=>{if(!e.key||e.key===listKey){set(readLists());warn(false)}}
    window.addEventListener("storage",sync)
    return ()=>window.removeEventListener("storage",sync)
  },[])
  function change(type,value){
    const next=updateLists(state,type,value)
    if(next===state)return false
    set(next)
    try{localStorage.setItem(listKey,JSON.stringify(next));warn(false)}catch{warn(true)}
    return true
  }
  return {...state,...state.lists[state.active],toggle:symbol=>change("toggle",symbol),change,temporary}
}

const presets=["Large cap","Mid cap","Small cap","SME","Dividend stocks","Breakouts"]
function ListEditor({watch,mode,close}){
  const ref=useRef()
  const [name,set]=useState(mode==="rename"?watch.name:"")
  const [error,warn]=useState(false)
  const remove=mode==="remove"
  useEffect(()=>{ref.current.showModal()},[])
  function save(e){
    e.preventDefault()
    if(watch.change(mode,name))close()
    else warn(true)
  }
  return <dialog className="watch-editor" ref={ref} aria-labelledby="editor-title" onCancel={close}>
    <form onSubmit={save}>
      <div className="subhead"><h3 id="editor-title">{remove?"Delete watchlist?":mode==="rename"?"Rename watchlist":"New watchlist"}</h3>
        <button type="button" aria-label="Close editor" onClick={close}><X size={20}/></button></div>
      {remove?<p>Delete “{watch.name}” and its {watch.symbols.length} saved listings? Your other lists will stay as they are.</p>:<>
        <label>Watchlist name<input autoFocus value={name} onChange={e=>{set(e.target.value);warn(false)}} maxLength={40} placeholder="Enter a name" required/></label>
        {error&&<span className="red" role="alert">Enter a unique watchlist name.</span>}
        {mode==="create"&&<><small>Suggested names · Start empty and add your own shares.</small><div className="sizes">
          {presets.filter(p=>!watch.lists.some(l=>l.name.toLowerCase()===p.toLowerCase())).map(p=>
            <button type="button" key={p} className={name===p?"active":""} onClick={()=>{set(p);warn(false)}}>{p}</button>)}
        </div></>}
      </>}
      <div className="watch-actions"><button type="button" className="btn" onClick={close}>Cancel</button>
        <button type="submit" className={remove?"btn red":"primary"}>{remove?"Delete list":mode==="rename"?"Save name":"Create list"}</button></div>
    </form>
  </dialog>
}

function WatchHeading({watch}){
  const [editor,edit]=useState(null)
  const close=()=>edit(null)
  useEffect(()=>{edit(null)},[watch.active,watch.name])
  return <div className="subhead watch-heading">
    <div className="watch-title"><button className="watch-plus" aria-label="Create watchlist" title="Create watchlist" onClick={()=>edit("create")}><Plus size={23}/></button><h1>Watchlist</h1></div>
    <div className="list-tools">
      <label><select aria-label="Active watchlist" value={watch.active} onChange={e=>watch.change("switch",Number(e.target.value))}>
        {watch.lists.map((l,i)=><option key={i} value={i}>{l.name} ({l.symbols.length})</option>)}
      </select><ChevronDown size={16}/></label>
      <button className="btn" title="Rename watchlist" aria-label="Rename watchlist" onClick={()=>edit("rename")}><Pencil size={16}/></button>
      {watch.lists.length>1&&<button className="btn" title="Delete watchlist" aria-label="Delete watchlist" onClick={()=>edit("remove")}><Trash2 size={16}/></button>}
    </div>
    {editor&&<ListEditor mode={editor} watch={watch} close={close}/>}
  </div>
}

export function Pin({symbol,watch}){
  const pinned=watch.symbols.includes(symbol)
  const label=pinned?"Remove "+symbol+" from watchlist":"Add "+symbol+" to watchlist"
  return <button className="pin" aria-label={label} aria-pressed={pinned} title={label+" · "+watch.name} onClick={()=>watch.toggle(symbol)}>
    <Star size={18} fill={pinned?"currentColor":"none"}/>
  </button>
}

export function Breadth({rows}){
  if(!rows.length)return <p>No listings with a change for this date.</p>
  const up=rows.filter(s=>s.move>0).length,down=rows.filter(s=>s.move<0).length
  const flat=rows.length-up-down
  return <div className="distribution">
    <div><span className="green">↑ {fmt(up,0)} advanced</span><span>{fmt(flat,0)} flat</span><span className="red">↓ {fmt(down,0)} declined</span></div>
    <div className="split" aria-hidden="true"><span style={{flex:up}}/><span style={{flex:flat}}/><span style={{flex:down}}/></div>
  </div>
}

function Listing({stock:s,watch,open,asOf,forecast}){
  return <div className="listing">
    <Pin symbol={s.symbol} watch={watch}/>
    <button disabled={s.missing} onClick={()=>open(s)}>
      <span><strong>{s.ticker||s.symbol}</strong> <small>{s.missing?"":s.exchange||"NSE"} {s.sme?"SME":""}</small>
        <small>{s.name}</small>{forecast}</span>
      <span>{s.price==null?"—":"₹"+fmt(s.price)}{s.stamp?<small>{s.stamp}</small>:s.date&&s.date!==asOf&&<small>{day(s.date)}</small>}</span>
      <em className={s.move?tone(s.move):""}>{s.move==null?"—":pct(s.move)}</em>
    </button>
  </div>
}

function Columns(){
  return <div className="watch-columns"><span>Share</span><span>Price (₹)</span><span>Change %</span></div>
}

function WatchForecasts({items,open,header}){
  const {data:report,error:reportError}=useData("tracker-india.json")
  const {data:next,error:nextError}=useData("next-india.json",report?.latest)
  const estimates=useMemo(()=>new Map(next?.rows||[]),[next])
  const rows=items.map(stock=>({stock,...evaluate(report?.rows[stock.symbol]||[],true)}))
  const {correct,total}=summarize(rows)
  return <section className="watch-forecasts">{header}
    <div className="subhead"><h3>Forecast Tracker</h3>
      {report&&<small>{correct} of {total} graded forecasts correct · {rows.length-total} ungraded</small>}</div>
    <p>{next&&(!report||next.asOf>=report.latest)&&<>Next session estimates use the {day(next.asOf)} close. </>}
      {report&&<>Results compare {day(report.prior)} with {day(report.latest)}.</>}</p>
    <div className="watch-head"><span>Share</span><span>Next session</span><span>Prior forecast</span><span>Prior close</span><span>Latest close</span><span>Result</span></div>
    {rows.map(({stock:s,prior,latest,prediction,result,move,probability})=>{
      const up=estimates.get(s.symbol)
      const [down,warning]=next?.details?.[s.symbol]||[]
      const ready=next&&(!report||next.asOf>=report.latest)
      return <div key={s.symbol} className="watch-result">
        <button disabled={s.missing} onClick={()=>open(s)}><b>{s.ticker||s.symbol}</b><small>{s.exchange||"NSE"} · {s.name}</small></button>
        <div data-label="Next session">{!ready?(nextError?"Unavailable":next?"Awaiting new estimates":"Updating…"):Number.isFinite(up)&&Number.isFinite(down)?
          <><Direction up={up} down={down}/>{warning&&<small className="risk-flag">{warning}</small>}</>:"No forecast"}</div>
        <div data-label="Prior forecast">{!report?(reportError?"Unavailable":"Loading…"):prediction}
          {report&&Number.isFinite(probability)&&<small>{fmt(probability*100,1)}%</small>}</div>
        {[prior,latest].map((v,i)=><div key={i} data-label={i?"Latest close":"Prior close"}>{v?"₹"+fmt(v[1]):"—"}</div>)}
        <div data-label="Result"><b className={result==="Correct"?"green":result==="Incorrect"?"red":""}>{report?result:"—"}</b>
          {move!=null&&<small className={tone(move)}>{pct(move)}</small>}</div>
      </div>
    })}
  </section>
}

export default function Watchlist({data,watch,open,add,enabled}){
  const [tracking,track]=useState(false)
  const quotes=useQuotes(watch.symbols,enabled&&!tracking,30000)
  const [venue,choose]=useState("")
  const [sme,limit]=useState(false)
  const [direction,sort]=useState(1)
  const index=useMemo(()=>new Map(data.stocks.map(s=>[s.symbol,s])),[data])
  const current=useMemo(()=>data.stocks.filter(s=>s.file&&s.date===data.asOf&&Number.isFinite(s.move)
    &&(!venue||(s.exchange||"NSE")===venue)&&(!sme||s.sme)).sort((a,b)=>b.move-a.move),[data,venue,sme])
  const movers=direction===1?current.filter(s=>s.move>0).slice(0,8):current.filter(s=>s.move<0).slice(-8).reverse()
  const items=watch.symbols.map(symbol=>index.get(symbol)||{symbol,missing:true,name:"Outside the current directory"})
  const close=useContext(CloseReport)?.latest||data.asOf
  const {data:next,error}=useData(tracking?null:"next-india.json",close)
  const estimates=useMemo(()=>new Map(next?.rows),[next])
  function forecast(s){
    const up=estimates.get(s.symbol),down=next?.details?.[s.symbol]?.[0]
    const score=confidence(up,down)
    return <small className="watch-signal" title={next&&"Model estimate from "+day(next.asOf)}>
      Next · {!next?error?"Unavailable":"Loading…":next.asOf<close?"Updating…":signal(up,down)}
      {score!=null&&next.asOf>=close&&" · "+fmt(score*100,1)+"% confidence"}
    </small>
  }
  const header=<div className="saved-heading">
    <h3><Star size={18}/>{watch.name}</h3>
    <button className="btn green add-share" onClick={add} title={"Add a share to "+watch.name}><Plus size={16}/>Add share</button>
    <small>{items.length} saved</small>
  </div>
  const row=(s,saved=false)=><Listing forecast={saved?forecast(s):null} key={s.symbol} stock={s} watch={watch} open={open} asOf={data.asOf}/>
  return <>
    <WatchHeading watch={watch}/>
    <div className="subhead watch-bar">
      <div className="ranges">
        <button className={!tracking?"chosen":""} aria-pressed={!tracking} onClick={()=>track(false)}>Shares</button>
        <button className={tracking?"chosen":""} aria-pressed={tracking} onClick={()=>track(true)}>Forecast Tracker</button>
      </div>
    </div>
    {watch.temporary&&<p role="status">Storage unavailable. Changes last until reload.</p>}
    {tracking?(items.length?<WatchForecasts header={header} items={items} open={open}/>:<section>{header}<h3>Forecast Tracker</h3><p>Add a share to {watch.name} to see its predictions and previous results.</p></section>):<div className="watch-grid">
      <section>
        {header}
        {items.length?<><Columns/>{items.map(s=>row(s.missing?s:marked(s,quotes[s.symbol]),true))}
          <small>Change from previous close · Quotes may be delayed. Stars remove shares from this list.</small></>:
          <div className="empty-watch"><Star size={32}/><h3>Keep your shares together</h3>
            <p>Choose Add share or star a stock on its chart to save it here.</p></div>}
      </section>
      <section>
        <div className="subhead"><h3>Market movers</h3><small>{day(data.asOf)}</small></div>
        <div className="subhead mover-filters"><div className="sizes">{["","NSE","BSE"].map(v=>
          <button key={v} className={venue===v?"active":""} aria-pressed={venue===v} onClick={()=>choose(v)}>{v||"Both exchanges"}</button>)}</div>
          <label><input type="checkbox" checked={sme} onChange={e=>limit(e.target.checked)}/> SME only</label>
        </div>
        <Breadth rows={current}/>
        <div className="directions">{[[1,"Gainers",TrendingUp],[-1,"Decliners",TrendingDown]].map(([n,label,Icon])=>
          <button key={n} aria-pressed={direction===n} onClick={()=>sort(n)}><Icon size={16}/>{label}</button>)}</div>
        <Columns/>
        {movers.length?movers.map(s=>row(s)):<p>No matching moves.</p>}
        <small>Largest changes since each listing’s prior close. Dual listings count separately. Corporate actions can affect unadjusted prices.</small>
      </section>
    </div>}
  </>
}
