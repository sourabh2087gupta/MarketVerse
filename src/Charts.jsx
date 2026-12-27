import {createChart,CandlestickSeries,HistogramSeries,LineSeries} from "lightweight-charts"
import {useEffect,useMemo,useRef,useState} from "react"
import {fmt,pct,day} from "./common"
import {periods,comparison,startOfRange,movingAverage} from "./priceHistory"

export const colors=["#50ecc8","#879fff","#ffab65","#f47cba","#d9ea78"]
export function Ranges({range,set}){
  return <div className="ranges" aria-label="Chart period">{periods.map(v=>
    <button key={v} aria-pressed={range===v} className={range===v?"chosen":""} onClick={()=>set(v)}>{v}</button>)}</div>
}

export function Chart({bars,range,comp,line=false,average=false}){
  const el=useRef(),view=useRef(),[label,set]=useState("")
  const shared=useMemo(()=>comp&&comparison(comp,range),[comp,range])
  useEffect(()=>{
    set("")
    if(!bars?.length&&!shared)return
    const chart=createChart(el.current,{autoSize:true,
      layout:{background:{color:"transparent"},textColor:"#a9bbca",fontSize:11},
      grid:{vertLines:{visible:false},horzLines:{color:"#172733"}},
      timeScale:{borderVisible:false,minBarSpacing:.15,rightOffset:1},
      rightPriceScale:{borderVisible:false},crosshair:{mode:0}})
    if(shared){
      const lines=shared.series.map(({points},i)=>{
        const series=chart.addSeries(LineSeries,{color:colors[i],lineWidth:2,priceLineVisible:false,
          pointMarkersVisible:range==="1W",pointMarkersRadius:3,
          priceFormat:{type:"custom",formatter:n=>fmt(n)+"%"}})
        series.setData(points)
        return series
      })
      chart.subscribeCrosshairMove(e=>set(e.time?day(e.time)+"  "+lines.map((l,i)=>shared.series[i].symbol+" "+(e.seriesData.has(l)?pct(e.seriesData.get(l).value):"—")).join("  "):""))
      chart.timeScale().fitContent()
    }else{
      const up="#38dfb5",down="#ff6278"
      const last=bars.at(-1)[0],start=startOfRange(last,range)
      const price=line?chart.addSeries(LineSeries,{color:colors[0],lineWidth:2,
        pointMarkersVisible:range==="1W"||bars.length===1,pointMarkersRadius:3}):
        chart.addSeries(CandlestickSeries,{upColor:up,downColor:down,
          wickUpColor:up,wickDownColor:down,borderVisible:false})
      price.priceScale().applyOptions({scaleMargins:{top:.08,bottom:.24}})
      const volume=chart.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},
        lastValueVisible:false,priceLineVisible:false})
      volume.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}})
      price.setData(bars.map(([time,open,high,low,close])=>line?{time,value:close}:{time,open,high,low,close}))
      volume.setData(bars.map(([time,o,,,c,v])=>({time,value:v,color:(c>=o?up:down)+"66"})))
      let avg
      if(average&&bars.length>=50){
        avg=chart.addSeries(LineSeries,{color:"#ffc376",lineWidth:2,priceLineVisible:false,lastValueVisible:false})
        avg.setData(movingAverage(bars,50))
      }
      const byTime=new Map(bars.map(row=>[row[0],row]))
      chart.subscribeCrosshairMove(e=>{
        const row=byTime.get(e.time)
        if(!row){set("");return}
        const [date,o,h,l,c,v]=row
        const ma=avg&&e.seriesData.get(avg)
        set(day(date)+"   O "+fmt(o)+"   H "+fmt(h)+"   L "+fmt(l)+"   C "+fmt(c)+"   Vol "+fmt(v,0)+(ma?"   SMA "+fmt(ma.value):""))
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
  },[bars,range,shared,line,average])
  if(comp&&!shared)return <p role="status">Fewer than two shared trading dates in this period. Try a longer range or a different listing.</p>
  return <>
    {shared&&<div className="compare-summary">
      <small>{day(shared.first)} – {day(shared.last)} · Change between shared closes</small>
      <div>{shared.series.map(({symbol,points},i)=><span key={symbol} style={{color:colors[i]}}>{symbol} <b>{pct(points.at(-1).value)}</b></span>)}</div>
    </div>}
    <div className="readout">{label||(comp?"Hover for each listing’s change":(line?"Closing price":"Daily OHLC")+" · Volume · Scroll to zoom, drag to pan")}</div>
    <div className="chart" ref={el} role="img" aria-label={comp?"Closing price comparison":line?"Closing price line chart":"Candlestick chart"}/>
  </>
}
