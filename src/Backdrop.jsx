import {useEffect,useRef,useState} from "react"
import {reduced} from "./common"

// Keep the same decoder alive when navigating between dashboard sections.
export function Backdrop({dashboard,children}){
  const [paused,setPaused]=useState(reduced)
  const video=useRef()
  const name=dashboard?"tidal-flow":"orbit-rise"
  const file="./media/"+name
  useEffect(()=>{
    const media=matchMedia("(prefers-reduced-motion: reduce)")
    const apply=()=>setPaused(media.matches)
    media.addEventListener("change",apply)
    return ()=>media.removeEventListener("change",apply)
  },[])
  useEffect(()=>{
    const player=video.current
    function sync(){
      if(document.hidden||paused){player.pause();return}
      player.muted=true
      if(player.paused)player.play().catch(()=>{}) // Retry on user interaction if autoplay was blocked.
    }
    sync()
    const events=["visibilitychange","pointerup","keydown"]
    events.forEach(event=>document.addEventListener(event,sync))
    return ()=>events.forEach(event=>document.removeEventListener(event,sync))
  },[name,paused])
  return <>
    <div aria-hidden="true" className={"ambient "+(dashboard?"ocean":"horizon")}>
      <video ref={video} key={name} src={file+".mp4?v=2"} poster={file+".jpg?v=2"} loop muted playsInline
        autoPlay={!paused} preload={paused?"none":"auto"} disablePictureInPicture tabIndex={-1}/>
    </div>
    {children}
  </>
}
