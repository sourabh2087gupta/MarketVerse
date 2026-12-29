// The static site serves completed sessions even while the live service is asleep.
export const staticSite=globalThis.location?.hostname==="marketverse-daily-2087.onrender.com"
const origin=staticSite?"https://marketverse-phone.onrender.com/":"./"
export const api=path=>origin+"api/"+path
export const dailyFile=name=>/^(index|listings|benchmarks|RELIANCE|(next|radar|tracker)-(india|us))\.json$/.test(name)
export const dataPath=name=>(dailyFile(name)?"./":origin)+"data/"+encodeURIComponent(name)
