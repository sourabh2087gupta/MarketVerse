// Keep market requests online so a saved response is never presented as a fresh quote.
const cacheName="marketverse-offline-v2"
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.add(new Request("./offline.html",{cache:"reload"}))).then(()=>self.skipWaiting()))
})
self.addEventListener("activate",event=>event.waitUntil(Promise.all([
  caches.delete("marketverse-offline-v1"),self.clients.claim()
])))

async function navigate(request){
  const ctrl=new AbortController()
  const timer=setTimeout(()=>ctrl.abort(),8000)
  try{
    const response=await fetch(request,{signal:ctrl.signal,cache:"no-store"})
    if(response.ok&&response.headers.get("content-type")?.includes("text/html")){
      const html=await response.clone().text()
      if(html.includes('id="root"'))return response
    }else if(response.status<500&&response.status!==429)return response
    return await caches.match("./offline.html")||response
  }catch{
    return await caches.match("./offline.html")||Response.error()
  }finally{clearTimeout(timer)}
}
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url)
  if(event.request.mode==="navigate" && event.request.method==="GET" &&
     url.origin===self.location.origin && ["/","/index.html"].includes(url.pathname)){
    event.respondWith(navigate(event.request))
  }
})
