import { mkdirSync, copyFileSync } from 'node:fs'
const source = new URL('../../clients/windows/src/renderer/', import.meta.url)
const dest = new URL('../public/hello/bongo-cat/', import.meta.url)
mkdirSync(new URL('sprites/', dest), { recursive:true })
copyFileSync(new URL('branding/app-icon.png',source),new URL('app-icon.png',dest))
for (const name of ['pixel-stage.js','pixel-outfit.js','pixel-cat.css', ...['golden','bobtail','golden-rest','bobtail-rest','scarf'].map(s => 'sprites/'+s+'.png')]) {
  copyFileSync(new URL('bongo-cat/'+name,source), new URL(name,dest))
}
