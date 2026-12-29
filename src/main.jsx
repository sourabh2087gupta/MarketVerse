import {createRoot} from "react-dom/client"
import {Component,useMemo,useState,lazy,Suspense,useEffect} from "react"
import "@fontsource-variable/manrope/index.css"
import "@fontsource-variable/space-grotesk/index.css"
import "./style.css"
import Intro from "./Intro"
import {Backdrop} from "./Backdrop"
import {useData,ErrorBox} from "./common"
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
  const {data:base,error}=useData("index.json")
  const {data:more,error:extraError}=useData("listings.json")
  const {data:catalog}=useData("benchmarks.json")
  const [status,setStatus]=useState(null)
  const data=useMemo(()=>base&&(more||extraError)?{...base,
    world:base.world.filter(s=>s.symbol!=="^NSEI"),
    markets:catalog?.items||[],
    stocks:[...base.stocks,...(more?.stocks||[])],
    available:base.available+(more?.available||0),
    requested:base.requested+(more?.requested||0),missingExchange:!!extraError}:null,[base,more,extraError,catalog])
  useEffect(()=>{
    let version=document.querySelector('meta[name="marketverse-release"]')?.content
    let checking=false
    async function check(){
      if(checking||document.hidden)return
      checking=true
      try{
        const r=await fetch("./api/status",{cache:"no-store"})
        if(!r.ok||!r.headers.get("content-type")?.includes("json"))return
        const state=await r.json()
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
        setStatus(state)
      }catch{/* Keep the quote timer active during brief network failures. */}
      finally{checking=false}
    }
    check()
    const timer=setInterval(check,60000)
    document.addEventListener("visibilitychange",check)
    window.addEventListener("online",check)
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check)}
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
  return <Backdrop dashboard={Boolean(route)}>
    {route?<Suspense fallback={loading}><Dashboard data={data} route={route} status={status}/></Suspense>:
      <Intro enabled={!!status} data={data} enter={path=>location.hash=path||"dashboard"}/>}
  </Backdrop>
}
createRoot(document.getElementById("root")).render(<StartupBoundary><App/></StartupBoundary>)
if(import.meta.env.PROD&&"serviceWorker" in navigator){
  navigator.serviceWorker.register("./sw.js").catch(()=>{/* Web access works without installation. */})
}
