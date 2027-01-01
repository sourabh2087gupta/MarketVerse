import {defineConfig} from "vite"
import {readFileSync} from "node:fs"
// Keep the picker, tab icon and header independent of a sleeping host.
const logos=Object.fromEntries(["marketverse","mv-candles","mv-meridian","mv-prism"].map(name=>[
  name,"data:image/svg+xml;base64,"+readFileSync(new URL("./public/"+name+".svg",import.meta.url)).toString("base64")
]))
export default defineConfig({define:{__MV_LOGOS__:JSON.stringify(logos)},base:"./",esbuild:{jsx:"automatic"}})
