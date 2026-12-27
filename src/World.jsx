import {useEffect,useState,useMemo,useRef} from "react"
import {Canvas,useFrame} from "@react-three/fiber"
import {RotateCcw,Minus,Plus} from "lucide-react"
import * as T from "three"
import {fmt,pct,day,Spark,tone,webgl,reduced} from "./common"

function point(lon,lat,r=2){
  const a=lon*Math.PI/180,b=lat*Math.PI/180
  return new T.Vector3(r*Math.cos(b)*Math.sin(a),r*Math.sin(b),r*Math.cos(b)*Math.cos(a))
}
function Earth({world,active,pick,land,view}){
  const g=useRef()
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
    if(!v.drag && !reduced() && performance.now()>v.hold) v.y+=Math.min(dt,.05)*.115
    const r=g.current.rotation
    r.order="XYZ"
    const speed=v.drag||reduced()?1:1-Math.exp(-dt*7)
    r.y+=Math.atan2(Math.sin(v.y-r.y),Math.cos(v.y-r.y))*speed
    r.x+=(v.x-r.x)*speed
    g.current.scale.setScalar(v.scale)
  })
  return <group ref={g}>
    <mesh><sphereGeometry args={[1.985,80,48]}/><meshBasicMaterial color="#092335"/></mesh>
    <mesh><sphereGeometry args={[1.992,36,18]}/><meshBasicMaterial color="#176877" transparent opacity={.23} wireframe/></mesh>
    <lineSegments geometry={lines}><lineBasicMaterial color="#4fcdcf"/></lineSegments>
    {world.map(s=><mesh key={s.symbol} position={point(s.lon,s.lat,2.02)} onClick={e=>{e.stopPropagation();if(e.delta<5)pick(s)}}>
      <sphereGeometry args={[s===active?.066:.04,16,12]}/><meshBasicMaterial color={s.move<0?"#ff4c6b":"#4afbcc"}/></mesh>)}
  </group>
}
export default function World({world}){
  const [active,select]=useState(world[0]), [land,set]=useState(null), [gl]=useState(webgl)
  const view=useRef({x:world[0].lat*Math.PI/180,y:-world[0].lon*Math.PI/180,scale:1,hold:0})
  function pick(s){
    select(s)
    Object.assign(view.current,{x:s.lat*Math.PI/180,y:-s.lon*Math.PI/180,hold:performance.now()+4500})
  }
  function zoom(delta){const v=view.current;v.scale=Math.max(.64,Math.min(1.55,v.scale+delta))}
  function turn(dx,dy){
    const v=view.current
    v.x=Math.max(-1.55,Math.min(1.55,v.x+dy))
    v.y+=dx
    v.hold=performance.now()+900
  }
  function down(e){
    if(e.button!==0)return
    view.current.hover=null
    view.current.drag=[e.clientX,e.clientY,e.pointerId]
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e){
    const d=view.current.drag
    if(d&&d[2]===e.pointerId){
      const unit=4.5/e.currentTarget.clientHeight
      turn((e.clientX-d[0])*unit,(e.clientY-d[1])*unit)
      d[0]=e.clientX;d[1]=e.clientY
    }else if(!d&&e.pointerType==="mouse"&&!e.buttons&&!reduced()){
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
    if(dir){turn(...dir);e.preventDefault()}
  }
  useEffect(()=>{fetch("./land.json").then(r=>r.json()).then(set).catch(()=>set(null))},[])
  return <><h1>Global pulse</h1><p>Move your cursor over the globe, drag it or use the arrow keys. Rotation resumes automatically. Select a market to center it and see its last close.</p>
    <section className="world"><div>
      {world.map(s=><button key={s.symbol} className={active===s?"chosen":""} onClick={()=>pick(s)}>
        <div>{s.name}<small>{day(s.date)}</small></div><Spark stock={s}/><div>{fmt(s.price)}<small className={tone(s.move)}>{pct(s.move)}</small></div>
      </button>)}</div>
      <div className="globe-panel">
        <div className="planet" tabIndex={0} role="region" aria-label="Interactive globe"
          onPointerLeave={()=>{view.current.hover=null}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={keys}>
          {gl&&land?<Canvas dpr={[1,1.5]} camera={{position:[0,0,5.4],fov:49}}><Earth {...{world,active,pick,land,view}}/></Canvas>:<Spark stock={active}/>}
        </div>
        <a className="link" href={"#index/"+encodeURIComponent(active.symbol)}><strong>{active.name}　{fmt(active.price)}　<em className={tone(active.move)}>{pct(active.move)}</em> ↗</strong></a>
        {gl&&land&&<div className="orbit-controls">
          <button aria-label="Zoom out" onClick={()=>zoom(-.12)}><Minus size={16}/></button>
          <button aria-label="Recenter globe" onClick={()=>{view.current.scale=1;pick(active)}}><RotateCcw size={16}/></button>
          <button aria-label="Zoom in" onClick={()=>zoom(.12)}><Plus size={16}/></button>
        </div>}
      </div>
    </section></>
}
