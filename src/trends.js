import {averages} from "./priceHistory.js"

export function screen(stocks,date,estimates,venue="",ordered=false,query=""){
  const probabilities=new Map(date&&estimates?.asOf===date?estimates.rows:[])
  const matches=[],term=query.trim().toUpperCase()
  const above=averages.map(()=>0)
  let eligible=0
  for(const s of stocks){
    if(venue&&!(venue==="SME"?s.sme:(s.exchange||"NSE")===venue))continue
    if(term&&![s.name,s.symbol,s.ticker,s.code].join(" ").toUpperCase().includes(term))continue
    const {trendClose:price=s.price,sma}=s
    if(!date||s.date!==date||!Number.isFinite(price)||sma?.length!==averages.length||
      !sma.every(x=>Number.isFinite(x)&&x>0))continue
    eligible++
    sma.forEach((x,i)=>{if(price>x)above[i]++})
    if(price<=Math.max(...sma))continue
    if(ordered&&!sma.every((x,i)=>i===0||x<sma[i-1]))continue
    const gaps=sma.map(x=>100*(price/x-1))
    matches.push({stock:s,price,gap:Math.min(...gaps),prob:probabilities.get(s.symbol)})
  }
  return {matches,eligible,above}
}

// Match by security identifier, never by a similar company name or ticker.
export function groupListings(matches,selected={},descending=true){
  const groups=new Map()
  for(const row of matches){
    const {isin,symbol}=row.stock
    const id=isin||symbol
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(row)
  }
  return [...groups.entries()].map(([id,rows])=>{
    const current=rows.find(r=>r.stock.symbol===selected[id])||rows[0]
    return {id,rows,current}
  }).sort(({current:a},{current:b})=>{
    const validA=Number.isFinite(a.prob),validB=Number.isFinite(b.prob)
    if(validA!==validB)return validA?-1:1
    if(validA&&a.prob!==b.prob)return descending?b.prob-a.prob:a.prob-b.prob
    return (a.stock.ticker||a.stock.symbol).localeCompare(b.stock.ticker||b.stock.symbol)
  })
}
