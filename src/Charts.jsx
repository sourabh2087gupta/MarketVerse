import {createChart,CandlestickSeries,HistogramSeries,LineSeries} from "lightweight-charts"
import {useContext,useEffect,useMemo,useRef,useState} from "react"
import {api} from "./endpoints"
import {fmt,pct,day,LightTheme} from "./common"
import {periods,comparison,startOfRange,movingAverage,averages} from "./priceHistory"

export const colors=["#50ecc8","#879fff","#ffab65","#f47cba","#d9ea78"]
export function Ranges({range,set}){
  return <div className="ranges" aria-label="Chart period">{periods.map(v=>
    <button key={v} aria-pressed={range===v} className={range===v?"chosen":""} onClick={()=>set(v)}>{v}</button>)}</div>
}

export function Chart(props){
  if(props.range!=="1D")return <Plot {...props}/>
  const symbols=props.comp?.map(s=>s.symbol)||[props.symbol]
  return <DayChart key={JSON.stringify(symbols)} {...props} symbols={symbols}/>
}

function DayChart({bars,comp,line,symbols,intraday}){
  const [records,save]=useState(null)
  const keys=JSON.stringify(symbols)
  useEffect(()=>{
    if(!intraday)return
    const controller=new AbortController()
    let busy=false
    async function refresh(){
      if(document.hidden||busy)return
      busy=true
      const attempt=new AbortController()
      const cancel=()=>attempt.abort()
      controller.signal.addEventListener("abort",cancel)
      const timer=setTimeout(cancel,14000)
      try{
        const items=await Promise.all(JSON.parse(keys).map(async symbol=>{
          const r=await fetch(api("intraday?symbol=")+encodeURIComponent(symbol),{signal:attempt.signal,cache:"no-store"})
          if(!r.ok)throw Error()
          return {...await r.json(),symbol}
        }))
        if(!controller.signal.aborted)save(items)
      }catch{if(!controller.signal.aborted)save([])}
      finally{busy=false;clearTimeout(timer);controller.signal.removeEventListener("abort",cancel)}
    }
    refresh()
    const timer=setInterval(refresh,30000)
    document.addEventListener("visibilitychange",refresh)
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh)}
  },[intraday,keys])
  const daily=comp||[{bars,symbol:symbols[0]}]
  const session=records?.[0]
  const ready=intraday&&session?.zone&&records.every((r,i)=>r.date===session.date&&r.zone===session.zone&&
    r.bars?.length>=2&&r.date>=daily[i].bars.at(-1)[0])
  if(ready)return <>
    <div className="session-label">{day(session.date)} · 5-minute prices · {session.zone} · May be delayed</div>
    <Plot range="1D" zone={session.zone} comp={comp?records:null} bars={comp?null:session.bars} line={line}/>
  </>
  const date=daily[0].bars.at(-1)[0]
  if(comp&&intraday&&records?.some(s=>s.zone&&session?.zone&&s.zone!==session.zone))
    return <p role="status">These markets have different trading hours. Choose 1W or longer to compare their daily closes.</p>
  if(!daily.every(s=>s.bars.at(-1)[0]===date))return <p role="status">These listings have no shared latest session. Choose a longer period.</p>
  const endpoints=daily.map(s=>{
    const [,o,h,l,c,v]=s.bars.at(-1)
    return {symbol:s.symbol,bars:!comp&&!line?[[1,o,h,l,c,v]]:[[1,o,o,o,o,null],[2,c,c,c,c,null]]}
  })
  return <>
    <div className="session-label">{day(date)} · {intraday&&!records?"Fetching intraday prices":"Intraday prices unavailable"} · {comp||line?"Recorded open and close only":"Daily candle"}</div>
    <Plot range="1D" endpoints comp={comp?endpoints:null} bars={comp?null:endpoints[0].bars} line={line}/>
  </>
}

