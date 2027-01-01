import {useEffect,useState} from "react"
import {day} from "./common"
import {api} from "./endpoints"

// Bound background traffic so the selected share and its candles can load first.
const pending=new Map(), cache=new Map(), queue=[]
let active=0
function drain(){
  while(active<2&&queue.length){
    active++
    const {symbol,priority,resolve,reject}=queue.shift()
    const ctrl=new AbortController()
    const timeout=setTimeout(()=>ctrl.abort(),12000)
    fetch(api("quote?symbol=")+encodeURIComponent(symbol)+(priority?"&session=1":""),{signal:ctrl.signal,cache:"no-store"})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(q=>{
        if(!(q.price>0)||!Number.isFinite(Date.parse(q.asOf)))throw Error()
        const old=cache.get(symbol)
        if(old&&Date.parse(old.quote.asOf)>Date.parse(q.asOf))throw Error()
        if(!q.open&&old?.quote.sessionDate===q.sessionDate)q.open=old?.quote.open
        cache.set(symbol,{quote:q,time:Date.now()})
        resolve(q)
      }).catch(reject).finally(()=>{
        clearTimeout(timeout)
        pending.delete(symbol)
        active--
        drain()
      })
  }
}
export function requestQuote(symbol,priority=false){
  const recent=cache.get(symbol)
  if(recent&&Date.now()-recent.time<13500&&(!priority||recent.quote.open))return Promise.resolve(recent.quote)
  if(!pending.has(symbol)){
    pending.set(symbol,new Promise((resolve,reject)=>{
      queue[priority?"unshift":"push"]({symbol,priority,resolve,reject})
      drain()
    }))
  }
  return pending.get(symbol)
}

export function useQuotes(symbols,enabled,interval=30000,priority=false){
  const [quotes,save]=useState({})
  const keys=JSON.stringify(symbols)
  useEffect(()=>{
    if(!enabled)return
    let disposed=false,busy=false
    async function update(){
      if(document.hidden||disposed||busy)return
      busy=true
      const remaining=JSON.parse(keys)
      let batch={},last=0
      function flush(){
        if(disposed||!Object.keys(batch).length)return
        const changes=batch
        batch={}
        last=Date.now()
        save(old=>({...old,...changes}))
      }
      async function worker(){
        while(!disposed&&!document.hidden&&remaining.length){
          const symbol=remaining.shift()
          let quote
          try{quote=await requestQuote(symbol,priority)}
          catch{quote={...cache.get(symbol)?.quote,stale:true,unavailable:true}}
          batch[symbol]=quote
          if(Date.now()-last>400)flush()
        }
      }
      await Promise.all([worker(),worker()])
      flush()
      busy=false
    }
    const kickoff=setTimeout(update,priority?0:180)
    const timer=setInterval(update,interval)
    document.addEventListener("visibilitychange",update)
    window.addEventListener("online",update)
    return ()=>{disposed=true;clearTimeout(kickoff);clearInterval(timer);document.removeEventListener("visibilitychange",update);window.removeEventListener("online",update)}
  },[keys,enabled,interval,priority])
  return enabled?quotes:{}
}

export function marketState(q){
  if(!q||q.stale||q.sessionOpen==null)return "Status unavailable"
  return q.sessionOpen?"Market open":"Market closed"
}
export function clockTime(q){
  return new Date(q.asOf).toLocaleTimeString("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"})+" IST"
}
export function marked(s,q){
  if(s.date&&q?.sessionOpen===false&&q.sessionDate===s.date&&s.price>0)
    return {...s,stamp:"Closed · "+day(s.date)}
  const previous=q?.previousClose||(q?.sessionDate>s.date?s.price:null)
  if(!q?.price||!previous||!q.sessionDate||q.sessionDate<s.date)return {...s,stamp:"Saved · "+day(s.date)}
  const spark=q.spark?.length>1?q.spark:s.spark
  return {...s,quote:q,price:q.price,move:100*(q.price/previous-1),spark,
    stamp:q.stale?"Last received · "+clockTime(q):q.sessionOpen?clockTime(q):day(q.sessionDate)}
}
