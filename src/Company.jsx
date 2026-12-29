import {useEffect,useState} from "react"
import {ArrowUpRight,Check,Minus} from "lucide-react"
import {day,reduced} from "./common"
import {companyNotes,priceNotes} from "./analysis"
import "./company.css"
import {api} from "./endpoints"

export function useStatements(symbol,enabled){
  const [saved,set]=useState(null)
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    fetch(api("statements?symbol=")+encodeURIComponent(symbol),{signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(!controller.signal.aborted)set({symbol,data:data?.annual?data:null})})
      .catch(()=>{if(!controller.signal.aborted)set({symbol,data:null})})
    return ()=>controller.abort()
  },[symbol,enabled])
  return !enabled?null:saved?.symbol===symbol?saved.data:undefined
}

function jump(id){
  const el=document.getElementById(id)
  el?.focus({preventScroll:true})
  el?.scrollIntoView({behavior:reduced()?"instant":"smooth",block:"start"})
}

export function JumpLinks(){
  return <div className="company-links">
    <button onClick={()=>jump("analysis")}>Pros &amp; cons</button>
    <button onClick={()=>jump("history")}>Price history</button>
  </div>
}

function Source({data}){
  return <small className="source">
    <a href={"https://finance.yahoo.com/quote/"+encodeURIComponent(data.ticker)+"/financials/"} target="_blank" rel="noreferrer">Yahoo Finance <ArrowUpRight size={13}/></a>
    {data.stale?"Cached on ":"Checked "}{day(data.checked)}
  </small>
}

export function Analysis({stock,bars,data}){
  const [prices,select]=useState(false)
  const company=data&&companyNotes(data.annual,stock.sector==="Financial Services",data.currency)
  const showing=!!company&&!prices
  const notes=showing?company:bars?.length?priceNotes(bars,stock.currency):null
  return <section className="analysis" id="analysis" tabIndex={-1}>
    <div className="subhead">
      <h2>Analysis</h2>
      {company&&bars?.length>0&&<div className="switcher">
        <button aria-pressed={showing} onClick={()=>select(false)}>Company</button>
        <button aria-pressed={!showing} onClick={()=>select(true)}>Price</button>
      </div>}
    </div>
    {showing?<p>Year ended {day(notes.last)} · Compared with {day(notes.first)}</p>:
      <p>{data===undefined?"Checking company reports…":!company?"Comparable annual reports unavailable.":""}
      {notes&&<> Price history · {day(notes.first)} – {day(notes.last)}</>}</p>}
    {notes?<div className="aspects">
      {[[notes.pros,"Pros",Check],[notes.cons,"Cons",Minus]].map(([lines,title,Icon])=>
        <div key={title}>
          <h3><Icon size={18} strokeWidth={2.4}/>{title}</h3>
          {lines.length?<ul>{lines.map(line=><li key={line}>{line.split(/((?:₹|US\$)[\d,]+(?:\.\d+)?(?: crore| lakh| million)?|[−-]?[\d.]+%)/g).map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)}</li>)}</ul>:
            <p>{!showing&&bars.length<2?"A second close is needed.":showing?"No "+(title==="Pros"?"improvements":"declines")+" stood out in the annual figures checked.":"No "+(title==="Pros"?"gains":"declines")+" appeared in the price checks."}</p>}
        </div>)}
    </div>:<p>There isn’t enough history to summarize this listing.</p>}
    {showing?<Source data={data}/>:<small>These observations describe past prices. Trading gaps and corporate actions can affect the changes.</small>}
  </section>
}
