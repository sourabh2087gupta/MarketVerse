import {lazy,Suspense,useRef,useState,useEffect,useMemo} from "react"
import {ArrowRight,ArrowUpRight,Mouse,Globe2,ChevronDown,ChevronUp,MoveUpRight,MoveDownRight,Search} from "lucide-react"
import {gsap} from "gsap"
import {Logo,Spark,day,fmt,pct,tone,reduced,webgl} from "./common"
import {landscape,paint,drawFlat} from "./art"
import Install from "./Install"
import {marked,useQuotes} from "./marketQuotes"
const Skyline=lazy(()=>import("./Skyline"))

export default function Intro({data,enter,enabled}){
  const [global,setGlobal]=useState(false), [focus,setFocus]=useState(null)
  const [gl,setGl]=useState(webgl), [size,resize]=useState([innerWidth,innerHeight])
  const backdrop=useRef(), fallback=useRef(), pointer=useRef({x:0,y:0}), start=useRef(), page=useRef()
  const motion=useRef({arrive:reduced()?1:0,leave:0})
  const stocks=global?data.world:data.stocks.slice(0,50)
  const [w,h]=size
  const towers=useMemo(()=>landscape(stocks,w,h,global),[data,w,h,global])
  useEffect(()=>{
    const onResize=()=>resize([innerWidth,innerHeight])
    const onKey=e=>{
      if(document.querySelector("dialog[open]"))return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();enter("dashboard/search")}
      if(e.key==="ArrowDown")setGlobal(true)
      if(e.key==="ArrowUp")setGlobal(false)
      if(e.key==="Escape")enter()
    }
    window.addEventListener("resize",onResize)
    window.addEventListener("keydown",onKey)
    return ()=>{window.removeEventListener("resize",onResize);window.removeEventListener("keydown",onKey)}
  },[])
  useEffect(()=>{
    setFocus(null)
    paint(backdrop.current,towers,w,h)
    if(!gl)drawFlat(fallback.current,towers,w,h)
    if(!reduced()){
      gsap.fromTo(backdrop.current,{scale:1.12,opacity:.25},{scale:1,opacity:1,duration:1.25,ease:"power3.out"})
      const tween=gsap.fromTo(motion.current,{arrive:0},{arrive:1,duration:1.55,ease:"power3.out"})
      return ()=>tween.kill()
    }
  },[towers,gl])
  function inspect(e){
    const x=e.clientX,y=e.clientY
    if(!reduced())pointer.current={x:x/w-.5,y:y/h-.5}
    const hit=towers.findLast(t=>Math.abs(t.x-x-pointer.current.x*t.depth*31)<t.width*.6+4&&y>=t.y-t.height*.95-15&&y<t.y+t.height*.9+10)
    setFocus(hit||null)
  }
  function go(path){
    if(reduced()||!gl)return enter(path)
    if(motion.current.leave)return
    gsap.to(".intro-ui",{autoAlpha:0,y:-15,duration:.35})
    gsap.to(motion.current,{leave:1,duration:1.05,ease:"power2.inOut",onComplete:()=>enter(path)})
  }
  const ticker=data.markets.filter(s=>s.region===(global?"Global":"India")).slice(0,5)
  const quotes=useQuotes(ticker.map(s=>s.symbol),enabled)
  const s=focus?.stock
  const positive=stocks.filter(s=>s.move>0).length
  return <main className="intro" ref={page} onWheel={e=>{if(Math.abs(e.deltaY)>10)setGlobal(e.deltaY>0)}}
    onPointerMove={inspect} onPointerLeave={()=>setFocus(null)}
    onTouchStart={e=>{start.current=e.touches[0].clientY;inspect(e.touches[0])}}
    onTouchEnd={e=>{const diff=start.current-e.changedTouches[0].clientY;if(Math.abs(diff)>35)setGlobal(diff>0)}}>
    <canvas className="art" ref={backdrop}/>
    <div className="sky" onClick={()=>{if(s)go((global?"index/":"share/")+encodeURIComponent(s.symbol))}}>
      {gl?<Suspense fallback={null}><Skyline {...{towers,pointer,motion,focus,w,h}} failed={()=>setGl(false)}/></Suspense>:<canvas ref={fallback} className="art"/>}
    </div>
    <header className="top intro-ui"><Logo onClick={()=>setGlobal(false)}/>
      <div className="intro-right"><span className="asof"><span className="dot"/>Market close <i/> {day(data.asOf)}</span>
      <button className="intro-search" onClick={()=>enter("dashboard/search")}><Search size={16}/>Search shares</button>
      <button className="skip" onClick={()=>enter()}>Skip intro <ArrowUpRight size={16}/></button></div>
    </header>
    <div className="copy intro-ui">
      <div className="eyebrow"><span className="line"/>{global?"Global markets":"Indian markets"}</div>
      <h1>Market<br/><span>Verse</span></h1>
      <p>{global?"See how markets around the world moved, from Tokyo to New York.":"Explore the Nifty 50 in 3D. Each candle is a stock. Its height shows the day’s move."}</p>
      <div className="intro-actions">
        <button className="primary" onClick={()=>go()}>Enter Dashboard <ArrowRight size={21}/></button>
        <Install/>
      </div>
    </div>
    <div className="rail intro-ui">
      {[false,true].map((v,i)=><button key={i} className={v===global?"active":""} aria-label={v?"World markets":"Indian markets"} onClick={()=>setGlobal(v)}>0{i+1}<b/></button>)}
    </div>
    {s&&<div className="bubble" style={{left:Math.max(12,Math.min(w-226,focus.x-106)),top:Math.max(70,focus.y-focus.height*.76-133)}}>
      <div><strong>{s.symbol}</strong><em className={tone(s.move)}>{pct(s.move)}</em></div>
      <small>{s.name} · {day(s.date)}</small><div>{fmt(s.price)}<Spark stock={s}/></div>
    </div>}
    <div className="info intro-ui"><button onClick={()=>setGlobal(!global)}><Mouse size={19}/><span>{global?"Scroll up for India":"Scroll to explore"}</span>{global?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>
      <div className="breadth"><Globe2 size={17}/>{global?"World":"Nifty 50"}<i/><span className="green"><MoveUpRight size={14}/>{positive} up</span><span className="red"><MoveDownRight size={14}/>{stocks.filter(s=>s.move<0).length} down</span></div>
    </div>
    <div className="ticker intro-ui">
      {ticker.map(s=>marked(s,quotes[s.symbol])).map(s=><button key={s.symbol} onClick={()=>enter("index/"+encodeURIComponent(s.symbol))}><div><strong>{s.symbol==="^DJI"?"Dow Jones":s.name}</strong><div>{fmt(s.price)} <em className={tone(s.move)}>{pct(s.move)}</em></div></div><Spark stock={s}/></button>)}
    </div>
  </main>
}
