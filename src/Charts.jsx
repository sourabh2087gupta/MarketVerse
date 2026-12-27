import {createChart,CandlestickSeries,HistogramSeries,LineSeries} from "lightweight-charts"
import {useEffect,useRef,useState} from "react"
import {fmt} from "./common"

export const colors=["#50ecc8","#879fff","#ffab65","#f47cba","#d9ea78"]
const choices={"1M":1,"3M":3,"6M":6,"1Y":12,"3Y":36,"5Y":60}
export function Ranges({range,set}){
  return <div className="ranges">{Object.keys(choices).map(v=><button key={v} className={range===v?"chosen":""} onClick={()=>set(v)}>{v}</button>)}</div>
}
export function Chart({bars,range,comp}){
  const el=useRef(),[label,set]=useState("")
  useEffect(()=>{
    if(!bars?.length&&!comp?.length)return
    const chart=createChart(el.current,{autoSize:true,
      layout:{background:{color:"transparent"},textColor:"#91a6b9",fontSize:11},
      grid:{vertLines:{visible:false},horzLines:{color:"#172733"}},
      timeScale:{borderVisible:false,minBarSpacing:.15,rightOffset:1},
      rightPriceScale:{borderVisible:false},crosshair:{mode:0}})
    const last=(bars||comp[0].bars).at(-1)[0]
    const date=new Date(last+"T00:00:00Z")
    date.setUTCMonth(date.getUTCMonth()-choices[range])
    let start=date.toISOString().slice(0,10)
    if(comp){
      const shared=comp.map(d=>new Set(d.bars.map(r=>r[0])))
      const first=comp[0].bars.find(r=>r[0]>=start&&shared.every(set=>set.has(r[0])))?.[0]
      if(!first){set("No common trading dates");return ()=>chart.remove()}
      const lines=comp.map((d,i)=>{
        const rows=d.bars.filter(r=>r[0]>=first)
        const line=chart.addSeries(LineSeries,{color:colors[i],lineWidth:2,priceLineVisible:false,
          priceFormat:{type:"custom",formatter:n=>fmt(n)+"%"}})
        line.setData(rows.map(row=>({time:row[0],value:100*(row[4]/rows[0][4]-1)})))
        return line
      })
      chart.subscribeCrosshairMove(e=>set(e.time?e.time+"  "+lines.map((l,i)=>comp[i].symbol+" "+(e.seriesData.has(l)?fmt(e.seriesData.get(l).value)+"%":"—")).join("  "):""))
      chart.timeScale().fitContent()
    }else{
      const up="#38dfb5",down="#ff6278"
      const candles=chart.addSeries(CandlestickSeries,{upColor:up,downColor:down,
        wickUpColor:up,wickDownColor:down,borderVisible:false})
      candles.priceScale().applyOptions({scaleMargins:{top:.08,bottom:.24}})
      const volume=chart.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},
        lastValueVisible:false,priceLineVisible:false})
      volume.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}})
      candles.setData(bars.map(([time,open,high,low,close])=>({time,open,high,low,close})))
      volume.setData(bars.map(([time,o,,,c,v])=>({time,value:v,color:(c>=o?up:down)+"66"})))
      chart.subscribeCrosshairMove(e=>{
        const v=e.seriesData.get(candles)
        set(v?`${e.time}   O ${fmt(v.open)}   H ${fmt(v.high)}   L ${fmt(v.low)}   C ${fmt(v.close)}   Vol ${fmt(e.seriesData.get(volume)?.value,0)}`:"")
      })
      if(bars.length===1)chart.timeScale().setVisibleLogicalRange({from:-6,to:6})
      else chart.timeScale().setVisibleRange({from:start,to:last})
    }
    return ()=>chart.remove()
  },[bars,range,comp])
  return <><div className="readout">{label||(comp?"Change from first shared close (%)":"Daily OHLC · Volume · Scroll to zoom, drag to pan")}</div><div className="chart" ref={el}/></>
}
