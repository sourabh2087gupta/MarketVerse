const compact = value => value.toUpperCase().replace(/[^A-Z0-9]/g,"")
const aliases = {ETERNAL:"ZOMATO", TMCV:"TATAMOTORS", SBIN:"SBI"}
const lookup=new WeakMap()
function terms(s){
  if(!lookup.has(s))lookup.set(s,[compact(s.ticker||s.symbol),compact(s.name),aliases[s.ticker||s.symbol]||""])
  return lookup.get(s)
}
export function matches(stocks,query,cap="",exclude=[],venue=""){
  const raw=query.trim().toUpperCase()
  const exchange=/^BSE:|\.BO$/.test(raw)?"BSE":/^NSE:|\.NS$/.test(raw)?"NSE":venue
  const exact=raw.replace(/^(NSE|BSE):\s*/,"").replace(/(\-SM)?\.(NS|BO)$/,"")
  const q=compact(exact),found=[],skip=new Set(exclude)
  for(const s of stocks){
    if((exchange&&(s.exchange||"NSE")!==exchange)||(cap&&s.cap!==cap)||skip.has(s.symbol))continue
    const [code,name,alias]=terms(s)
    const rank=!q?0:(s.ticker||s.symbol)===exact||s.code===exact||s.isin===exact?0:code===q||alias===q?1:
      code.startsWith(q)?2:name.startsWith(q)||alias.startsWith(q)?3:
      code.includes(q)?4:name.includes(q)||s.code?.startsWith(q)?5:-1
    if(rank>=0)found.push([rank,s])
  }
  return found.sort((a,b)=>a[0]-b[0]).map(pair=>pair[1])
}
