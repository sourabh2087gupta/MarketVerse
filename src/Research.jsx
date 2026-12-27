import {Pin} from "./Watchlist"
import Quote from "./Quote"
import {useState,useEffect,useMemo} from "react"
import {Play,ChevronDown,Plus,X,History,ArrowUpRight,ArrowDownRight,RotateCcw} from "lucide-react"
import {fmt,pct,day,tone,load,useData,ErrorBox,Disclaimer,reduced} from "./common"
import {Chart,Ranges,colors} from "./Charts"

const percent=n=>fmt(n*100,2)+"%"
function Meter({row,report}){
  if(!row)return <section><h3>Estimate unavailable</h3><p>The model needs at least 61 consecutive price sessions with valid volume and market data. A recent listing, gap or extreme price change can interrupt that history.</p></section>
  const [date,p,vol,reasons]=row
  const calibration=report?.models.Logistic.calibration.find(([n])=>Math.floor(n*10)===Math.floor(p*10))
  return <section className="meter">
    <div className="subhead"><h3>Five-day estimate</h3><small>{day(date)}</small></div>
    <div className="dial" style={{"--chance":p*360+"deg"}}><div><strong>{fmt(p*100,1)}%</strong><small>chance up</small></div></div>
    <p>Probability of a higher close in five trading sessions.</p>
    <div className="risk"><span>Daily risk</span><strong>{vol>=2?"High":vol>=1?"Moderate":"Low"} · {fmt(vol)}% volatility</strong></div>
    <h4>Largest model influences</h4>
    {reasons.map(([name,effect])=><div className="reason" key={name}>{name}{effect>=0?<span className="green"><ArrowUpRight size={16}/>Raises</span>:<span className="red"><ArrowDownRight size={16}/>Lowers</span>}</div>)}
    {calibration&&<p className="note">Across the full backtest, {fmt(100*calibration[1],1)}% of {fmt(calibration[2],0)} estimates in the {Math.floor(p*10)*10}–{Math.floor(p*10)*10+10}% band finished higher.</p>}
    <Disclaimer/>
  </section>
}
export function Share({stock:s,choose,status,watch}){
  const heading=<div className="symbol-group"><button onClick={choose} className="symbol">{s.symbol}<ChevronDown size={20}/></button><Pin symbol={s.symbol} watch={watch}/></div>
  const {data,error}=useData(s.file)
  const {data:report}=useData(s.exchange?"exchange-report.json":"report.json")
  const {data:next}=useData("next-india.json")
  const position=next?.rows.findIndex(r=>r[0]===s.symbol)??-1
  const [range,setRange]=useState("6M"), [at,pick]=useState(""),[step,setStep]=useState(0)
  const row=at?data?.forecasts.find(r=>r[0]===at):data?.forecasts.findLast(r=>r[0]===s.date)
  const session=data?.bars.findIndex(r=>r[0]===at)
  const bars=useMemo(()=>at?data.bars.slice(0,session+1+step):data?.bars,[data,at,session,step])
  useEffect(()=>{
    if(!step||step>=5)return
    const timer=setTimeout(()=>setStep(step+1),440)
    return ()=>clearTimeout(timer)
  },[step])
  if(!s.file)return <section>{heading}
    <p>{s.name} · BSE {s.code} · {s.isin}</p>
    {status&&<Quote stock={s}/>}
    <p>No matching trades were found in the saved exchange records. Charts and estimates need valid price history.</p>
  </section>
  if(error)return <ErrorBox/>
  if(!data)return <div className="center">Loading prices…</div>
  const recent=data.forecasts.filter(r=>r[4]!=null&&r[0]>=data.bars[0][0]&&r[0]<s.date)
  const final=bars.at(-1), change=bars.length>1?100*(final[4]/bars.at(-2)[4]-1):0
  const select=d=>{pick(d);setStep(0)}
  return <>
    <div className="share">
      <div className="stack">
        <section>
          <div className="subhead">{heading}<small>{s.cap&&s.cap!==s.sector?s.cap+" · ":""}{s.sector} · {s.exchange||"NSE"} {s.series} {s.code}</small></div>
          <p>{s.name}{s.exchange?" · Unadjusted exchange prices":""}</p>
          {status&&!at&&<Quote stock={s}/>}
          <div className="subhead price"><div>₹{fmt(final[4])} {bars.length>1&&<em className={tone(change)}>{pct(change)}</em>}</div>
            {bars.length>1&&<Ranges range={range} set={setRange}/>}</div>
          <small>Close · {day(final[0])}</small>
          {bars.length===1&&<p>One session available · Open ₹{fmt(final[1])} · High ₹{fmt(final[2])} · Low ₹{fmt(final[3])} · Volume {fmt(final[5],0)}. No previous close available.</p>}
          <Chart bars={bars} range={range}/>
        </section>
        <section className="machine"><div className="subhead"><h3><History size={19}/>Time machine</h3>
          <button disabled={!at} onClick={()=>select("")}><RotateCcw size={14}/>Latest</button></div>
          {recent.length?<><p>Pick a past session. Play reveals the next five closes.</p>
            <div className="controls">
              <input type="date" aria-label="Past session" min={recent[0][0]} max={recent.at(-1)[0]} value={at}
                onChange={e=>{const d=e.target.value;if(d)select(recent.findLast(r=>r[0]<=d)?.[0]||recent[0][0])}}/>
              <button className="primary" disabled={step>0&&step<5} onClick={()=>{
                if(!at)pick(recent.at(-1)[0])
                setStep(reduced()?5:1)
              }}><Play size={15}/>{step===5?"Replay":"Play"}</button>
              {step===5?<strong className={tone(row[4])}>{pct(row[4])} · {((row[1]>=.5)===(row[4]>0))?"Correct direction":"Miss"}</strong>:step>0?<small>Day {step} of 5</small>:null}
            </div><small>Non-trading dates use the previous available session.</small></>:<p>No completed replays yet.</p>}
        </section>
      </div>
      <div className="stack">
        {data.pending?<section>Refreshing exchange estimates…</section>:<Meter row={row} report={report}/>}
        {!at&&position>=0&&next.asOf===s.date&&<section>
          <h3>Next session</h3><p>{percent(next.rows[position][1])} chance of a higher close · Rank {fmt(position+1,0)} of {fmt(next.rows.length,0)} Indian listings</p>
          <a className="link" href="#next">See ranking and historical results →</a>
          <Disclaimer/>
        </section>}
        {report&&!data.pending&&<section><h3>Backtest accuracy</h3><small>{s.exchange?"BSE and NSE SME":"NSE main board"}</small>
          <p>Logistic regression {percent(report.models.Logistic.accuracy)} · Majority {percent(report.models.Majority.accuracy)}</p>
          <a className="link" href={"#record/"+encodeURIComponent(s.symbol)}>View track record →</a></section>}
      </div>
    </div>
  </>
}
export function Compare({group,add,remove}){
  const [range,set]=useState("1Y"),[data,update]=useState(),[error,fail]=useState(false)
  useEffect(()=>{
    let live=true;update(null)
    Promise.all(group.map(async s=>({...await load(s.file),symbol:s.symbol}))).then(d=>{if(live)update(d)},()=>fail(true))
    return ()=>{live=false}
  },[group])
  return <><h1>Compare shares</h1><p>Change in closing prices over the same period. BSE and SME prices are unadjusted.</p>
    <section><div className="subhead"><div className="controls">
      {group.map((s,i)=><button key={s.symbol} style={{color:colors[i]}} className="btn" disabled={group.length===2} onClick={()=>remove(s)}>{s.symbol}{group.length>2&&<X size={14}/>}</button>)}
      {group.length<5&&<button className="btn" onClick={add}><Plus size={15}/>Add share</button>}</div>
      <Ranges range={range} set={set}/></div>
      {error?<ErrorBox/>:data?<Chart comp={data} range={range}/>:<p>Loading…</p>}</section></>
}
export function Report({stock,choose}){
  const {data:r,error}=useData(stock.exchange?"exchange-report.json":"report.json"),{data,error:err}=useData(stock.file)
  const [filter,set]=useState("All"), [count,more]=useState(12)
  if(error||err)return <ErrorBox/>
  if(!r||!data)return <div className="center">Loading results…</div>
  if(data.pending)return <section>Refreshing exchange results…</section>
  const models=r.models,base=Math.max(models.Majority.accuracy,models.Trend.accuracy)
  const correct=row=>(row[1]>=.5)===(row[4]>0)
  const rows=data.forecasts.filter(row=>row[4]!=null&&(filter==="All"||correct(row)===(filter==="Correct"))).reverse()
  return <><h1>Track record</h1>
    <p>{fmt(r.count,0)} completed walk-forward estimates · {day(r.folds[0].first)} to {day(r.folds.at(-1).last)} · {stock.exchange?"BSE and NSE SME · Tested using the NSE main-board model":"NSE main board"}</p>
    <section>
      <h3>{models.Logistic.accuracy>base?"Logistic regression beat the strongest baseline.":"Logistic regression did not beat the strongest baseline."}</h3>
      <div className="scroll"><table><thead><tr>{["Method","Accuracy","Precision","ROC-AUC","Brier score"].map(k=><th key={k}>{k}</th>)}</tr></thead>
        <tbody>{Object.entries(models).map(([name,m])=><tr key={name}><td>{name}</td><td>{percent(m.accuracy)}</td><td>{percent(m.precision)}</td><td>{fmt(m.auc,3)}</td><td>{fmt(m.brier,3)}</td></tr>)}</tbody>
      </table></div>
      <p>Majority uses the most frequent training outcome. Trend repeats the last five-day direction. Logistic regression powers the dashboard. A lower Brier score means less probability error.</p>
      <details><summary>Calibration and testing method</summary>
        {r.stride&&<p>Training uses every {r.stride}th exchange session per share, staggered across companies. Evaluation includes all eligible sessions.</p>}
        <p>Average estimate → actual frequency of higher closes, grouped into ten percentage point bands. Each training window ends six sessions before testing starts. The five intervening sessions are excluded. Models refit every half-year. Overlapping outcomes are correlated.</p>
        {Object.entries(models).map(([name,m])=><div key={name}><h4>{name}</h4>
          {m.calibration.map(([p,a,n])=><p key={p}>{percent(p)} → {percent(a)} ({fmt(n,0)} samples)</p>)}</div>)}
        <p>Risk uses 20-session daily volatility. Low is below 1%, moderate is 1% to under 2%, and high is 2% or more. Influences are the three largest weighted inputs relative to training means. They describe the model and do not establish cause.</p>
        <Disclaimer/>
      </details>
    </section>
    <section><div className="subhead"><button className="symbol" onClick={choose}>{stock.symbol}<ChevronDown/></button>
      <div className="ranges">{["All","Correct","Misses"].map(v=><button className={filter===v?"chosen":""} onClick={()=>{set(v);more(12)}} key={v}>{v}</button>)}</div></div>
      <p>Historical simulations · {fmt(rows.length,0)} results</p><Disclaimer/>
      <div className="scroll"><table><thead><tr>{["As of","Chance up","Fifth session","Actual move","Direction"].map(n=><th key={n}>{n}</th>)}</tr></thead>
        <tbody>{rows.slice(0,count).map(r=><tr key={r[0]}><td>{day(r[0])}</td><td>{percent(r[1])}</td><td>{day(r[5])}</td><td>{pct(r[4])}</td><td className={correct(r)?"green":"red"}>{correct(r)?"Correct":"Miss"}</td></tr>)}</tbody></table></div>
      {count<rows.length&&<button className="link" onClick={()=>more(count+30)}>Show more</button>}
      <details><summary>Saved end-of-day estimates</summary><Disclaimer/>
        {Object.values(data.archive).reverse().map(([d,p])=><p key={d}>{day(d)} · {percent(p)} chance up</p>)}</details>
    </section></>
}
