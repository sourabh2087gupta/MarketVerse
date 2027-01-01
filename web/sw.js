// Only the app shell and dated snapshots are eligible. Never cache live API responses.
const cacheName="marketverse-offline-v5"
const asset=/^\/assets\/[\w.-]+\.(js|css|woff2)$/
const snapshot=/^\/data\/(index|benchmarks|listings|RELIANCE|(next|radar|tracker)-(india|us))\.json$/
const branding=["/marketverse.svg","/mv-candles.svg","/mv-meridian.svg","/mv-prism.svg","/manifest.webmanifest","/app-180.png","/app-192.png","/app-512.png","/app-maskable.png"]
const base=[...branding,"/","/data/index.json","/data/benchmarks.json","/data/listings.json","/data/RELIANCE.json"]

async function refresh(cache,path){
  const response=await fetch(path,{cache:"no-store",signal:AbortSignal.timeout?.(14000)})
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
  if(path!=="/"&&!asset.test(path)&&!snapshot.test(path)&&!branding.includes(path))return
  const cache=caches.open(cacheName)
  const previous=cache.then(async c=>await c.match(path)||await caches.match(path,{cacheName:"marketverse-offline-v4"}))
  const fresh=cache.then(async c=>{
    if(asset.test(path)&&await previous)return null
    return refresh(c,path)
  }).catch(()=>null)
  event.waitUntil(fresh.then(()=>{}))
  event.respondWith((async()=>{
    const saved=await previous
    if(saved&&(asset.test(path)||branding.includes(path)))return saved
    if(saved&&snapshot.test(path)&&event.request.cache!=="reload"){
      // The client revalidates the response when a slow server reconnects.
      const result=await Promise.race([fresh,new Promise(done=>setTimeout(done,1200))])
      if(result)return result
      const headers=new Headers(saved.headers)
      headers.set("X-MarketVerse-Saved","1")
      return new Response(saved.body,{headers})
    }
    if(saved&&path==="/"&&event.request.cache!=="reload"){
      return await Promise.race([fresh,new Promise(done=>setTimeout(done,280))])||saved
    }
    const response=await fresh
    if(response)return response
    if(saved&&snapshot.test(path)){
      const headers=new Headers(saved.headers)
      headers.set("X-MarketVerse-Saved","1")
      return new Response(saved.body,{headers})
    }
    return saved||(path==="/"&&await caches.match("./offline.html"))||Response.error()
  })())
})
