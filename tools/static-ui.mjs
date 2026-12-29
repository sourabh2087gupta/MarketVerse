// Run against a checkout of marketverse-daily. Only public web assets go to web/.
import {build} from "vite"
import {copyFile,mkdir} from "node:fs/promises"
import {resolve,join} from "node:path"

if(!process.argv[2])throw Error("Supply a daily branch checkout")
const outDir=resolve(process.argv[2],"web")
await build({build:{outDir,emptyOutDir:false,copyPublicDir:false}})
await mkdir(join(outDir,"media"),{recursive:true})
for(const file of [
  "manifest.webmanifest","sw.js","offline.html","app-180.png","app-192.png","app-512.png","app-maskable.png",
  "marketverse.svg","mv-candles.svg","mv-meridian.svg","mv-prism.svg","land.json",
  "media/orbit-rise.mp4","media/orbit-rise.jpg","media/tidal-flow.mp4","media/tidal-flow.jpg"
])await copyFile(join("public",file),join(outDir,file))
