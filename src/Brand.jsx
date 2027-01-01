import {useState,useEffect,useRef} from "react"
import {createPortal} from "react-dom"
import {ChevronDown,Check,X} from "lucide-react"
import "./brand.css"

const choices=[
  ["Classic","marketverse"],
  ["Candles","mv-candles"],
  ["Meridian","mv-meridian"],
  ["Prism","mv-prism"]
]
const storageKey="marketverse.logo"
const icon=key=>__MV_LOGOS__[key]||__MV_LOGOS__.marketverse
let sessionLogo
function savedLogo(){
  if(sessionLogo)return sessionLogo
  try{
    const saved=localStorage.getItem(storageKey)
    if(choices.some(([,key])=>key===saved))return saved
  }catch{/* Storage may be disabled. */}
  return choices[0][1]
}

function Picker({current,close,save}){
  const dialog=useRef(null)
  const [selected,choose]=useState(current)
  useEffect(()=>{dialog.current.showModal()},[])
  return createPortal(<dialog ref={dialog} className="logo-picker" aria-labelledby="logo-title" onClose={close}>
    <form method="dialog" onSubmit={()=>save(selected)}>
      <div className="logo-title">
        <h2 id="logo-title">Choose your logo</h2>
        <button type="button" aria-label="Close logo options" onClick={()=>dialog.current.close()}><X size={20}/></button>
      </div>
      <p>Preview the logo on the MarketVerse header and browser tab.</p>
      <div className="logo-preview" aria-hidden="true">
        <img src={icon(selected)} alt="" width="48" height="48"/>MarketVerse
        <div><img src={icon(selected)} alt="" width="17" height="17"/>MarketVerse</div>
      </div>
      <div className="logo-options" role="radiogroup" aria-label="Logo design">
        {choices.map(([label,key])=><label key={key}>
          <input type="radio" name="logo" value={key} checked={selected===key} onChange={()=>choose(key)}/>
          <img alt="" width="45" height="45" src={icon(key)}/>
          {label}
          {selected===key&&<Check size={16} aria-hidden="true"/>}
        </label>)}
      </div>
      <div className="logo-actions">
        <small>Saved in this browser</small>
        <button type="button" onClick={()=>dialog.current.close()}>Cancel</button>
        <button type="submit">Save logo</button>
      </div>
    </form>
  </dialog>,document.body)
}

export default function Logo({onClick,selectable=false}){
  const [logo,setLogo]=useState(savedLogo),[open,show]=useState(false)
  useEffect(()=>{
    const link=document.querySelector('link[rel="icon"]')
    if(link)link.href=icon(logo)
  },[logo])
  function save(key){
    sessionLogo=key
    try{localStorage.setItem(storageKey,key)}catch{/* Keep the selection until reload. */}
    setLogo(key)
  }
  const home=<button className="brand" onClick={onClick} aria-label="MarketVerse home">
    <img width="38" height="38" src={icon(logo)} alt=""/>MarketVerse
  </button>
  if(!selectable)return home
  return <div className="brand-menu">
    {home}
    <button className="logo-trigger" aria-label="Choose logo" aria-haspopup="dialog" title="Choose logo" onClick={()=>show(true)}><ChevronDown size={16}/></button>
    {open&&<Picker current={logo} close={()=>show(false)} save={save}/>}
  </div>
}
