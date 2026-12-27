import {strict as assert} from "node:assert"
import {readFileSync} from "node:fs"
import {matches} from "../src/search.js"

const {stocks,requested}=JSON.parse(readFileSync("public/data/index.json","utf8"))
assert.equal(matches(stocks,"").length,requested)
assert.equal(matches(stocks,"m&m")[0].symbol,"M&M")
assert.equal(matches(stocks,"NSE:RELIANCE")[0].symbol,"RELIANCE")
assert.equal(matches(stocks,"TCS.NS")[0].symbol,"TCS")
assert(!matches(stocks,"","",["TCS"]).some(s=>s.symbol==="TCS"))
if(requested>50){
  assert.equal(matches(stocks,"Suzlon Energy")[0].symbol,"SUZLON")
  assert.equal(matches(stocks,"yes bank")[0].symbol,"YESBANK")
  for(const cap of ["Large cap","Mid cap","Small cap","Micro cap","Other NSE"]){
    const filtered=matches(stocks,"",cap)
    assert(filtered.length>0&&filtered.every(s=>s.cap===cap))
  }
  for(const s of stocks){
    assert.equal(matches(stocks,s.symbol)[0].symbol,s.symbol)
    assert(matches(stocks,s.name).includes(s))
  }
}
console.log("Search verified for",stocks.length,"NSE listings.")
const extra=JSON.parse(readFileSync("public/data/listings.json","utf8")).stocks
const listings=[...stocks,...extra]
assert.equal(new Set(listings.map(s=>s.symbol)).size,listings.length)
assert.equal(matches(listings,"BSE:RELIANCE")[0].code,"500325")
assert.equal(matches(listings,"500325")[0].symbol,"BSE:RELIANCE")
assert.equal(matches(listings,"RELIANCE.BO")[0].code,"500325")
assert.equal(matches(listings,"RELIANCE.NS")[0].symbol,"RELIANCE")
for(const exchange of ["BSE","NSE"]){
  const sme=matches(listings,"","SME",[],exchange)
  assert(sme.length>100 && sme.every(s=>s.sme&&s.exchange===exchange))
  assert.equal(matches(listings,sme[0].ticker+(exchange==="NSE"?"-SM.NS":".BO"))[0].symbol,sme[0].symbol)
}
console.log("Exchange filters and SME search verified for",listings.length,"listings.")
