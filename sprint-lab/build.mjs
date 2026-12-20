import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const read=f=>readFileSync(f,'utf8')
const file=f=>readFileSync('assets/'+f).toString('base64')
// The module files use export and import. The single page has no module loader, so those keywords are removed here.
const unmodule=s=>s.replace(/^import .*$/gm,'').replace(/^export (?=(?:const|let|function|async function|class)\b)/gm,'')
// The page uses the public URL and publishable key of the project it is built for. A secret or service key must never reach the browser.
// Without --config the settings come from app/index.html (the live project). --config <file.json> names a staging settings file instead.
const LIVE_REF='sxriqdjqlukvcvhkekzh'
// A fingerprint (SHA-256) of the one other project this build must refuse. Its ID is not stored in this public file.
const OTHER_HASH='7925f6dafc27dcc73a2b11b5bf02979416619780effaf26fef11162c91d7d14b'
const hashed=s=>createHash('sha256').update(s).digest('hex')
// Project IDs are 20 characters, so every 20-character piece of the URL is checked against the fingerprint.
const usesOther=url=>{for(let i=0;i+20<=url.length;i++)if(hashed(url.slice(i,i+20))===OTHER_HASH)return true;return false}
const configAt=process.argv.indexOf('--config')
const fromFile=configAt>0?JSON.parse(read(process.argv[configAt+1])):null
if(process.argv.includes('--site')&&!fromFile)throw Error('build: --site needs --config <staging.json>; the live settings are never written to the staging page')
const site=read('../app/index.html')
const config=name=>{
 const m=new RegExp('var '+name+' = "([^"]+)";').exec(site)
 if(!m)throw Error('build: '+name+' is missing from app/index.html')
 return m[1]
}
const url=fromFile?fromFile.url:config('SUPABASE_URL'),key=fromFile?fromFile.key:config('SUPABASE_KEY')
if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url))throw Error('build: unexpected Supabase URL')
if(!key.startsWith('sb_publishable_'))throw Error('build: only a publishable key may be included in the page')
if(process.argv.includes('--site')&&(url.includes(LIVE_REF)||usesOther(url)))throw Error('build: the staging page must use the staging project, not the live project or a protected project')
const modules=['engine','stepchart','media','vision','ui','review','forms','server','actions']
const js=[
 'const SPRINT_CONFIG='+JSON.stringify({url,key})+';',
 unmodule(read('backend/supabase.mjs')),
 unmodule(read('backend/superb-athletes.mjs')),
 ...modules.map(f=>read('src/'+f+'.js'))
].join('\n;\n')
const css='/*\n'+read('assets/OFL-inter.txt')+'\n*/\n'+read('src/style.css').replaceAll(/asset\((.+?)\)/g,(_,f)=>{
 if(!f.endsWith('.woff'))throw Error('build: only the Inter fonts may be inlined, not '+f)
 return 'url("data:font/woff;base64,'+file(f)+'")'
})
const doc=read('src/shell.html').replace('/*STYLES*/',()=>css).replace('/*CODE*/',()=>js.replace(/<\/script/ig,'<\\/script'))
if(/__PRACTICE|Practice\.mp4|sprint\.png|sprint-lab-v1|indexedDB|localStorage/.test(doc))throw Error('build: a removed demo, storage or media reference is still present')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.html',doc)
if(process.argv.includes('--site')){
 mkdirSync('../app/sprint',{recursive:true})
 writeFileSync('../app/sprint/index.html',doc)
}
console.log('built dist/index.html ('+doc.length+' characters)'+(process.argv.includes('--site')?' and ../app/sprint/index.html':''))
