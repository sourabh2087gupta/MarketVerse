import {build} from "vite"
import {copyFile,mkdir} from "node:fs/promises"
import {resolve,join} from "node:path"

if(!process.argv[2])throw Error("Supply a bundle directory")
const bundle=resolve(process.argv[2])
const outDir=join(bundle,"dist")
await mkdir(outDir,{recursive:true})
await build({build:{outDir,emptyOutDir:false,copyPublicDir:false}})
await mkdir(join(bundle,"pipeline"),{recursive:true})
for(const file of ["hosted.py","daily_feed.py","close_check.py","pipeline/averages.py","pipeline/cloud_tracker.py","pipeline/cloud_seed.py","serve.py","pipeline/benchmarks.py","pipeline/exchange.py"]){
  await copyFile(file,join(bundle,file))
}
for(const file of ["marketverse.svg","mv-candles.svg","mv-meridian.svg","mv-prism.svg","manifest.webmanifest","sw.js","offline.html","app-180.png","app-192.png","app-512.png","app-maskable.png"]){
  await copyFile(join("public",file),join(outDir,file))
}
