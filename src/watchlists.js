export const listKey="marketverse.watchlists.v2"
const unique=symbols=>[...new Set(symbols.filter(s=>typeof s==="string"&&s.length))]

export function readLists(){
  try{
    const stored=JSON.parse(localStorage.getItem(listKey))
    if(Array.isArray(stored?.lists)&&stored.lists.length&&stored.lists.every(l=>typeof l?.name==="string"&&l.name.trim()&&Array.isArray(l.symbols))){
      return {active:stored.lists[stored.active]&&Number.isInteger(stored.active)?stored.active:0,
        lists:stored.lists.map(l=>({name:l.name,symbols:unique(l.symbols)}))}
    }
  }catch{}
  let symbols=[]
  try{
    const old=JSON.parse(localStorage.getItem("orbit.watchlist.v1"))
    if(Array.isArray(old))symbols=unique(old)
  }catch{}
  return {active:0,lists:[{name:"My watchlist",symbols}]}
}

export function updateLists(state,type,value){
  let {active,lists}=state
  const current=lists[active]
  if(type==="switch")return lists[value]?{active:value,lists}:state
  if(type==="create"||type==="rename"){
    const name=value.trim()
    if(!name||lists.some((l,i)=>(type==="create"||i!==active)&&l.name.toLowerCase()===name.toLowerCase()))return state
    if(type==="create")return {active:lists.length,lists:[...lists,{name,symbols:[]}]}
    return {active,lists:lists.map((l,i)=>i===active?{...l,name}:l)}
  }
  if(type==="remove"){
    if(lists.length===1)return state
    return {active:Math.max(0,active-1),lists:lists.filter((_,i)=>i!==active)}
  }
  if(type==="toggle"){
    const symbols=current.symbols.includes(value)?current.symbols.filter(s=>s!==value):[value,...current.symbols]
    return {active,lists:lists.map((l,i)=>i===active?{...l,symbols}:l)}
  }
  return state
}
