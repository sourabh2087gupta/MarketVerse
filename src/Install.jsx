import {useEffect,useRef,useState} from "react"
import {createPortal} from "react-dom"
import {Download,X} from "lucide-react"
import "./install.css"

let installEvent
window.addEventListener("beforeinstallprompt",event=>{
  event.preventDefault()
  installEvent=event
})
const installed=()=>navigator.standalone||matchMedia("(display-mode: standalone)").matches

function Instructions(){
  const apple=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)
  if(apple)return <p>In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if available, then tap <b>Add</b>.</p>
  if(/Android/.test(navigator.userAgent))return <p>Open this page in Chrome. Tap the <b>⋮ menu</b>, then <b>Install app</b> or <b>Add to Home screen</b>. Confirm to add MarketVerse.</p>
  return <p>In Chrome or Edge, use the <b>Install</b> icon in the address bar or the browser’s Apps menu. In Safari on Mac, choose <b>File → Add to Dock</b>.</p>
}

export default function Install(){
  const [hidden,hide]=useState(installed)
  const dialog=useRef(null)
  useEffect(()=>{
    const finish=()=>{installEvent=null;hide(true)}
    window.addEventListener("appinstalled",finish)
    return ()=>window.removeEventListener("appinstalled",finish)
  },[])
  async function start(){
    if(installEvent){
      const event=installEvent
      installEvent=null
      try{
        await event.prompt()
        await event.userChoice
        return
      }catch{/* The browser may only allow installation from its menu. */}
    }
    dialog.current.showModal()
  }
  if(hidden)return null
  return <>
    <button type="button" className="install-app" title="Install app" aria-label="Install app" onClick={start}>
      <Download size={17}/><span>Install app</span>
    </button>
    {createPortal(<dialog className="install-help" aria-labelledby="install-title" ref={dialog}
      onPointerMove={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
      <button type="button" aria-label="Close install instructions" onClick={()=>dialog.current.close()}><X size={20}/></button>
      <img src="./app-180.png" width="62" height="62" alt=""/>
      <h2 id="install-title">Install MarketVerse</h2>
      <Instructions/>
      <small>Free to use · Internet connection required</small>
    </dialog>,document.body)}
  </>
}
