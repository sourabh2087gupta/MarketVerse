import {observations} from "./priceHistory.js"

const valid=Number.isFinite
const amount=n=>n.toLocaleString("en-IN",{maximumFractionDigits:2})
const percent=n=>Math.abs(n)<.01?"less than 0.01%":amount(Math.abs(n))+"%"
const dateLabel=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})

export function rupees(n){
  if(!valid(n))return "—"
  const value=Math.abs(n)
  const figure=value>=1e7?amount(value/1e7)+" crore":value>=1e5?amount(value/1e5)+" lakh":amount(value)
  return (n<0?"−":"")+"₹"+figure
}

export function yearlyPair(annual){
  // An incomplete balance sheet may arrive before earnings for the same date.
  const current=annual.findLast(r=>valid(r.profit)||valid(r.sales))
  if(!current)return []
  const target=Number(current.date.slice(0,4))-1+current.date.slice(4,7)
  const previous=annual.find(r=>r.date.startsWith(target))
  return previous?[previous,current]:[]
}

export function money(n,currency){
  if(currency!=="USD")return rupees(n)
  if(!valid(n))return "—"
  return (n<0?"−":"")+"US$"+(Math.abs(n)>=1e6?Math.abs(n/1e6).toLocaleString("en-US",{maximumFractionDigits:2})+" million":Math.abs(n).toLocaleString("en-US"))
}

export function companyNotes(annual,financial=false,currency="INR"){
  const format=n=>money(n,currency)
  const [before,after]=yearlyPair(annual)
  if(!before)return null
  const pros=[],cons=[]
  const add=(positive,text)=>(positive?pros:cons).push(text)
  const years=annual.filter(row=>row.date<=after.date).slice(-4)
  const consecutive=years.length>=3&&years.every((r,i)=>!i||r.date.slice(5,7)===years[i-1].date.slice(5,7)&&Number(r.date.slice(0,4))===Number(years[i-1].date.slice(0,4))+1)
  function growth(key,title,lower=false){
    const a=before[key],b=after[key]
    if(!valid(a)||!valid(b)||a<=0||b<0||a===b)return
    const rise=b>a
    const rate=percent((b/a-1)*100)
    const streak=consecutive&&years.every((r,i)=>valid(r[key])&&r[key]>=0&&(!i||(rise?r[key]>years[i-1][key]:r[key]<years[i-1][key])))
    let text=title+(rise?" rose by ":" fell by ")+rate+" to "+format(b)+"."
    if(streak&&key!=="cashFlow"){
      const count=years.length-1
      if(key==="sales"){
        text="Operating revenue "+(rise?"increased":"decreased")+" each year, from "+format(years[0].sales)+" in "+years[0].date.slice(0,4)+" to "+format(b)+" in "+after.date.slice(0,4)+"."
      }else if(key==="debt"){
        text="The company ended the year with "+format(b)+" in debt, its "+(count===3?"third":"second")+" consecutive "+(rise?"increase":"decrease")+"."
      }else{
        text=title+(rise?" grew":" fell")+" for "+count+" years in a row. The latest "+(rise?"increase":"decline")+" was "+rate+"."
      }
    }else if(key==="cashFlow"){
      text="Operations generated "+format(b)+" in cash, "+rate+(rise?" more":" less")+" than a year earlier."
    }else if(key==="debt"){
      text="The company ended the year with "+format(b)+" in debt, "+(rise?"up":"down")+" from "+format(a)+"."
    }
    add(lower?!rise:rise,text)
  }
  const a=before.profit,b=after.profit
  if(valid(a)&&valid(b)){
    if(a<=0&&b>0)add(true,"The company reported a profit of "+format(b)+(a<0?" after a loss of "+format(-a)+" a year earlier.":" after breaking even a year earlier."))
    else if(a>=0&&b<0)add(false,"The company reported a loss of "+format(-b)+(a?" after earning "+format(a)+" a year earlier.":" after breaking even a year earlier."))
    else if(a<0&&b<0&&a!==b)add(b>a,"The net loss "+(b>a?"narrowed":"widened")+" from "+format(-a)+" to "+format(-b)+".")
    else if(a<0&&b===0)add(true,"The company broke even after losing "+format(-a)+" a year earlier.")
    else growth("profit","Net profit")
  }
  growth("sales","Operating revenue")
  if(!financial){
    if(valid(after.cashFlow)&&after.cashFlow<0)add(false,"The business used "+format(-after.cashFlow)+" in cash to run its operations.")
    else if(after.cashFlow>0&&valid(before.cashFlow)&&before.cashFlow<=0)
      add(true,"Operations generated "+format(after.cashFlow)+" in cash after a year without positive operating cash flow.")
    else growth("cashFlow","Cash from operations")
    if(before.debt===0&&after.debt>0)add(false,"The company reported "+format(after.debt)+" in debt after reporting none a year earlier.")
    else if(before.debt>0&&after.debt===0)add(true,"Reported debt fell from "+format(before.debt)+" to zero.")
    else growth("debt","Total debt",true)
  }
  if(before.sales>0&&after.sales>0&&valid(a)&&valid(b)){
    const start=100*a/before.sales,end=100*b/after.sales
    if(Math.abs(end-start)>=.1)add(end>start,"Net profit margin "+(end>start?"improved":"fell")+" from "+amount(start)+"% to "+amount(end)+"%.")
  }
  return pros.length||cons.length?{pros,cons,first:before.date,last:after.date}:null
}

export function priceNotes(bars,currency="INR"){
  const {pros,cons,first,n}=observations(bars)
  const last=bars.at(-1)
  function explain({date,value}){
    const rise=value>0,move=percent(value)
    if(date)return "The share "+(rise?"gained ":"lost ")+move+" on "+dateLabel(date)+(n>1?", its largest "+(rise?"gain":"decline")+" in this period.":".")
    return "The closing price "+(rise?"rose":"fell")+" by "+move+" over the last "+n+" recorded sessions."
  }
  function sentences(rows){
    return rows.map(r=>r.label==="Vs. 50-session average"?
      "The share closed "+percent(r.value)+(r.value>0?" above":" below")+" its 50-session average of "+money(bars.slice(-50).reduce((sum,b)=>sum+b[4],0)/50,currency)+".":explain(r))
  }
  return {pros:sentences(pros),cons:sentences(cons),first,last:last[0]}
}
