// Only the app shell and dated snapshots are eligible. Never cache live API responses.
const cacheName="marketverse-offline-v4"
const asset=/^\/assets\/[\w.-]+\.(js|css|woff2)$/
const snapshot=/^\/data\/(index|benchmarks|listings|RELIANCE|(next|radar|tracker)-(india|us))\.json$/
const base=["/","/data/index.json","/data/benchmarks.json","/data/listings.json","/data/RELIANCE.json"]

async function refresh(cache,path){
  const response=await fetch(path,{cache:"no-store"})
  if(!response.ok)return null
  const type=response.headers.get("content-type")||""
  if(path==="/"){
    if(!type.includes("html")||!(await response.clone().text()).includes('id="root"'))return null
  }else if(snapshot.test(path)){
    const data=await response.clone().json()
    if(!data||(path==="/data/index.json"&&!data.stocks?.length))return null
  }else if(type.includes("html"))return null
  await cache.put(path,response.clone()).catch(()=>{})
  return response
}

self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await cache.add(new Request("./offline.html",{cache:"reload"}))
  await self.skipWaiting()
})()))
self.addEventListener("activate",event=>event.waitUntil(Promise.all([
  caches.delete("marketverse-offline-v1"),caches.delete("marketverse-offline-v2"),caches.delete("marketverse-offline-v3"),self.clients.claim()
])))
self.addEventListener("message",event=>{
  if(!Array.isArray(event.data?.assets))return
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName)
    const paths=event.data.assets.map(url=>new URL(url)).filter(url=>url.origin===location.origin&&asset.test(url.pathname))
    await Promise.allSettled([...base,...paths.map(url=>url.pathname)].map(async path=>{
      if(!await cache.match(path))await refresh(cache,path)
    }))
  })())
})
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=="GET"||url.origin!==location.origin)return
  const path=url.pathname==="/index.html"?"/":url.pathname
  if(path!=="/"&&!asset.test(path)&&!snapshot.test(path))return
  const cache=caches.open(cacheName)
  const previous=cache.then(c=>c.match(path))
  const fresh=cache.then(async c=>{
    if(asset.test(path)&&await previous)return null
    return refresh(c,path)
  }).catch(()=>null)
  event.waitUntil(fresh.then(()=>{}))
  event.respondWith((async()=>{
    const saved=await previous
    if(saved&&asset.test(path))return saved
    if(saved&&event.request.cache!=="reload"&&!path.startsWith("/data/tracker-")){
      return await Promise.race([fresh,new Promise(done=>setTimeout(done,280))])||saved
    }
    return await fresh||saved||(path==="/"&&await caches.match("./offline.html"))||Response.error()
  })())
})
