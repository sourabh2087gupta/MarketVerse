import {useEffect,useState,useMemo,useRef} from "react"
import {Canvas,useFrame} from "@react-three/fiber"
import {RotateCcw,Minus,Plus} from "lucide-react"
import * as T from "three"
import {marked,useQuotes} from "./marketQuotes"
import {fmt,pct,Spark,tone,webgl,reduced} from "./common"

function point(lon,lat,r=2){
  const a=lon*Math.PI/180,b=lat*Math.PI/180
  return new T.Vector3(r*Math.cos(b)*Math.sin(a),r*Math.sin(b),r*Math.cos(b)*Math.cos(a))
}
const places={"^GSPC":"New York","^IXIC":"New York","^N225":"Tokyo","^HSI":"Hong Kong","CL=F":"Oklahoma","INR=X":"India"}
const direction=n=>n===0?"flat":tone(n)

function Earth({world,markers,land,view}){
  const g=useRef()
  const points=useMemo(()=>world.map(s=>point(s.lon,s.lat)),[world])
  const projected=useMemo(()=>new T.Vector3(),[])
  const lines=useMemo(()=>{
    const vertices=[]
    for(const feature of land.features){
      const shape=feature.geometry
      for(const rings of shape.type==="Polygon"?[shape.coordinates]:shape.coordinates){
        for(const ring of rings){
          for(let i=1;i<ring.length;i++)vertices.push(point(...ring[i-1]),point(...ring[i]))
        }
      }
    }
    return new T.BufferGeometry().setFromPoints(vertices)
  },[land])
  useFrame((state,dt)=>{
    const v=view.current
    if(!v.drag && !v.inspect && !reduced() && performance.now()>v.hold) v.y+=Math.min(dt,.05)*.115
    const r=g.current.rotation
    r.order="XYZ"
    const speed=v.drag||reduced()?1:1-Math.exp(-dt*7)
    r.y+=Math.atan2(Math.sin(v.y-r.y),Math.cos(v.y-r.y))*speed
    r.x+=(v.x-r.x)*speed
    g.current.scale.setScalar(v.scale)
    // Project only the near side. Keep the two New York targets distinct at every zoom.
    const {camera,size:{width,height}}=state
    points.forEach((p,i)=>{
      const el=markers.current[i]
      if(!el)return
      projected.copy(p).applyQuaternion(g.current.quaternion).multiplyScalar(v.scale)
      const front=projected.dot(camera.position)>projected.lengthSq()
      projected.project(camera)
      const x=(1+projected.x)*width/2
      const offset=world[i].symbol==="^GSPC"?18:world[i].symbol==="^IXIC"?-18:0
      const y=(1-projected.y)*height/2+offset
      const visible=front && x>6 && x<width-6 && y>6 && y<height-6
      el.style.visibility=visible?"visible":"hidden"
      if(!visible)return
      el.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`
      if(el.firstElementChild){
        el.firstElementChild.style.left=Math.max(105-x,Math.min(0,width-105-x))+18+"px"
        const below=y<125 || (offset>0 && y+125<height)
        el.firstElementChild.style.top=below?"42px":"-94px"
      }
    })
  })
  return <group ref={g}>
    <mesh><sphereGeometry args={[1.985,80,48]}/><meshBasicMaterial color="#092335"/></mesh>
    <mesh><sphereGeometry args={[1.992,36,18]}/><meshBasicMaterial color="#176877" transparent opacity={.23} wireframe/></mesh>
    <lineSegments geometry={lines}><lineBasicMaterial color="#4fcdcf"/></lineSegments>
  </group>
}
export default function World({world:base,enabled}){
  const quotes=useQuotes(base.map(s=>s.symbol),enabled)
  const world=useMemo(()=>base.map(s=>marked(s,quotes[s.symbol])),[base,quotes])
  const [selected,select]=useState(world[0].symbol), [land,set]=useState(null), [gl]=useState(webgl)
  const active=world.find(s=>s.symbol===selected)||world[0]
  const markers=useRef([])
  const [preview,show]=useState(null)
  const view=useRef({x:world[0].lat*Math.PI/180,y:-world[0].lon*Math.PI/180,scale:1,hold:0})
  function inspect(symbol){
    view.current.inspect=symbol
    view.current.hover=null
    show(symbol)
  }
  function pick(s,fromMarker=false){
    inspect(fromMarker?s.symbol:null)
    select(s.symbol)
    Object.assign(view.current,{x:s.lat*Math.PI/180,y:-s.lon*Math.PI/180,hold:performance.now()+4500})
  }
  function zoom(delta){inspect(null);const v=view.current;v.scale=Math.max(.64,Math.min(1.55,v.scale+delta))}
  function turn(dx,dy){
    const v=view.current
    v.x=Math.max(-1.55,Math.min(1.55,v.x+dy))
    v.y+=dx
    v.hold=performance.now()+900
  }
  function down(e){
    if(e.button!==0)return
    inspect(null)
    view.current.drag=[e.clientX,e.clientY,e.pointerId]
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e){
    const d=view.current.drag
    if(d&&d[2]===e.pointerId){
      const unit=4.5/e.currentTarget.clientHeight
      turn((e.clientX-d[0])*unit,(e.clientY-d[1])*unit)
      d[0]=e.clientX;d[1]=e.clientY
    }else if(!d&&!view.current.inspect&&e.pointerType==="mouse"&&!e.buttons&&!reduced()){
      const prev=view.current.hover
      view.current.hover=[e.clientX,e.clientY]
      if(!prev)return
      const unit=1.1/e.currentTarget.clientHeight
      turn((e.clientX-prev[0])*unit,(e.clientY-prev[1])*unit)
    }
  }
  function up(){
    const v=view.current
    v.drag=null
    v.hold=Math.max(v.hold,performance.now()+900)
  }
  function keys(e){
    const dir={ArrowLeft:[-.22,0],ArrowRight:[.22,0],ArrowUp:[0,-.18],ArrowDown:[0,.18]}[e.key]
    if(dir||e.key==="Escape")inspect(null)
    if(dir){turn(...dir);e.preventDefault()}
  }
  useEffect(()=>{fetch("./land.json").then(r=>r.json()).then(set).catch(()=>set(null))},[])
  return <><h1>Global pulse</h1><p>{gl&&land?"Hover or tap a dot to see the latest available price. Drag or use the arrow keys to rotate. ":""}Select a market, then choose Open chart for its price history.</p>
    <section className="world"><div>
      {world.map(s=><button key={s.symbol} aria-pressed={active===s} className={active===s?"chosen":preview===s.symbol?"previewing":""} onClick={()=>pick(s)}>
        <div>{s.name}<small>{s.stamp}</small></div><Spark stock={s}/><div>{fmt(s.price)}<small className={direction(s.move)}>{pct(s.move)}</small></div>
      </button>)}</div>
      <div className="globe-panel">
        <div className="planet" tabIndex={0} role="region" aria-label="Interactive globe"
          onPointerLeave={e=>{if(e.pointerType==="mouse")inspect(null)}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={keys}>
          {gl&&land?<><Canvas dpr={[1,1.5]} camera={{position:[0,0,5.4],fov:49}}><Earth {...{world,markers,land,view}}/></Canvas>
            {world.map((s,i)=><button key={s.symbol} ref={el=>{markers.current[i]=el}}
              className={"market-pin "+direction(s.move)} aria-label={s.name+" · "+places[s.symbol]} aria-pressed={s===active}
              onPointerDown={e=>e.stopPropagation()}
              onPointerMove={e=>{if(e.pointerType==="mouse"&&!view.current.drag&&preview!==s.symbol)inspect(s.symbol)}}
              onPointerLeave={e=>{if(e.pointerType==="mouse")inspect(null)}}
              onFocus={e=>{if(e.target.matches(":focus-visible"))inspect(s.symbol)}} onBlur={()=>inspect(null)}
              onClick={()=>pick(s,true)}>
              {preview===s.symbol&&<span role="tooltip" className="market-tip">
                <b>{s.name}</b> · {places[s.symbol]}
                <span>Price {fmt(s.price)} <em className={direction(s.move)}>{pct(s.move)}</em></span>
                <small>{s.stamp}</small>
              </span>}
            </button>)}
          </>:<Spark stock={active}/>}
        </div>
        {gl&&land&&<div className="market-key">Vs previous close
          <span className="green">Up</span><span className="red">Down</span><span className="flat">Flat</span>
        </div>}
        <a className="link market-chart" href={"#index/"+encodeURIComponent(active.symbol)} aria-live="polite">
          <strong>{active.name} · {fmt(active.price)} <em className={direction(active.move)}>{pct(active.move)}</em></strong>
          <span>Open chart ↗</span>
        </a>
        {gl&&land&&<div className="orbit-controls">
          <button aria-label="Zoom out" onClick={()=>zoom(-.12)}><Minus size={16}/></button>
          <button aria-label="Recenter globe" onClick={()=>{view.current.scale=1;pick(active)}}><RotateCcw size={16}/></button>
          <button aria-label="Zoom in" onClick={()=>zoom(.12)}><Plus size={16}/></button>
        </div>}
      </div>
    </section></>
}
