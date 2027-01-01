// The verified report can arrive before the training job. Use only actual trades.
export function applyHistory(file,history,report){
  const extra=report?.updates?.[file]
  if(!history?.bars?.length||!extra?.length)return history
  const additions=extra.filter(b=>b[0]>history.bars.at(-1)[0]&&b[0]<=report.latest)
  return additions.length?{...history,bars:[...history.bars,...additions],pending:true,forecasts:[]}:history
}

export function applyClose(snapshot,report){
  if(!report||!snapshot||report.latest<snapshot.asOf)return snapshot
  function update(s){
    const key=s.file||"listing-"+s.symbol
    const extra=report.updates?.[key]||report.benchmarks?.[s.symbol]
    const trades=extra?.filter(b=>(!s.date||b[0]>s.date)&&b[0]<=report.latest)
    if(!trades?.length)return s
    const last=trades.at(-1)
    const price=last[4],previous=trades.at(-2)?.[4]??s.price
    const spark=s.spark&&[...s.spark,...trades.map(b=>b[4])].slice(-30)
    return {...s,date:last[0],price,move:previous>0?(price/previous-1)*100:null,
      spark,sma:report.averages?.[key]??null,trendClose:price,archiveOnly:false}
  }
  return {...snapshot,asOf:report.latest,stocks:snapshot.stocks.map(update),
    markets:snapshot.markets.map(update),world:snapshot.world.map(update)}
}
