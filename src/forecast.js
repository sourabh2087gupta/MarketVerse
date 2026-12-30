export const caps=["Large cap","Mid cap","Small cap","Micro cap","SME"]
export function orderRows(rows,mode){
  const size=s=>caps.includes(s.cap)?caps.indexOf(s.cap):caps.length
  return rows.sort((a,b)=>{
    if(mode==="name")return a.stock.name.localeCompare(b.stock.name)
    if(mode==="down")return (b.down??-1)-(a.down??-1)
    if(mode==="size"&&size(a.stock)!==size(b.stock))return size(a.stock)-size(b.stock)
    return b.p-a.p
  })
}

export const strongThreshold=.55
export function signal(up,down){
  if(!Number.isFinite(up)||!Number.isFinite(down))return "Unavailable"
  if(1-up-down>Math.max(up,down))return "Flat"
  if(up===down)return "Balanced"
  if(Math.max(up,down)<strongThreshold)return up>down?"Slightly bullish":"Slightly bearish"
  return up>down?"Up":"Down"
}

export const signalStyles={"Up":"rise","Slightly bullish":"lean-up","Slightly bearish":"lean-down","Down":"fall"}

export function confidence(up,down){
  const label=signal(up,down)
  if(label==="Unavailable"||label==="Balanced")return null
  return label==="Flat"?1-up-down:Math.max(up,down)
}

export function scenario(data,stock,quote,now=Date.now()){
  const grid=data?.grid,curve=data?.details?.[stock.symbol]?.[2]
  if(!grid||curve?.length!==grid.length||!quote?.sessionOpen||quote.stale||
     !quote.previousClose||quote.sessionDate<=data.asOf||stock.date!==data.asOf||
     Math.abs(quote.previousClose-stock.price)>Math.max(.01,stock.price*.001)||
     !Number.isFinite(Date.parse(quote.asOf))||Math.abs(now-Date.parse(quote.asOf))>20*60000||
     quote.sessionEnd*1000<=now||Date.parse(quote.asOf)<quote.sessionStart*1000)return null
  const r=quote.price/quote.previousClose-1
  if(r<grid[0]||r>grid.at(-1))return null
  const hi=Math.max(1,grid.findIndex(n=>n>=r))
  const w=(r-grid[hi-1])/(grid[hi]-grid[hi-1])
  const [down,up]=curve[hi].map((v,i)=>w*v+(1-w)*curve[hi-1][i])
  return {up,down}
}
