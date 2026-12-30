import {createRoot} from "react-dom/client"
import {Component,useMemo,useState,lazy,Suspense,useEffect} from "react"
import "@fontsource-variable/manrope/index.css"
import "@fontsource-variable/space-grotesk/index.css"
import "./style.css"
import {api,staticSite} from "./endpoints"
import Theme from "./Theme"
import Intro from "./Intro"
import {Backdrop} from "./Backdrop"
import {useData,ErrorBox,CloseReport} from "./common"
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
  const data=useMemo(()=>base?{...base,
    world:base.world.filter(s=>s.symbol!=="^NSEI"),
    markets:catalog?.items||[],
    stocks:[...base.stocks,...(more?.stocks||[])],
    available:base.available+(more?.available||0),
    requested:base.requested+(more?.requested||0),missingExchange:!!extraError}:null,[base,more,extraError,catalog])
  useEffect(()=>{
    let version=document.querySelector('meta[name="marketverse-release"]')?.content
    let checking=false
    let requested=""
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
      try{
        const res=await fetch(api("status"),{cache:"no-store",signal:AbortSignal.timeout(45000)})
        if(res.ok){
          const live=await res.json()
          checkClose(live)
          setStatus(old=>({...old,intraday:live.intraday,statements:live.statements}))
        }
      }catch{/* Completed sessions remain available while quotes reconnect. */}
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
        if(version && state.version && state.version!==version&&!state.updating){
          // A cached launch page and a fresh status response must not cause a reload loop.
          const key="marketverse.lastRefresh"
          try{
            if(Date.now()-Number(sessionStorage.getItem(key))>90000){
              sessionStorage.setItem(key,String(Date.now()))
              location.reload()
            }
          }catch{
            // Storage may be disabled. Only reload for changes seen after startup.
            if(version!==document.querySelector('meta[name="marketverse-release"]')?.content)location.reload()
            version=state.version
          }
        }
        if(!version)version=state.version
        setStatus(old=>staticSite?{...old,...state}:state)
      }catch{/* Keep the quote timer active during brief network failures. */}
      finally{checking=false}
    }
    check()
    const timer=setInterval(check,60000)
    document.addEventListener("visibilitychange",check)
    window.addEventListener("pageshow",check)
    window.addEventListener("online",check)
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check);window.removeEventListener("pageshow",check)}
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
  const loading=<div className="center">{slow?<div>Connecting to MarketVerse… The free server may take a minute to start. <button className="btn" onClick={()=>location.reload()}>Retry</button></div>:"Loading MarketVerse…"}</div>
  if(error)return <ErrorBox/>
  if(!data)return loading
  const newer=overlay?.latest>data.asOf?overlay:null
  return <CloseReport.Provider value={newer}><Backdrop dashboard={Boolean(route)}>
    {route?<Suspense fallback={loading}><Dashboard data={data} route={route} status={status}/></Suspense>:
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
