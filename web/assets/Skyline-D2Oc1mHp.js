import{j as a,k as B,r as m,x as P}from"./index-BNfDFUHr.js";import{C as _,O as I,u as T,A as V,a as q}from"./react-three-fiber.esm-D4cI5FK4.js";const H=`
varying vec3 p;
varying vec3 tint;
void main(){
  p=position;
  tint=instanceColor;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
}`,J=`
varying vec3 p;
varying vec3 tint;
void main(){
  float edge=step(.448,min(abs(p.x),abs(p.z))) + step(.488,abs(p.y));
  float stripe=step(.86,fract(p.y*54.));
  float face=p.z>.499?.85:.4;
  float light=face*(1.0+p.y*.65) + stripe*.12 + edge*.58;
  gl_FragColor=vec4(tint*light+vec3(.28*edge*length(tint)),1.);
}`;function K({towers:s,focus:G,w:o,h:l,motion:U,pointer:E}){const S=m.useRef(),z=m.useRef(),x=m.useMemo(()=>new I,[]),y=m.useMemo(B,[]),g=m.useMemo(()=>{const r=P(16),M=o<720?36:93,n=[],t=[];for(const c of s){const i=c.green?[.09,1,.77]:[1,.21,.32];for(let u=0;u<M;u++){const b=r()>.22,d=r()>.5;n.push([c.x-o/2+(r()-.5)*c.width,l/2-c.y+(r()-.5)*c.height,(r()-.5)*o,(r()-.5)*l,r()*300,d?(r()-.5)*o*.9:(r()>.5?1:-1)*o*.45,d?(b?.36:-.36)*l:(r()-.5)*l*.72]),t.push(...i)}}return{data:n,positions:new Float32Array(n.length*3),colors:new Float32Array(t)}},[s,o,l]);return T(({clock:r,invalidate:M})=>{const{arrive:n,leave:t}=U.current,c=y?0:r.elapsedTime,i=S.current;if(!i)return;const u=Math.max(0,n-Math.min(1,t*2)),b=G||{};s.forEach((e,p)=>{const{width:v,height:j,green:C,depth:f}=e,A=Math.max(0,1-Math.abs(b.x-e.x)/110)||0;e.lift=(e.lift||0)*.87+A*.13;const F=y?0:Math.sin(c*.62+p)*3+e.lift*21,D=e.x-o/2-E.current.x*f*31,k=l/2-e.y+F+E.current.y*f*19,O=new q().setRGB(...C?[.035,.96,.74]:[1,.15,.245]).multiplyScalar(f*.85+.18+e.lift*.25);x.position.set(D*(1+(1-n)*.8),k-(1-n)*l*.36,f*100+p),x.rotation.set(.105,-e.angle,0);for(let h=0;h<2;h++){const R=h?Math.max(1.25,v*.096):v;x.scale.set(R*u,j*(h?1.69:1)*u,R*.72*u),x.updateMatrix(),i.setMatrixAt(p*2+h,x.matrix),i.setColorAt(p*2+h,O)}}),i.instanceMatrix.needsUpdate=!0,i.instanceColor.needsUpdate=!0;const d=z.current;if(d.visible=n<.999||t>0,d.visible){const e=t?Math.sin(t*Math.PI):1-n;g.data.forEach(([p,v,j,C,f,A,F],D)=>{g.positions.set([p*(1-t)+A*t+j*e,v*(1-t)+F*t+C*e,f*e+160],D*3)}),d.geometry.attributes.position.needsUpdate=!0,d.material.opacity=t?Math.min(1,(1-t)*9):Math.min(1,(1-n)*6)}y&&!i.userData.ready&&(i.userData.ready=!0,M())}),a.jsxs(a.Fragment,{children:[a.jsxs("instancedMesh",{ref:S,args:[null,null,s.length*2],frustumCulled:!1,children:[a.jsx("boxGeometry",{}),a.jsx("shaderMaterial",{vertexShader:H,fragmentShader:J})]},s.length),a.jsxs("points",{ref:z,frustumCulled:!1,children:[a.jsxs("bufferGeometry",{children:[a.jsx("bufferAttribute",{attach:"attributes-position",args:[g.positions,3]}),a.jsx("bufferAttribute",{attach:"attributes-color",args:[g.colors,3]})]},g.data.length),a.jsx("pointsMaterial",{transparent:!0,vertexColors:!0,size:2,sizeAttenuation:!1,blending:V})]})]})}class L extends m.Component{componentDidCatch(){this.props.failed()}static getDerivedStateFromError(){return{failed:!0}}render(){return this.state?.failed?null:this.props.children}}function W(s){return a.jsx(L,{failed:s.failed,children:a.jsx(_,{orthographic:!0,camera:{position:[0,0,500],near:1,far:1400},gl:{alpha:!0,antialias:!0},dpr:[1,s.w<720?1:1.5],frameloop:B()?"demand":"always",children:a.jsx(K,{...s})})})}export{W as default};
