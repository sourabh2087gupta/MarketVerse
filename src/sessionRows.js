// Quote rows are for display only. They never mutate the training or replay bars.
export function sessionRows(bars,quote){
  const last=bars.at(-1)
  const date=quote?.sessionDate
  const saved=bars.slice(-2).reverse()
  if(!last||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<=last[0]||
     !Number.isFinite(quote.price)||quote.price<=0){
    return {rows:saved,kind:"saved"}
  }
  const price=value=>Number.isFinite(value)&&value>0?value:null
  const kind=quote.stale?"stale":quote.sessionOpen?"trading":"provisional"
  return {kind,rows:[[date,price(quote.open),price(quote.high),price(quote.low),quote.price],...saved]}
}
