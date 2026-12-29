// Stable positions keep the same instrument under the cursor across renders.
export function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
export function landscape(stocks,w,h,global){
  const rand=random(65), mobile=w<720
  const sorted=stocks.slice().sort((a,b)=>Math.abs(b.move)-Math.abs(a.move))
  const max=Math.abs(sorted[0].move)||1
  const n=stocks.length
  const towers=sorted.map((stock,i)=>{
    const depth=global?1:1-(i%3)*.29
    const q=global?[.54,.32,.72,.16,.89,.01,1][i]:(i<9?[.55,.66,.4,.82,.35,.74,.60,.16,.45][i]:((i*.61803)%1))
    const lift=Math.exp(-((q-.57)**2)*13)
    const x=w*(mobile?.055+q*.88:.385+q*.59)
    const center=h*((mobile?.704:.631)-(mobile?.06:.20)*lift+(rand()-.5)*(mobile?.065:.146)+(.8-depth)*.12)
    return resizeTower({x,center,depth,angle:rand()*.55+.25},stock,w,h,global,max)
  })
  return towers.sort((a,b)=>a.depth-b.depth||a.y-b.y)
}

export function resizeTower(layout,stock,w,h,global,max){
  const {center,depth}=layout, mobile=w<720
  const height=h*(mobile?.157:.305)*(.12+.88*Math.sqrt(Math.abs(stock.move)/max))*(.75+depth*.26)
  const y=Math.min(h*.795-height*.86,center)
  const width=Math.min(w*(global?.032:mobile?.026:.017),height*.40)*(depth*.72+.28)
  return {...layout,y,height,width,stock,green:stock.move>=0}
}

function surface(canvas,w,h){
  const dpr=Math.min(devicePixelRatio,1.6)
  canvas.width=w*dpr;canvas.height=h*dpr
  const c=canvas.getContext("2d")
  c.scale(dpr,dpr)
  return c
}
export function paint(canvas,towers,w,h){
  const c=surface(canvas,w,h), rand=random(454)
  const mobile=w<720, center=mobile?.51:.71, base=mobile?.78:.705
  function glow(x,y,r,col,alpha){
    let g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,col);g.addColorStop(1,"transparent")
    c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
  }
  c.globalCompositeOperation="lighter"
  glow(w*center,h*(base-.165),w*.44,"#005d71",.46)
  glow(w*.93,h*.34,w*.33,"#183163",.38)
  for(let i=0;i<w*2;i++){
    const x=rand()*w,y=rand()*h,r=rand()**5*1.36+.26
    c.fillStyle=rand()>.5?"#4bc4ff":"#e1fbff"
    c.globalAlpha=rand()*(x<w*.4?.26:.67)
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
    if(r>1.4)glow(x,y,6,"#169bea",.45)
  }
  // A receding wire surface and drifting points below the price skyline.
  for(let j=0;j<95;j++){
    const d=j/95
    c.beginPath()
    for(let x=-4;x<w+5;x+=4){
      const u=x/w
      const y=h*(base-.11+d*d*.4+.065*Math.sin(8*u-4*d+2.6)+.04*Math.sin(u*13+3*d)+.03*Math.cos(18*u-2*d))
      c.lineTo(x,y)
      if(rand()>.58){
        c.globalAlpha=(.2+rand()*.62)*(1-d*.85)*Math.min(1,u*2)
        c.fillStyle="#37bfbf";c.fillRect(x,y,1.3,1.3)
      }
    }
    c.globalAlpha=.11*(1-d);c.strokeStyle="#178eae";c.lineWidth=.78;c.stroke()
  }
  for(const t of towers){
    const {x,y,width:b,height:l,green,depth}=t
    const col=green?"#00e7be":"#ff2955"
    c.save();c.translate(x,y);c.scale(1,2.4);glow(0,0,b*3.3,col,.13*depth);c.restore()
    const floor=(base+.03*Math.sin(x/w*12)+.085*depth)*h
    c.globalAlpha=.14*depth;c.strokeStyle=col;c.lineWidth=.8
    c.beginPath();c.moveTo(x,y);c.lineTo(x,floor);c.stroke()
    c.save();c.translate(x,floor);c.scale(1,.21)
    glow(0,0,b*4,col,.27)
    c.strokeStyle=col;c.globalAlpha=.45;c.beginPath();c.arc(0,0,b*1.65,0,7);c.stroke()
    c.restore()
    for(let i=0;i<92;i++){
      c.globalAlpha=rand()**2*.85*depth;c.fillStyle=col
      const sz=rand()*1.9
      c.fillRect(x+(rand()-.5)*b*5,y+(rand()-.5)*(l*2.5+60),sz,sz)
    }
  }
}
export function drawFlat(canvas,towers,w,h){
  const c=surface(canvas,w,h)
  for(const {x,y,width:b,height:l,green,depth} of towers){
    c.globalAlpha=depth
    const col=green?"#15efbc":"#ff425d"
    c.fillStyle=col;c.shadowColor=col;c.shadowBlur=11
    c.fillRect(x-1,y-l*.83,2,l*1.68)
    c.fillRect(x-b/2,y-l/2,b,l)
    c.shadowBlur=0;c.fillStyle="#06142580";c.fillRect(x+b*.18,y-l/2,b*.32,l)
    c.fillStyle="#ffffffaa";c.fillRect(x-b*.5,y-l/2,1.6,l)
  }
}
