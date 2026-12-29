import {useState,useLayoutEffect,useContext,createContext} from "react"
import {Sun,Moon} from "lucide-react"
import {LightTheme} from "./common"
import "./daylight.css"

const Toggle=createContext(null)

export default function Theme({children}){
  const [light,toggle]=useState(()=>{try{return localStorage.getItem("marketverse.theme")==="light"}catch{return false}})
  useLayoutEffect(()=>{
    document.documentElement.classList.toggle("daylight",light)
    try{localStorage.setItem("marketverse.theme",light?"light":"dark")}catch{}
    return ()=>document.documentElement.classList.remove("daylight")
  },[light])
  return <LightTheme.Provider value={light}><Toggle.Provider value={toggle}>{children}</Toggle.Provider></LightTheme.Provider>
}

export function ThemeSwitch(){
  const light=useContext(LightTheme), toggle=useContext(Toggle)
  return <button className="btn theme-switch" aria-label={light?"Switch to dark theme":"Switch to light theme"}
    title={light?"Dark theme":"Light theme"} onClick={()=>toggle(!light)}>{light?<Moon size={17}/>:<Sun size={17}/>}</button>
}
