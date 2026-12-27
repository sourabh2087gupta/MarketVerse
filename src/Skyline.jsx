import {Canvas,useFrame} from "@react-three/fiber"
import {useMemo,useRef,Component} from "react"
import * as T from "three"
import {random} from "./art"
import {reduced} from "./common"

const vertexShader=`
varying vec3 p;
varying vec3 tint;
void main(){
  p=position;
  tint=instanceColor;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
}`
const fragmentShader=`
varying vec3 p;
varying vec3 tint;
void main(){
  float edge=step(.448,min(abs(p.x),abs(p.z))) + step(.488,abs(p.y));
  float stripe=step(.86,fract(p.y*54.));
  float face=p.z>.499?.85:.4;
  float light=face*(1.0+p.y*.65) + stripe*.12 + edge*.58;
  gl_FragColor=vec4(tint*light+vec3(.28*edge*length(tint)),1.);
}`
function Field({towers,focus,w,h,motion,pointer}){
  const mesh=useRef(), points=useRef(), temp=useMemo(()=>new T.Object3D(),[])
  const staticMode=useMemo(reduced,[])
  const buf=useMemo(()=>{
    const rand=random(16), count=w<720?36:93
    const data=[], colors=[]
    for(const t of towers){
      const col=t.green?[.09,1,.77]:[1,.21,.32]
      for(let i=0;i<count;i++){
        const bar=rand()>.22, side=rand()>.5
        data.push([t.x-w/2+(rand()-.5)*t.width,h/2-t.y+(rand()-.5)*t.height,
          (rand()-.5)*w,(rand()-.5)*h,rand()*300,side?(rand()-.5)*w*.9:(rand()>.5?1:-1)*w*.45,
          side?(bar?.36:-.36)*h:(rand()-.5)*h*.72])
        colors.push(...col)
      }
    }
    return {data,positions:new Float32Array(data.length*3),colors:new Float32Array(colors)}
  },[towers,w,h])
  useFrame(({clock,invalidate})=>{
    const {arrive:a,leave:l}=motion.current
    const tm=staticMode?0:clock.elapsedTime
    const obj=mesh.current
    if(!obj)return
    const alpha=Math.max(0,a-Math.min(1,l*2))
    const hovered=focus||{}
    towers.forEach((t,i)=>{
      const {width,height,green,depth}=t
      const lift=Math.max(0,1-Math.abs(hovered.x-t.x)/110)||0
      t.lift=(t.lift||0)*.87+lift*.13
      const raise=staticMode?0:Math.sin(tm*.62+i)*3+t.lift*21
      const x=t.x-w/2-pointer.current.x*depth*31
      const y=h/2-t.y+raise+pointer.current.y*depth*19
      const color=new T.Color().setRGB(...(green?[.035,.96,.74]:[1,.15,.245])).multiplyScalar(depth*.85+.18+t.lift*.25)
      temp.position.set(x*(1+(1-a)*.8),y-(1-a)*h*.36,depth*100+i)
      temp.rotation.set(.105,-t.angle,0)
      for(let j=0;j<2;j++){
        const b=j?Math.max(1.25,width*.096):width
        temp.scale.set(b*alpha,height*(j?1.69:1)*alpha,b*.72*alpha)
        temp.updateMatrix()
        obj.setMatrixAt(i*2+j,temp.matrix)
        obj.setColorAt(i*2+j,color)
      }
    })
    obj.instanceMatrix.needsUpdate=true
    obj.instanceColor.needsUpdate=true
    const particles=points.current
    particles.visible=a<.999||l>0
    if(particles.visible){
      const scatter=l?Math.sin(l*Math.PI):1-a
      buf.data.forEach(([x,y,dx,dy,z,fx,fy],i)=>{
        buf.positions.set([x*(1-l)+fx*l+dx*scatter,y*(1-l)+fy*l+dy*scatter,z*scatter+160],i*3)
      })
      particles.geometry.attributes.position.needsUpdate=true
      particles.material.opacity=l?Math.min(1,(1-l)*9):Math.min(1,(1-a)*6)
    }
    if(staticMode&&!obj.userData.ready){obj.userData.ready=true;invalidate()}
  })
  return <>
    <instancedMesh key={towers.length} ref={mesh} args={[null,null,towers.length*2]} frustumCulled={false}>
      <boxGeometry/><shaderMaterial vertexShader={vertexShader} fragmentShader={fragmentShader}/>
    </instancedMesh>
    <points ref={points} frustumCulled={false}>
      <bufferGeometry key={buf.data.length}>
        <bufferAttribute attach="attributes-position" args={[buf.positions,3]}/>
        <bufferAttribute attach="attributes-color" args={[buf.colors,3]}/>
      </bufferGeometry>
      <pointsMaterial transparent vertexColors size={2} sizeAttenuation={false} blending={T.AdditiveBlending}/>
    </points>
  </>
}
class Boundary extends Component{
  componentDidCatch(){this.props.failed()}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state?.failed?null:this.props.children}
}
export default function Skyline(props){
  return <Boundary failed={props.failed}><Canvas orthographic camera={{position:[0,0,500],near:1,far:1400}}
    gl={{alpha:true,antialias:true}} dpr={[1,props.w<720?1:1.5]} frameloop={reduced()?"demand":"always"}>
    <Field {...props}/>
  </Canvas></Boundary>
}