function Plot({bars,range,comp,line=true,average,zone,endpoints=false}){
  const light=useContext(LightTheme)
  const palette=light?["#007c68","#4d59bf","#a34d00","#ac3079","#786100"]:colors
  const intraday=range==="1D"
  const stamp=useMemo(()=>{
    if(endpoints)return t=>t===1?(comp||line?"Open":"Session"):"Close"
    if(!zone)return day
    const clock=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
    return t=>clock.format(new Date(t*1000))
  },[zone,endpoints,line,comp])
  const el=useRef(),view=useRef(),[label,set]=useState("")
  const shared=useMemo(()=>comp&&comparison(comp,range),[comp,range])
  useEffect(()=>{
    set("")
    if(!bars?.length&&!shared)return
    const chart=createChart(el.current,{autoSize:true,
      layout:{background:{color:"transparent"},textColor:light?"#3e586d":"#a9bbca",fontSize:11},
      grid:{vertLines:{visible:false},horzLines:{color:light?"#dce7ec":"#172733"}},
      timeScale:{borderVisible:false,minBarSpacing:.025,rightOffset:1,
        ...(intraday?{timeVisible:true,secondsVisible:false,tickMarkFormatter:stamp}:{})},
      localization:intraday?{timeFormatter:stamp}:{},
      rightPriceScale:{borderVisible:false},crosshair:{mode:0}})
    if(shared){
      const lines=shared.series.map(({points},i)=>{
        const series=chart.addSeries(LineSeries,{color:palette[i],lineWidth:2,priceLineVisible:false,
          pointMarkersVisible:endpoints||range==="1W",pointMarkersRadius:3,
          priceFormat:{type:"custom",formatter:n=>fmt(n)+"%"}})
        series.setData(points)
        return series
      })
      chart.subscribeCrosshairMove(e=>set(e.time?stamp(e.time)+"  "+lines.map((l,i)=>shared.series[i].symbol+" "+(e.seriesData.has(l)?pct(e.seriesData.get(l).value):"—")).join("  "):""))
      chart.timeScale().fitContent()
    }else{
      const up=light?"#008063":"#38dfb5",down=light?"#ca2b4a":"#ff6278"
      const last=bars.at(-1)[0],start=intraday?bars[0][0]:startOfRange(last,range)
      const hasVolume=bars.some(r=>r[5]>0)
      const price=line?chart.addSeries(LineSeries,{color:palette[0],lineWidth:2,
        pointMarkersVisible:endpoints||range==="1W"||bars.length===1,pointMarkersRadius:3}):
        chart.addSeries(CandlestickSeries,{upColor:up,downColor:down,
          wickUpColor:up,wickDownColor:down,borderVisible:false})
      price.priceScale().applyOptions({scaleMargins:{top:.08,bottom:hasVolume?.24:.08}})
      const volume=chart.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},
        lastValueVisible:false,priceLineVisible:false})
      volume.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}})
      price.setData(bars.map(([time,open,high,low,close])=>line?{time,value:close}:{time,open,high,low,close}))
      volume.setData(bars.filter(r=>r[5]!=null).map(([time,o,,,c,v])=>({time,value:v,color:(c>=o?up:down)+"66"})))
      const overlays=averages.filter(a=>average?.includes(a.days)&&bars.length>=a.days).map(({days,color})=>{
        const series=chart.addSeries(LineSeries,{color:light?({10:"#973ecb",20:"#b37c00",50:"#21862e",200:"#e22043"})[days]:color,lineWidth:days===200?3:2,priceLineVisible:false,
          pointMarkersVisible:bars.length===days,crosshairMarkerRadius:3})
        series.setData(movingAverage(bars,days))
        return {series,days}
      })
      const byTime=new Map(bars.map(row=>[row[0],row]))
      chart.subscribeCrosshairMove(e=>{
        const row=byTime.get(e.time)
        if(!row){set("");return}
        const [date,o,h,l,c,v]=row
        const ma=overlays.map(({series,days})=>{
          const point=e.seriesData.get(series)
          return point?"   "+days+" SMA "+fmt(point.value):""
        }).join("")
        set(stamp(date)+(endpoints&&line?" "+fmt(c):"   O "+fmt(o)+"   H "+fmt(h)+"   L "+fmt(l)+"   C "+fmt(c))+(hasVolume&&v!=null?"   Vol "+fmt(v,0):"")+ma)
      })
      const first=bars.findIndex(row=>row[0]>=start)
      const previous=view.current
      if(previous?.bars===bars&&previous.range===range&&previous.window)chart.timeScale().setVisibleLogicalRange(previous.window)
      else if(bars.length===1)chart.timeScale().setVisibleLogicalRange({from:-5,to:5})
      else if(first===bars.length-1)chart.timeScale().setVisibleLogicalRange({from:first-.5,to:first+.5})
      else chart.timeScale().setVisibleRange({from:bars[first][0],to:last})
    }
    return ()=>{
      if(bars)view.current={bars,range,window:chart.timeScale().getVisibleLogicalRange()}
      chart.remove()
    }
  },[bars,range,shared,line,average,stamp,endpoints,intraday,light])
  if(comp&&!shared)return <p role="status">Fewer than two shared price points in this period. Try a longer range or a different listing.</p>
  return <>
    {shared&&<div className="compare-summary">
      <small>{stamp(shared.first)} – {stamp(shared.last)} · {intraday?"Change from first shared open":"Change between shared closes"}</small>
      <div>{shared.series.map(({symbol,points},i)=><span key={symbol} style={{color:palette[i]}}>{symbol} <b>{pct(points.at(-1).value)}</b></span>)}</div>
    </div>}
    <div className="readout">{label||(comp?"Hover for each listing’s change":(line?"Closing price":intraday?"OHLC":"Daily OHLC")+(bars?.some(r=>r[5]>0)?" · Volume":"")+" · Scroll to zoom, drag to pan")}</div>
    <div className="chart" ref={el} role="img" aria-label={comp?"Closing price comparison":line?"Closing price line chart":"Candlestick chart"}/>
  </>
}
