import {useEffect,useState} from "react"
import {fmt} from "./common"
export default function Quote({stock}){
  const [quote,setQuote]=useState()
  useEffect(()=>{
    let active=true
    async function update(){
      if(document.hidden)return
      try{
        const r=await fetch("./api/quote?symbol="+encodeURIComponent(stock.symbol),{cache:"no-store"})
        if(!r.ok)throw Error()
        const json=await r.json()
        if(active)setQuote(json)
      }catch{if(active)setQuote({unavailable:true})}
    }
    update()
    const timer=setInterval(update,60000)
    document.addEventListener("visibilitychange",update)
    return ()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",update)}
  },[stock.symbol])
  const when=quote?.asOf&&new Date(quote.asOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",day:"numeric",month:"short",year:"numeric"})
  return <div className="latestQuote" aria-live="polite">
    {!quote?"Checking latest quote…":quote.unavailable?"Quote unavailable · Showing saved closes":<>
      <span>Latest quote <strong>₹{fmt(quote.price)}</strong> · {when} IST</span>
      {quote.low!=null&&quote.high!=null&&<span>Day low ₹{fmt(quote.low)} · Day high ₹{fmt(quote.high)}</span>}
      <small>Checks every minute · May be delayed</small>
    </>}
  </div>
}
