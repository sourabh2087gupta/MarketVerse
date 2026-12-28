import {useEffect,useState,useMemo,useRef} from "react"
import {Star,Plus,TrendingUp,TrendingDown,ChevronDown,Pencil,Trash2,X} from "lucide-react"
import {day,fmt,pct,tone} from "./common"
import {listKey,readLists,updateLists} from "./watchlists.js"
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

function WatchHeading({watch,add}){
  const [editor,edit]=useState(null)
  const close=()=>edit(null)
  useEffect(()=>{edit(null)},[watch.active,watch.name])
  return <div className="subhead watch-heading">
    <div className="watch-title"><button className="watch-plus" aria-label="Add listing" title={"Add a share to "+watch.name} onClick={add}><Plus size={23}/></button><h1>Watchlist</h1></div>
    <div className="list-tools">
      <label><select aria-label="Active watchlist" value={watch.active} onChange={e=>e.target.value==="new"?edit("create"):watch.change("switch",Number(e.target.value))}>
        {watch.lists.map((l,i)=><option key={i} value={i}>{l.name} ({l.symbols.length})</option>)}
        <option value="new">＋ New watchlist</option>
      </select><ChevronDown size={16}/></label>
      <button className="btn" title="Rename watchlist" aria-label="Rename watchlist" onClick={()=>edit("rename")}><Pencil size={16}/></button>
      {watch.lists.length>1&&<button className="btn" title="Delete watchlist" aria-label="Delete watchlist" onClick={()=>edit("remove")}><Trash2 size={16}/></button>}
      <button className="btn green" onClick={()=>edit("create")}><Plus size={16}/>New list</button>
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
    <WatchHeading watch={watch} add={add}/>
    <p>{watch.temporary?"Storage unavailable. Changes last until you reload.":"Stars update the selected list in this browser."} Prices reflect each listing’s last recorded close.</p>
    <div className="watch-grid">
      <section>
        <div className="subhead"><h3><Star size={18}/>{watch.name}</h3><small>{watch.symbols.length} saved</small></div>
        {watch.symbols.length?watch.symbols.map(symbol=>row(index.get(symbol)||{symbol,missing:true,name:"Outside the current directory"})):
          <div className="empty-watch"><Star size={32}/><h3>Keep your shares together</h3>
            <p>Use + beside Watchlist or star a listing on its chart to add it to this list.</p>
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
