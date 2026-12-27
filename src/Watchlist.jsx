import {useEffect,useState,useMemo} from "react"
import {Star,Plus,TrendingUp,TrendingDown} from "lucide-react"
import {day,fmt,pct,tone} from "./common"
import "./watchlist.css"

const key="orbit.watchlist.v1"
function read(){
  try{
    const saved=JSON.parse(localStorage.getItem(key))
    if(Array.isArray(saved))return [...new Set(saved.filter(s=>typeof s==="string"))]
  }catch{}
  return []
}
export function useWatchlist(){
  const [symbols,set]=useState(read)
  const [temporary,warn]=useState(false)
  useEffect(()=>{
    const sync=e=>{if(!e.key||e.key===key)set(read())}
    window.addEventListener("storage",sync)
    return ()=>window.removeEventListener("storage",sync)
  },[])
  function toggle(symbol){
    const next=symbols.includes(symbol)?symbols.filter(s=>s!==symbol):[symbol,...symbols]
    set(next)
    try{localStorage.setItem(key,JSON.stringify(next));warn(false)}catch{warn(true)}
  }
  return {symbols,toggle,temporary}
}

export function Pin({symbol,watch}){
  const pinned=watch.symbols.includes(symbol)
  const label=pinned?"Remove "+symbol+" from watchlist":"Add "+symbol+" to watchlist"
  return <button className="pin" aria-label={label} aria-pressed={pinned} title={label} onClick={()=>watch.toggle(symbol)}>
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

function Listing({stock:s,watch,open,asOf}){
  return <div className="listing">
    <Pin symbol={s.symbol} watch={watch}/>
    <button disabled={s.missing} onClick={()=>open(s)}>
      <span><strong>{s.ticker||s.symbol}</strong> <small>{s.missing?"":s.exchange||"NSE"} {s.sme?"SME":""}</small>
        <small>{s.name}</small></span>
      <span>{s.price==null?"—":"₹"+fmt(s.price)}{s.date&&s.date!==asOf&&<small>{day(s.date)}</small>}</span>
      <em className={s.move?tone(s.move):""}>{s.move==null?"—":pct(s.move)}</em>
    </button>
  </div>
}

export default function Watchlist({data,watch,open,add}){
  const [venue,choose]=useState("")
  const [sme,limit]=useState(false)
  const [direction,sort]=useState(1)
  const index=useMemo(()=>new Map(data.stocks.map(s=>[s.symbol,s])),[data])
  const current=useMemo(()=>data.stocks.filter(s=>s.file&&s.date===data.asOf&&Number.isFinite(s.move)
    &&(!venue||(s.exchange||"NSE")===venue)&&(!sme||s.sme)).sort((a,b)=>b.move-a.move),[data,venue,sme])
  const movers=direction===1?current.filter(s=>s.move>0).slice(0,8):current.filter(s=>s.move<0).slice(-8).reverse()
  const row=s=><Listing key={s.symbol} stock={s} watch={watch} open={open} asOf={data.asOf}/>
  return <>
    <div className="subhead"><h1>Watchlist</h1><button className="btn" onClick={add}><Plus size={16}/>Add listing</button></div>
    <p>{watch.temporary?"Storage unavailable. Changes last until you reload.":"Saved in this browser."} Prices reflect each listing’s last recorded close.</p>
    <div className="watch-grid">
      <section>
        <div className="subhead"><h3><Star size={18}/>Saved listings</h3><small>{watch.symbols.length} saved</small></div>
        {watch.symbols.length?watch.symbols.map(symbol=>row(index.get(symbol)||{symbol,missing:true,name:"Outside the current directory"})):
          <div className="empty-watch"><Star size={32}/><h3>Keep your shares together</h3>
            <p>Star a listing on its chart or in Market movers to find it here.</p>
            <button className="btn" onClick={add}>Search the directory</button></div>}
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
        {movers.length?movers.map(row):<p>No matching moves.</p>}
        <small>Largest changes since each listing’s prior close. Dual listings count separately. Corporate actions can affect unadjusted prices.</small>
      </section>
    </div>
  </>
}
