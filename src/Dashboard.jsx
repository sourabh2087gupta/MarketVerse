import {useEffect,useState,lazy,Suspense,useRef} from "react"
import {ClipboardCheck,Radar,Star,Search,Presentation,X,ArrowRight,ChevronLeft,ChevronRight,LayoutGrid,Globe2,ChartNoAxesCombined,Columns3,CornerDownLeft} from "lucide-react"
import {Logo,day,fmt,pct,tone,useData} from "./common"
import {Indices,MarketDetail} from "./Indices"
import {Share,Compare,GlobalShare} from "./Research"
import Install from "./Install"
import {ThemeSwitch} from "./Theme"
import "./dashboard.css"
import Watchlist,{useWatchlist,Breadth} from "./Watchlist"
import TrendRadar from "./TrendRadar"
import Tracker from "./Tracker.jsx"
import Ranking from "./Ranking"
import {matches} from "./search"
const World=lazy(()=>import("./World"))
const sections=[["dashboard","Overview",LayoutGrid],["trends","Trend Radar",Radar],["watchlist","Watchlist",Star],["next","Next session",ChartNoAxesCombined],["tracker","Forecast Tracker",ClipboardCheck],["map","Market map",ChartNoAxesCombined],["world","Global pulse",Globe2],["compare","Compare",Columns3]]
function Sizes({stocks,value,change,venue,setVenue}){
  return <div className="segments"><div className="sizes venues">{["","NSE","BSE"].map(v=><button key={v} className={venue===v?"active":""} onClick={()=>{setVenue(v);change("")}}>{v||"Both exchanges"}</button>)}</div>
    <SizeOptions {...{stocks,value,change}}/></div>
}
function SizeOptions({stocks,value,change}){
  return <div className="sizes" aria-label="NSE segment">{["","SME","Large cap","Mid cap","Small cap","Micro cap","Other NSE","Other BSE"]
    .filter(v=>!v||stocks.some(s=>s.cap===v)).map(v=><button key={v} className={value===v?"active":""} aria-pressed={value===v} onClick={()=>change(v)}>{v||"All sizes"}</button>)}</div>
}
function SearchBox({data,indices,close,select,exclude=[],directory=false,global=false}){
  const [q,set]=useState(""),[cursor,move]=useState(0)
  const [venue,setVenue]=useState("")
  const [cap,filter]=useState(""),[limit,expand]=useState(60)
  const dialog=useRef()
  const stocks=matches(data.stocks,q,cap,exclude,venue)
  const term=q.toUpperCase().replace(/[^A-Z0-9]/g,"")
  const markets=indices&&term&&!cap?data.markets.filter(m=>{
    if(exclude.includes(m.symbol))return false
    const aliases=[m.name,m.symbol,m.symbol==="^NSEBANK"?"BANKNIFTY":""]
    return (!venue||m.market===venue)&&aliases.some(a=>a.toUpperCase().replace(/[^A-Z0-9]/g,"").startsWith(term))
  }):[]
  const found=[...markets,...stocks]
  function reset(){move(0);expand(60);dialog.current.querySelector(".matches").scrollTop=0}
  useEffect(()=>{dialog.current.showModal()},[])
  useEffect(()=>{dialog.current.querySelector(".selected")?.scrollIntoView({block:"nearest"})},[cursor])
  return <dialog ref={dialog} onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div className="lookup">
      <label><Search/><input autoFocus placeholder="Search by name or symbol" value={q} onChange={e=>{set(e.target.value);reset()}}
        onKeyDown={e=>{
          if(e.key==="Enter"&&found[cursor]&&(directory||found[cursor].file))select(found[cursor])
          if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(cursor+1>=limit)expand(limit+60);move(Math.max(0,Math.min(found.length-1,cursor+(e.key==="ArrowUp"?-1:1))))}
        }}/><button onClick={close} aria-label="Close"><X/></button></label>
      {!global&&<Sizes {...{venue,setVenue}} stocks={data.stocks} value={cap} change={v=>{filter(v);reset()}}/>}
      <div className="match-count" aria-live="polite">{fmt(stocks.length,0)} {stocks.length===1?"share":"shares"}{markets.length?" · "+markets.length+" benchmarks":""} · {day(data.asOf)}</div>
      <div className="matches">{found.slice(0,limit).map((s,i)=><button className={i===cursor?"selected":""} disabled={!directory&&!s.file} onClick={()=>select(s)} key={s.symbol}>
        {s.region?<div><strong>{s.name}</strong><small>{s.market} · {s.symbol}</small></div>:<div><strong>{s.ticker||s.symbol}</strong> <span className="series">{s.exchange||"NSE"} {s.sme?"SME · ":""}{global?"USD":s.series||"EQ"} {s.code}</span><small>{s.name}</small></div>}
        {s.file?<div className="quote"><strong>{s.region?"":global?"$":"₹"}{fmt(s.price)}</strong>{s.move==null?<small>1 session</small>:<small className={tone(s.move)}>{pct(s.move)}</small>}{s.date!==data.asOf&&<small>{day(s.date)}</small>}</div>:<small>History unavailable</small>}
        <CornerDownLeft size={17}/></button>)}
        {found.length>limit&&<button className="link" onClick={()=>expand(limit+60)}>Show more shares</button>}
        {!found.length&&<p>No matches. {global?"Try a US ticker or company name.":cap?"Try All sizes or another name.":"Try a company name, ticker or BSE code."}</p>}</div>
    </div>
  </dialog>
}
function MapView({data,open}){
  const [venue,setVenue]=useState("")
  const [cap,filter]=useState(""),[q,set]=useState(""),[limit,expand]=useState(120)
  const results=matches(data.stocks,q,cap,[],venue).filter(s=>s.file&&s.move!=null&&s.date===data.asOf)
  const grouped=Object.groupBy(results.slice(0,limit),s=>s.sector)
  return <>
    <h1>Market map</h1><p>Daily change by sector · {day(data.asOf)} · Select a share for its history.</p>
    <div className="subhead filters"><Sizes {...{venue,setVenue}} stocks={data.stocks} value={cap} change={v=>{filter(v);expand(120)}}/>
      <input placeholder="Filter the map" value={q} onChange={e=>{set(e.target.value);expand(120)}}/></div>
    <Breadth rows={results}/>
    <p>Showing {Math.min(limit,results.length)} of {fmt(results.length,0)} shares with current prices</p>
    <div className="sectors">{Object.entries(grouped).sort((a,b)=>b[1].length-a[1].length).map(([sector,items])=>
      <section key={sector}><h3>{sector}</h3><div className="tiles">{items.map(s=>
        <button key={s.symbol} style={{background:`rgba(${s.move<0?"244,56,90":"0,211,154"},${.16+Math.min(.56,Math.abs(s.move)*.18)})`}} title={s.name} onClick={()=>open(s)}>
          {s.symbol}<small>{pct(s.move)}</small></button>)}</div></section>)}</div>
    {limit<results.length&&<button className="btn" onClick={()=>expand(limit+120)}>Show more shares</button>}
  </>
}
const tips={
  dashboard:"Start with the indices, then search for a share. Open its chart to check the quote time, candles and company analysis.",
  trends:"Find shares closing above the 10, 20, 50 and 200 day averages in descending order. Check earlier matches in the Radar tracker.",
  watchlist:"Use + beside Watchlist to create a list. Choose Add share to save a stock, then check its forecast and last result.",
  next:"Compare next-close estimates. Filter by company size or direction. Confidence is a model estimate and can be wrong.",
  tracker:"Compare forecasts saved before the open with the next completed close. Switch markets or search for a share.",
  map:"Scan sectors for gains and losses. Choose a tile to open that share’s chart.",
  world:"Drag the globe to explore markets. Hover over a marker or tap it to see its name and latest move.",
  compare:"Add shares or indices and choose a time range. Each line shows the percentage change from the same starting point."
}
const steps=sections.map(([path,title])=>[path,title,tips[path]])
export default function Dashboard({data,route,status}){
  const [modal,show]=useState(route==="dashboard/search"?"share":null),[tour,step]=useState(-1)
  useEffect(()=>{if(route==="dashboard/search")history.replaceState(null,"","#dashboard")},[route])
  const watch=useWatchlist()
  useEffect(()=>{if(route!=="dashboard")filter("Highlights")},[route])
  const [region,filter]=useState("Highlights")
  const [section,id]=route.split("/")
  useEffect(()=>{
    const item=document.querySelector(".dashboard nav .current")
    if(item)item.parentElement.scrollLeft=item.offsetLeft-item.parentElement.offsetLeft-14
  },[section])
  useEffect(()=>{
    if(tour<0)return
    const index=steps.findIndex(([path])=>path===section)
    step(index)
  },[section])
  const stock=data.stocks.find(s=>encodeURIComponent(s.symbol)===(id&&id!=="search"?id:"RELIANCE")&&(s.file||section==="share"))||data.stocks[0]
  const [group,setGroup]=useState(()=>[stock,...data.stocks.filter(s=>["TCS","HDFCBANK","INFY"].includes(s.symbol)&&s!==stock)].filter(s=>s.move!=null).slice(0,3))
  const globalView=section==="dashboard"&&region==="Global"
  const [ticker,selectTicker]=useState("AAPL")
  const {data:us,error:usError}=useData(globalView?"next-us.json":null,status?.daily?.us)
  const globalSearch=globalView&&(modal==="share"||!!modal?.from)
  const directory=globalSearch?{
    asOf:us?.asOf,markets:data.markets.filter(m=>m.region==="Global"),
    stocks:Object.entries(us?.companies||{}).filter(([,c])=>c.chartFile).map(([symbol,c])=>
      ({...c,symbol,exchange:"US",file:c.chartFile}))
  }:data
  const market=section==="index"&&data.markets.find(s=>encodeURIComponent(s.symbol)===id)
  const open=s=>{show(null);location.hash=(s.region?"index/":"share/")+encodeURIComponent(s.symbol)}
  const navigate=p=>location.hash=p
  function guide(index){
    if(index<0||index===steps.length){
      step(-1)
      if(document.fullscreenElement)document.exitFullscreen()
      return
    }
    if(index===0&&tour<0)document.documentElement.requestFullscreen?.().catch(()=>{})
    step(index);navigate(steps[index][0]);scrollTo(0,0)
  }
  useEffect(()=>{
    function key(e){
      if(document.querySelector("dialog[open]"))return
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();show("share")}
      if(e.key==="Escape"&&!modal&&tour>=0)guide(-1)
    }
    const exit=()=>{if(!document.fullscreenElement)step(-1)}
    document.addEventListener("fullscreenchange",exit);window.addEventListener("keydown",key)
    return ()=>{window.removeEventListener("keydown",key);document.removeEventListener("fullscreenchange",exit)}
  },[modal,tour])
  return <div className="dashboard">
    <header><Logo selectable onClick={()=>{guide(-1);navigate("")}}/>
      <button aria-label="Search shares" className="search" onClick={()=>show("share")}><Search size={17}/>Search shares<kbd>Ctrl K</kbd></button>
      <Install/>
      <ThemeSwitch/>
      <button className="btn" onClick={()=>guide(0)} aria-label="Presentation mode"><Presentation size={17}/><span>Present</span></button>
    </header>
    <nav>{sections.map(([path,text,Icon])=><a className={(["share","index"].includes(section)?"dashboard":section)===path?"current":""} href={"#"+path} key={path}><Icon size={16}/>{text}{path==="watchlist"&&watch.lists.length>0?" ("+watch.lists.length+")":""}</a>)}</nav>
    <main key={route}>
      {data.missingExchange&&<p>Only the NSE main directory is available. Refresh to retry BSE and SME data.</p>}
      {section==="watchlist"&&<Watchlist enabled={!!status?.intraday} data={data} open={open} watch={watch} add={()=>show("watchlist")}/>}
      {section==="trends"&&<TrendRadar data={data} open={open} intraday={status?.intraday}/>}
      {section==="tracker"&&<Tracker stocks={data.stocks} markets={data.markets} open={open}/>}
      {section==="next"&&<Ranking key={id} initialRegion={id==="us"?"us":"india"} daily={status?.daily} enabled={!!status} stocks={data.stocks} open={open}/>}
      {section==="dashboard"&&<Indices region={region} filter={filter} intraday={status?.intraday} markets={data.markets} open={open}/>}
      {section==="index"&&(market?<MarketDetail market={market} intraday={status?.intraday} compare={()=>show("compareFromChart")}/>:<p>Index unavailable. <a className="link" href="#dashboard">Back to overview</a></p>)}
      {globalView?<GlobalShare data={us} error={usError} ticker={ticker} select={selectTicker} status={status} compare={from=>show({from})}/>:["dashboard","share"].includes(section)&&<Share key={stock.symbol} compare={()=>show("compareFromChart")} watch={watch} stock={stock} status={status} choose={()=>show("share")}/>}
      {section==="map"&&<MapView data={data} open={open}/>}
      {section==="world"&&<Suspense fallback={<p>Loading globe…</p>}><World enabled={!!status} world={data.world}/></Suspense>}
      {section==="compare"&&<Compare intraday={status?.intraday} group={group} replace={index=>show({replace:index})} remove={s=>setGroup(group.filter(t=>t!==s))} add={()=>show("compare")}/>}
      {section==="credits"&&<section>
        <h1>Credits</h1>
        <h4>TradingView Lightweight Charts™</h4>
        <p>Copyright (с) 2025 TradingView, Inc. <a className="link" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">https://www.tradingview.com/</a></p>
        <h4>Market data and design</h4>
        <p>Daily records from NSE, BSE and Yahoo Finance. Land outlines from Natural Earth. Icons by Lucide. Typefaces by Manrope and Space Grotesk contributors.</p>
        <a href="#dashboard" className="link">Return to overview</a>
      </section>}
      {!sections.some(s=>s[0]===section)&&!["share","credits","index"].includes(section)&&<a href="#dashboard">Return to overview</a>}
    </main>
    <footer>NSE and BSE trade files · Yahoo Finance · {fmt(data.available??data.stocks.length,0)} charts for {fmt(data.requested,0)} exchange listings · {day(data.asOf)}<br/>
      {status?.feedFailed?"Daily feed unavailable · Showing saved records":status?.snapshot?"Checking daily records…":status?.daily?"Daily closes · India "+day(status.daily.india)+" · US "+day(status.daily.us):status?status.updating?"Checking for closing records…":status.retry?.length?"Waiting for published records. Automatic retry enabled.":"Automatic close checks enabled":"Saved daily records"}<br/>
      The sample uses today’s constituents. Missing delisted shares can make historical results look better (survivorship bias). · <a href="#credits">Credits</a></footer>
    {modal&&<SearchBox global={globalSearch} indices={typeof modal==="object"||["share","compare","compareFromChart"].includes(modal)} data={directory} directory={modal==="share"||modal==="watchlist"} close={()=>show(null)} exclude={modal==="watchlist"?watch.symbols:(typeof modal==="object"||["compare","compareFromChart"].includes(modal))?[...(modal.from?[modal.from.symbol.slice(3)]:modal==="compareFromChart"?[(market||stock).symbol]:group.map(s=>s.symbol)),...directory.stocks.filter(s=>s.move==null).map(s=>s.symbol)]:[]} select={s=>{
      if(globalSearch&&!s.region&&modal==="share"){selectTicker(s.symbol);show(null)}
      else if(modal==="watchlist"){watch.toggle(s.symbol);show(null)}
      else if(modal.from){setGroup([modal.from,s.region?s:{...s,symbol:"US:"+s.symbol}]);show(null);navigate("compare")}
      else if(typeof modal==="object"){setGroup(group.map((item,i)=>i===modal.replace?s:item));show(null)}
      else if(modal==="compareFromChart"){setGroup([market||stock,s]);show(null);navigate("compare")}
      else if(modal==="compare"){setGroup([...group,s]);show(null)}
      else open(s)
    }}/>}
    {tour>=0&&<div className="guide" role="region" aria-label="Dashboard tour"><div aria-live="polite"><strong>{tour+1} / {steps.length}　{steps[tour][1]}</strong><p>{steps[tour][2]}</p></div>
      <button onClick={()=>guide(tour-1)} disabled={!tour} aria-label="Previous"><ChevronLeft/></button>
      <button className="primary" onClick={()=>guide(tour+1)}>{tour===steps.length-1?"Finish":"Next"}<ArrowRight size={16}/></button>
      <button aria-label="End presentation" onClick={()=>guide(-1)}><X size={18}/></button></div>}
  </div>
}
