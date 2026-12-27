import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

const read = name=>JSON.parse(readFileSync("dist/data/"+name,"utf8"))
const index=read("listings.json"), report=read("exchange-report.json")
let observations=0,hits=0,current=0,files=0
for(const s of index.stocks){
  if(!s.file) continue
  const data=read(s.file)
  files++
  assert.equal(data.featureVersion,2)
  assert.equal(data.bars.at(-1)[0],s.date)
  const closes=new Map(data.bars.map(b=>[b[0],b[4]]))
  assert.equal(closes.size,data.bars.length)
  for(const [date,p,vol,drivers,move,end] of data.forecasts){
    assert(p>=0&&p<=1&&vol>=0&&drivers.length===3)
    if(move!==null){
      assert(date<end)
      assert(Math.abs(move-100*(closes.get(end)/closes.get(date)-1))<.001)
      observations++
      hits+=(p>=.5)===(move>0)
    }
    if(date===index.asOf)current++
  }
}
assert.equal(files,index.available)
assert.equal(observations,report.count)
assert.equal(hits/observations,report.models.Logistic.accuracy)
console.log({files,observations,current,accuracy:hits/observations})
