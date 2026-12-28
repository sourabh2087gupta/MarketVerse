import {signal,strongThreshold} from "./forecast.js"

export function evaluate([prior,latest,scores],all=false){
  const up=scores?.[0],down=scores?.[1]
  const legacy=Number.isFinite(up)&&down==null
  const flat=legacy?0:Math.max(0,1-up-down)
  const best=legacy?(up>=.5?"Up":"Flat or lower"):down>=Math.max(flat,up)?"Down":flat>=up?"Flat":"Up"
  const label=legacy?(up>=strongThreshold?"Up":"Below 55%"):signal(up,down)
  const prediction=!Number.isFinite(up)?"No forecast":all&&(legacy||best==="Flat")?best:label
  const move=prior?.[1]>0&&latest?.[1]>0?(latest[1]/prior[1]-1)*100:null
  const actual=move===null?"Missing close":move===0?"Flat":move>0?"Up":"Down"
  const called=Number.isFinite(up)&&prediction!=="Balanced"&&(all||prediction==="Up"||prediction==="Down")
  const hit=best==="Flat or lower"?move<=0:best===actual
  const result=move===null?"Missing close":!called?(Number.isFinite(up)?"Below 55%":prediction):hit?"Correct":"Incorrect"
  const probability=prediction==="Flat"?flat:prediction==="Flat or lower"?1-up:legacy?up:Math.max(up,down)
  return {prior,latest,move,actual,prediction,result,up,down,called,probability}
}

export function summarize(rows){
  const graded=rows.filter(r=>r.result==="Correct"||r.result==="Incorrect")
  const correct=graded.filter(r=>r.result==="Correct").length
  const quoted=rows.filter(r=>r.move!==null&&Number.isFinite(r.up))
  const higher=quoted.filter(r=>r.move>0).length
  const binary=quoted.filter(r=>(r.up>=.5)===(r.move>0)).length
  return {correct,total:graded.length,coverage:quoted.length,higher,binary}
}
