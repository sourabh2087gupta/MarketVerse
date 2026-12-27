const months={"1M":1,"3M":3,"6M":6,"1Y":12,"3Y":36,"5Y":60}
export const periods=["1D","1W",...Object.keys(months),"Max"]
export function startOfRange(last,range){
  if(range==="Max")return "2000-01-01"
  if(range==="1D")return last
  const d=new Date(last+"T00:00:00Z")
  if(range==="1W"||range==="52W")d.setUTCDate(d.getUTCDate()-(range==="1W"?7:364))
  else{
    const day=d.getUTCDate()
    d.setUTCMonth(d.getUTCMonth()-months[range],1)
    const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0))
    d.setUTCDate(Math.min(day,end.getUTCDate()))
  }
  return d.toISOString().slice(0,10)
}

// Anchor the window to the newest selected listing. Never silently substitute an older week.
export function comparison(group,range){
  if(!group.length||group.some(s=>!s.bars.length))return null
  const latest=group.map(s=>s.bars.at(-1)[0]).sort().at(-1)
  const start=range==="1D"?group[0].bars[0][0]:startOfRange(latest,range)
  const dates=group.map(s=>new Set(s.bars.map(r=>r[0])))
  const shared=group[0].bars.filter(([d])=>d>=start&&dates.every(set=>set.has(d)))
  if(shared.length<2)return null
  const first=shared[0][0],last=shared.at(-1)[0]
  const series=group.map(({bars,symbol})=>{
    const rows=bars.filter(([d])=>d>=first&&d<=last)
    const base=range==="1D"?rows[0][1]:rows[0][4]
    return {symbol,points:rows.map(([time,,,,c])=>({time,value:100*(c/base-1)}))}
  })
  return {first,last,series}
}

export const averages=[
  {days:10,color:"#c579ff"},
  {days:20,color:"#ffda54"},
  {days:50,color:"#65d76e"},
  {days:200,color:"#ff405b"}
]

export function movingAverage(bars,n){
  let total=0
  const points=[]
  bars.forEach(([time,,,,close],i)=>{
    total+=close
    if(i>=n)total-=bars[i-n][4]
    if(i>=n-1)points.push({time,value:total/n})
  })
  return points
}

export function priceRange(bars){
  const close=bars.at(-1)[4]
  const start=startOfRange(bars.at(-1)[0],"52W")
  const rows=bars.filter(([date])=>date>start)
  const low=rows.reduce((a,b)=>a[3]<b[3]?a:b)
  const high=rows.reduce((a,b)=>a[2]>b[2]?a:b)
  const span=high[2]-low[3]
  return {low,high,first:rows[0][0],short:bars[0][0]>start,
    position:span?Math.max(0,Math.min(100,100*(close-low[3])/span)):50}
}

// Only use bars visible through the selected replay date.
export function observations(bars){
  const pros=[],cons=[]
  const recent=bars.slice(-21),n=recent.length-1
  const change=(end,start)=>100*(end/start-1)
  if(n){
    const moves=recent.slice(1).map((row,i)=>({date:row[0],value:change(row[4],recent[i][4])}))
    const best=moves.reduce((a,b)=>a.value>b.value?a:b)
    const worst=moves.reduce((a,b)=>a.value<b.value?a:b)
    if(best.value>0)pros.push({...best,label:"Largest gain"})
    if(worst.value<0)cons.push({...worst,label:"Largest decline"})
    const net=change(recent.at(-1)[4],recent[0][4])
    if(n>1&&net)(net>0?pros:cons).push({label:n+"-session change",value:net})
  }
  if(bars.length>=50){
    const avg=bars.slice(-50).reduce((sum,r)=>sum+r[4],0)/50
    const gap=change(bars.at(-1)[4],avg)
    if(Math.abs(gap)>=.005)(gap>0?pros:cons).push({label:"Vs. 50-session average",value:gap})
  }
  return {pros,cons,n,first:recent[0][0]}
}
