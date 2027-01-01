import {createRoot} from "react-dom/client"
import {Component,useMemo,useState,lazy,Suspense,useEffect} from "react"
import "@fontsource-variable/manrope/index.css"
import "@fontsource-variable/space-grotesk/index.css"
import "./style.css"
import {api,staticSite} from "./endpoints"
import Theme from "./Theme"
import Intro from "./Intro"
import {Backdrop} from "./Backdrop"
import {applyClose} from "./rollover"
import {useData,ErrorBox,CloseReport,refreshData,Logo} from "./common"
const Dashboard=lazy(()=>import("./Dashboard"))

class StartupBoundary extends Component{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    if(!this.state.failed)return this.props.children
    return <div className="center" role="alert"><div>MarketVerse couldn’t open this view.
      <p><button className="btn" onClick={()=>location.reload()}>Retry</button>{" "}
      <a href="#dashboard" onClick={e=>{e.preventDefault();location.hash="dashboard";location.reload()}}>Open dashboard</a></p>
    </div></div>
  }
}

function App(){
  const [status,setStatus]=useState(null)
  const [overlay,setOverlay]=useState(null)
  const {data:base,error}=useData("index.json",status?.daily?.india)
  const {data:more,error:extraError}=useData("listings.json",status?.daily?.india)
  const {data:catalog}=useData("benchmarks.json")
  const snapshot=useMemo(()=>base?{...base,
    world:base.world.filter(s=>s.symbol!=="^NSEI").map(s=>{
      const market=catalog?.items.find(m=>m.symbol===s.symbol)
      return market?.date>=s.date?{...s,...market}:s
    }),
    markets:catalog?.items||[],
    stocks:[...base.stocks,...(more?.stocks||[])],
    available:base.available+(more?.available||0),
    requested:base.requested+(more?.requested||0),missingExchange:!!extraError}:null,[base,more,extraError,catalog])
  const newer=useMemo(()=>{
    if(!overlay||!snapshot||overlay.latest<=snapshot.asOf&&(!more||more.asOf>=overlay.latest))return null
    const updates={...overlay.updates}
    for(const market of snapshot?.markets||[]){
      const rows=overlay.benchmarks?.[market.symbol]
      if(rows?.length)updates[market.file]=rows
    }
    return {...overlay,updates}
  },[overlay,snapshot,more])
  const data=useMemo(()=>applyClose(snapshot,newer),[snapshot,newer])
  useEffect(()=>{
    const shell=document.querySelector('meta[name="marketverse-shell"]')?.content
    let version=document.querySelector('meta[name="marketverse-release"]')?.content
    let checking=false
    let requested=""
    let lastDaily,connecting=false,remoteFeed
    async function checkClose(live){
      const date=live.indiaClose
      if(!date||date<=live.daily?.india||date<=requested)return
      requested=date
      try{
        const r=await fetch(api("closing-report"),{cache:"no-store",signal:AbortSignal.timeout(20000)})
        const report=await r.json()
        if(!report.backup||report.latest!==date||!(report.prior<date)||!report.rows)throw Error("Incomplete close")
        setOverlay(old=>old?.latest>date?old:report)
      }catch{requested=""}
    }
    async function connect(){
      if(connecting)return
      connecting=true
      try{
        const res=await fetch(api("status"),{cache:"no-store",signal:AbortSignal.timeout(45000)})
        if(res.ok){
          const live=await res.json()
          checkClose(live)
          if(remoteFeed&&live.daily?.sha256&&remoteFeed!==live.daily.sha256)refreshData()
          remoteFeed=live.daily?.sha256||remoteFeed
          setStatus(old=>({...old,intraday:live.intraday,statements:live.statements}))
        }
      }catch{/* Completed sessions remain available while quotes reconnect. */}
      finally{connecting=false}
    }
    async function check(){
      if(checking||document.hidden)return
      checking=true
      try{
        if(staticSite)connect()
        const r=await fetch(staticSite?"./release.json":api("status"),{cache:"no-store",signal:AbortSignal.timeout(45000)})
        if(!r.ok||!r.headers.get("content-type")?.includes("json"))return
        const state=await r.json()
        if(!staticSite)checkClose(state)
        if(state.daily?.india&&lastDaily?.india>state.daily.india)return
        if(shell&&state.shell&&shell!==state.shell){
          try{
            const key="marketverse.lastShell"
            if(sessionStorage.getItem(key)!==state.shell){
              sessionStorage.setItem(key,state.shell)
              location.reload()
              return
            }
          }catch{/* Data can refresh with browser storage disabled. */}
        }
        if(!state.updating&&((version&&state.version&&state.version!==version)||
            (lastDaily&&state.daily&&["india","us"].some(k=>state.daily[k]>lastDaily[k])))){
          refreshData()
        }
        version=state.version||version
        lastDaily=state.daily||lastDaily
        setStatus(old=>staticSite?{...old,...state}:state)
      }catch{/* Keep the quote timer active during brief network failures. */}
      finally{checking=false}
    }
    check()
    const timer=setInterval(check,30000)
    const resume=()=>{refreshData();check()}
    window.addEventListener("focus",check)
    document.addEventListener("visibilitychange",check)
    window.addEventListener("pageshow",check)
    window.addEventListener("online",resume)
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",resume);window.removeEventListener("focus",check);window.removeEventListener("pageshow",check)}
  },[])
  const [route,set]=useState(location.hash.slice(1))
  useEffect(()=>{
    const change=()=>{set(location.hash.slice(1));scrollTo(0,0)}
    window.addEventListener("hashchange",change)
    return ()=>window.removeEventListener("hashchange",change)
  },[])
  const [slow,waited]=useState(false)
  useEffect(()=>{
    const timer=setTimeout(()=>waited(true),9000)
    return ()=>clearTimeout(timer)
  },[])
  const loading=<div className="center"><div><Logo onClick={()=>location.hash=""}/>{slow?<div>Connecting to MarketVerse… The free server may take a minute to start. <button className="btn" onClick={()=>location.reload()}>Retry</button></div>:<p>Loading market data…</p>}</div></div>
  if(error)return <div><Logo onClick={()=>location.hash=""}/><ErrorBox/></div>
  if(!data)return loading
  return <CloseReport.Provider value={newer}><Backdrop dashboard={Boolean(route)}>
    {route?<Suspense fallback={loading}><Dashboard data={data} route={route} status={newer?{...status,daily:{...status?.daily,india:newer.latest}}:status}/></Suspense>:
      <Intro enabled={!!status?.intraday} data={data} enter={path=>location.hash=path||"dashboard"}/>}
  </Backdrop></CloseReport.Provider>
}
createRoot(document.getElementById("root")).render(<StartupBoundary><Theme><App/></Theme></StartupBoundary>)
if(import.meta.env.PROD&&"serviceWorker" in navigator){
  navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(({active})=>{
    const warm=()=>active?.postMessage({assets:performance.getEntriesByType("resource").map(r=>r.name).filter(name=>name.startsWith(location.origin+"/assets/"))})
    warm()
    window.addEventListener("load",warm,{once:true})
    setTimeout(warm,3000)
  }).catch(()=>{/* Web access works without installation. */})
}
