// Video playback. The original clip is read from the account's private storage for this session only.
function release(){
 pause();loadToken++;currentBlob=null;importedPose=null;mediaInfo={};video.removeAttribute('src');video.load()
 if(videoURL)URL.revokeObjectURL(videoURL);videoURL=''
}
async function attach(file,info){
 const token=loadToken
 const meta=info||await M.inspect(file)
 if(token!==loadToken)return
 mediaInfo=meta
 if(!r.useTimeline)mediaInfo.timeline=null
 videoURL=URL.createObjectURL(file);currentBlob=file
 try{
 await new Promise((resolve,reject)=>{
  video.onloadeddata=()=>resolve()
  video.onerror=()=>reject(Error(M.codecError(video)))
  video.src=videoURL;video.load()
 })
 if(token!==loadToken)return
 video.onerror=()=>toast(M.codecError(video))
 await M.seek(video,frame,r.playbackFps,mediaInfo.timeline)
 }catch(e){if(token===loadToken){release();toast(e.message)}}
}
// Opens one sprint. Uploads pass their file in. Other opens reload the sprint from the server first.
async function openRun(x,a,file,info){
 modal.close();release();page='analysis';r=x;ath=a||db.athletes.find(v=>v.id===x.athleteId)
 review=!!(r&&r.status==='draft'&&!family);range=0;chartMode='speed';compareId='';showPrior=true;stepMode='bars';loop=false;until=null;tool='';angle=[];frame=0;selected=0;saveError=''
 window.scrollTo(0,0)
 const token=loadToken
 if(!file){
  try{
   Object.assign(x,await repo.details(x.id))
   file=await repo.film(x.id)
  }catch(e){if(r===x){toast('Could not open this sprint. '+(e.message||''));render()}return}
  if(token!==loadToken||r!==x)return
 }
 const meta=info||await M.inspect(file)
 if(token!==loadToken||r!==x)return
 x.useTimeline=!!meta.timeline;x.variable=!!meta.variable
 try{await attach(file,meta)}catch(e){toast('Video could not be played. '+(e.message||''))}
 if(r!==x)return
 render()
}
function sync(force=false){
 if(!$('#seek'))return
 const old=selected
 selected=r.steps.findLastIndex(s=>s.contact<=frame)+1
 $('#seek').value=frame;$('#seek').style.setProperty('--pc',100*frame/(r.frames-1)+'%')
 $('#time').innerHTML=`<b>${fmt(frame/r.fps,3)}</b> / ${fmt((r.frames-1)/r.fps,2)} s`
 if($('#frameNo'))$('#frameNo').textContent='Frame '+frame+' / '+(r.frames-1)
 if($('#currentF')&&document.activeElement!==$('#currentF'))$('#currentF').value=frame
 const step=r.steps[selected-1]
 $('#stepTag').innerHTML=step?`<b>Step ${selected}</b> · ${step.foot==='L'?'Left':'Right'}${step.off!=null?(frame<step.off?' contact':selected<r.steps.length?' flight':' release'):''}`:''
 if(force||old!==selected){
  $$('.step-row,.column').forEach(el=>el.classList.toggle('current',el.dataset.act==='step:'+selected))
  let c=$('#chart .point[data-step="'+selected+'"]')
  if(!c&&step)c=$$('.point').find(x=>+x.dataset.yard>=E.analyze(r).steps[selected-1].yd)
  focusPoint(c)
  const s=E.analyze(r).steps[selected-1]
  if($('#stepDetail'))$('#stepDetail').innerHTML=s?`<strong class="orange">Step ${s.index} · ${s.foot==='L'?'Left':'Right'}</strong><span>Speed <b>${s.estimated?'~':''}${fmt(s.mph)} mph</b></span><span>Contact <b>${fmt(s.contactMs,0)} ms</b></span><span>Flight <b>${fmt(s.flightMs,0)} ms</b></span>${btn('replay:'+selected,'Replay step','play','small')}${review?btn('editstep:'+selected,'Edit','edit','small'):''}`:''
  if($('#selectedEdit'))$('#selectedEdit').innerHTML=step?btn('editstep:'+selected,`Edit step ${selected}`,'edit','small'):''
 }
 drawOverlay()
 const playBtn=$('[data-act="play"]')
 if(playBtn.dataset.state!==String(playing)){playBtn.dataset.state=String(playing);playBtn.innerHTML=ic(playing?'pause':'play')}
}
let raf,baseFrame,baseTime,playKey=0,loopStart=null,loopEnd=null
function pause(){
 if(playing){playing=false;playKey++;cancelAnimationFrame(raf);video.pause();if(r&&page==='analysis')sync()}
}
function seek(f,keep=false){
 if(!keep){pause();until=null;loopStart=loopEnd=null}
 if(!r||!Number.isFinite(f))return
 frame=Math.min(r.frames-1,Math.max(0,Math.round(f)))
 if(tool==='angle'||tool.startsWith('pos:')){angle=[];tool=''}
 sync(true)
 if(currentBlob)return M.seek(video,frame,r.playbackFps,mediaInfo.timeline).catch(e=>toast(e.message))
}
function stepBounds(n){
 const s=r.steps[n-1],end=r.steps[n]?.contact??Math.min(r.frames-1,(s.off??s.contact)+Math.round(.11*r.fps))
 return [s.contact,Math.max(end,s.contact+1)]
}
function tick(now){
 if(!playing)return
 frame=M.frame(video,r.playbackFps,mediaInfo.timeline)
 const end=until??loopEnd??r.frames-1
 if(frame>=end||video.ended){
  const start=loopStart;pause()
  if(loop&&start!=null){Promise.resolve(seek(start,true)).then(()=>{if(!modal.open&&page==='analysis'&&loop&&!playing)play()})}
  else{until=null;seek(Math.min(end,r.frames-1))}
  return
 }
 sync();raf=requestAnimationFrame(tick)
}
async function play(){
 if(!currentBlob)return toast('The video is not loaded yet.')
 if(playing)return pause()
 if(frame>=r.frames-1)await seek(0)
 if(loop&&selected&&!loopStart)[loopStart,loopEnd]=stepBounds(selected)
 if(loop&&!selected)return toast('Select a step for looping.')
 tool='';angle=[];const token=++playKey
 try{video.playbackRate=rate;await video.play()}catch{return toast('Playback failed. Try a different speed or H.264 MP4.')}
 if(token!==playKey)return
 playing=true;baseFrame=frame;baseTime=performance.now();sync();raf=requestAnimationFrame(tick)
}
async function chooseStep(n,replay=false){
 if(!r.steps[n-1])return
 if(page!=='analysis'){page='analysis';render()}
 const [start,end]=stepBounds(n)
 await seek(start)
 const box=$('#player').getBoundingClientRect()
 if(box.bottom<100||box.top< -70)$('#player').scrollIntoView({block:'center',behavior:'smooth'})
 if(replay){until=end;loopStart=start;loopEnd=end;play()}
}
function editor(a){
 const button=(d,v)=>btn('mark:'+d,`${d?d+' yd':'Start'} <small>${v!=null?'F'+v:'+'}</small>`,'',v!=null?'on':'')
 return `<section class="panel pad editor"><div class="panelhead"><h2>Frame review</h2><span id="frameNo" class="sub"></span></div>
 <div class="group line"><label for="currentF" class="sub">Go to frame</label><input type="number" id="currentF" min="0" max="${r.frames-1}" value="${frame}">${btn('marks','All marks','flag','small')}</div>
 <h3>Distance marks</h3><div class="group">${button(0,r.start)}${a.splits.map(s=>button(s.yd,r.splits[s.yd])).join('')}</div>
 <p class="sub">Pause at first movement, then mark the same body point crossing each line. Use the arrow keys to step.</p>
 <h3>Foot contact</h3><div class="group">${btn('touch:L','Left · L')+btn('touch:R','Right · R')+btn('off','Toe-off · T')}</div>
 <p class="sub">Mark the first frame of contact and the first airborne frame. Add the runner’s position for speed between steps.</p>
 <div class="group"><span id="selectedEdit"></span>${btn('undo','Undo','back','small')}${btn('angle','Angle','angle','small')}</div>
 <div class="group line">${btn('gates','Set lines','flag','small')+btn('scan','Scan splits','scan','small')+btn('importPose','Import pose','','small')}</div><p class="sub">${tool==='gates'?`Click the ${r.approx&&gates.length?r.distance:gates.length*10} yd line in the video.`:tool==='angle'?'Click endpoint, joint, endpoint.':`${r.gates?.length||0} lines set · Experimental scan for a fixed side view.`}</p>
 <div class="line"><div class="panelhead"><b>${fmt(a.time,3)} s · ${a.stepCount} steps</b>${btn('refs','Timing setup','','small')}</div>
 ${a.issues.length?`<p class="warn sub">${esc(a.issues[0])}</p>`:''}
 <p class="sub">${r.status==='reviewed'?`Review complete · reviewed by ${reviewerLabel(r)}`:'Draft · saved to your account'}</p><div class="group">${btn('finish','Finish review','check','primary')}</div></div></section>`
}
const undoStack=new Map()
function change(fn,redraw=true){
 pause()
 const stack=undoStack.get(r.id)||[];stack.push(structuredClone(r));if(stack.length>60)stack.shift();undoStack.set(r.id,stack)
 fn();r.steps.sort((a,b)=>a.contact-b.contact);r.status='draft';r.updatedAt=new Date().toISOString()
 save();if(redraw)render()
}
// Undo is an edit. It returns to draft and keeps the server revision, so it cannot re-complete a review by accident.
function undo(){
 const last=undoStack.get(r.id)?.pop()
 if(!last)return toast('No edits to undo.')
 const kept={revision:r.revision,expiresAt:r.expiresAt,linkedTest:r.linkedTest,officialReference:r.officialReference}
 for(const k of Object.keys(r))delete r[k]
 Object.assign(r,last,kept,{status:'draft',reviewer:null,reviewedAt:null,reference:kept.linkedTest?kept.officialReference:last.stopwatchReference})
 tool='';save();render()
}
function canMark(){if(!review||family||!currentBlob)return false;pause();return true}
function mark(d){
 if(!canMark())return toast('Open the clip in Review first.')
 const old=d?r.splits[d]:r.start
 const apply=()=>change(()=>{if(d)r.splits[d]=frame;else r.start=frame})
 if(old!=null&&frame!==old)return ask('Move mark?',`Change ${d?d+' yd':'start'} from frame ${old} to ${frame}?`,apply,'Move mark')
 apply()
}
function touch(foot){
 if(!canMark())return toast('Open the clip in Review first.')
 if(r.steps.some(s=>s.contact===frame))return toast('This frame already has a landing.')
 change(()=>r.steps.push({foot,contact:frame,off:null,yd:null}));toast('Landing marked. Step forward to the first airborne frame.')
}
function toeOff(){
 if(!canMark())return
 const s=r.steps.findLast(x=>x.contact<=frame)
 if(!s||s.contact===frame)return toast('Mark a landing before this frame.')
 if(s.off!=null)return ask('Replace toe-off?',`Move toe-off from frame ${s.off} to ${frame}?`,()=>change(()=>s.off=frame),'Move mark')
 change(()=>s.off=frame)
}
function drawOverlay(){
 const svg=$('#drawing');if(!svg)return
 $('#screen').classList.toggle('cross',!!tool)
 const rect=svg.getBoundingClientRect(),w=rect.width,h=rect.height
 if(!w||!h)return
 let items=review||tool==='gates'?(tool==='gates'?gates:r.gates||[]).map((x,j)=>`<line x1="${x*w}" x2="${x*w}" y1="0" y2="${h}" stroke="#97f534" stroke-width="2" stroke-dasharray="6 5"/><text x="${x*w}" y="${h*.74}" fill="white" text-anchor="middle" stroke="black" stroke-width="3" paint-order="stroke">${j*10} yd</text>`).join(''):''
 if(showPose&&importedPose?.[frame]){
  const pts=importedPose[frame].map(p=>p?[p[0]*w,p[1]*h]:null)
  const edges=[[0,1],[0,2],[2,4],[1,3],[3,5],[0,6],[1,7],[6,7],[6,8],[7,9],[8,10],[9,11],[10,12],[11,13]]
  for(const [i,j] of edges)if(pts[i]&&pts[j])items+='<polyline fill="none" stroke="#9ef431" stroke-width="2" points="'+pts[i].join(',')+' '+pts[j].join(',')+'"/>'
  for(const p of pts)if(p)items+='<circle fill="white" stroke="#91e333" stroke-width="1.5" cx="'+p[0]+'" cy="'+p[1]+'" r="3"/>'
 }
 for(const o of [...(r.angles||[]).filter(o=>o.frame===frame),{points:angle}]){
  const p=o.points.map(([x,y])=>[x*w,y*h])
  items+=`<polyline points="${p.map(v=>v.join(',')).join(' ')}" stroke="#abfa50" stroke-width="3" fill="none"/>`+p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="white" stroke="#91e333" stroke-width="2"/>`).join('')
  if(o.deg!=null)items+=`<text x="${Math.min(w-65,p[1][0]+10)}" y="${Math.max(22,p[1][1]-10)}" stroke="#111" stroke-width="4" paint-order="stroke" fill="white" font-weight="bold">${fmt(o.deg,1)}°</text>`
 }
 svg.innerHTML=items
}
function onFrameClick(ev){
 if(!tool){play();return}
 const box=$('#drawing').getBoundingClientRect(),x=(ev.clientX-box.x)/box.width,y=(ev.clientY-box.y)/box.height
 if(tool.startsWith('pos:')){
  const n=Number(tool.split(':')[1]), g=r.gates
  const j=g.findIndex((v,i)=>i>0&&(x-v)*(x-g[i-1])<=0)
  if(j<1)return toast('Tap between the start and finish lines.')
  const yd=(j-1+(x-g[j-1])/(g[j]-g[j-1]))*10
  tool='';change(()=>r.steps[n-1].yd=+yd.toFixed(3));toast('Step '+n+' at '+fmt(yd)+' yd. Position is based on your marked lines.');return
 }
 if(tool==='gates'){
  gates.push(x);if(r.approx&&gates.length===2){const [a,b]=gates;gates=Array.from({length:r.distance/10+1},(_,i)=>a+(b-a)*i*10/r.distance)}
  if(gates.length===r.distance/10+1){
   const dir=Math.sign(gates[1]-gates[0])
   if(!gates.slice(1).every((v,i)=>(v-gates[i])*dir>.005)){gates=[];toast('Lines must run in one direction. Start again at 0 yd.')}
   else{tool='';change(()=>{r.gates=[...gates]});toast('Course calibrated. Verify line placement before scanning.')}
  }else toast('Click the '+(r.approx?r.distance:gates.length*10)+' yd line.')
  if($('.editor'))$('.editor').outerHTML=editor(E.analyze(r))
  sync(true)
 }else if(tool==='angle'){
  angle.push([x,y])
  if(angle.length===3){
   const [a,b,c]=angle.map(([x,y])=>[x*video.videoWidth,y*video.videoHeight])
   let deg=Math.abs(Math.atan2(a[1]-b[1],a[0]-b[0])-Math.atan2(c[1]-b[1],c[0]-b[0]))*180/Math.PI
   if(deg>180)deg=360-deg
   const points=angle;angle=[];tool=''
   if(!family)change(()=>{(r.angles??=[]).push({frame,points,deg})})
   toast(fmt(deg,1)+'° in the image plane. Perspective affects this reading.')
  }
 }
 drawOverlay()
}
function startTool(t){
 if(family||!currentBlob)return toast('Video not loaded yet.')
 pause();angle=[];gates=[];tool=tool===t?'':t;drawOverlay()
 if(review){$('.editor').outerHTML=editor(E.analyze(r));sync(true)}
 toast(tool==='gates'?(r.approx?'Tap start and finish to estimate intermediate lines.':'Click the start line, then each 10 yd line in order.'):tool==='angle'?'Click three points in order. Put the joint in the middle.':'Tool closed.')
}
async function scan(){
 if(!currentBlob||!review||r.start==null||!r.gates?.length)return toast('Mark the start and use Set lines first.')
 if(r.variable)return toast('Use a fixed-rate original for assisted scanning.')
 pause();tool='';controller=new AbortController()
 show('Scanning motion',`<p>Checking a single runner against the background. Keep this tab open.</p><progress id="scanning" value="0" max="1"></progress>${btn('close','Cancel','','widebtn')}`)
 const token=controller
 try{
 const result=await SprintVision.scan(video,{start:r.start,end:r.frames-1,fps:r.fps,playbackFps:r.playbackFps,timeline:mediaInfo.timeline,gates:r.gates,onProgress:n=>{if($('#scanning'))$('#scanning').value=n},signal:token.signal})
 if(token.signal.aborted)return
 const entries=Object.entries(result.splits)
 if(!entries.length)return show('No reliable crossings',`<p>${esc(result.warnings.join(' '))} Use manual marks.</p>`)
 confirmProposals(result.splits,null,result.warnings,'Motion scan · '+Math.round(result.confidence*100)+'% signal score')
 }catch(e){if(e.name!=='AbortError')show('Scan unavailable','<p>'+esc(e.message)+'</p>')}
 finally{controller=null;seek(frame)}
}
function confirmProposals(splits,steps,warnings,method,overlay=null){
 const entries=Object.entries(splits)
 form('Review proposals',`<p>${esc(method)}. These are unverified estimates. Check against each original frame.</p>
 <p>${entries.map(([yd,f])=>yd+' yd · frame '+f).join('<br>')}</p><p>${steps?steps.length+' foot contacts. Applying replaces the step list.':''} Proposed split frames replace matching marks. Undo is available during this session.</p>
 <p class="warn">${esc(warnings.join(' '))}</p>`,'Apply to draft',()=>{
  if(overlay){importedPose=overlay;showPose=true}
  change(()=>{Object.assign(r.splits,splits);if(steps)r.steps=steps;r.method=method;r.warnings=[...new Set([...(r.warnings||[]),...warnings])]})
 })
}
async function readPose(file){
 if(!file||file.size>8000000||!currentBlob)throw Error('Choose a review JSON file under 8 MB and load the original video.')
 const obj=JSON.parse(await file.text()),p=obj.run,v=obj.video
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<r.frames
 if(obj.schema!=='sprint-pose-review/v1'||v.frames!==r.frames||v.width!==video.videoWidth||v.height!==video.videoHeight||(r.fileName&&v.name!==r.fileName)||p.fps!==r.fps||!Number.isFinite(p.playbackFps)||Math.abs(p.playbackFps-r.playbackFps)>.12||p.distance!==r.distance||p.start!==r.start||!valid(p.start)||!Array.isArray(p.steps)||p.steps.length>200||r.variable)throw Error('Check clip name, frame count, start frame, distance and both frame rates. They must match a constant-rate original.')
 const splits={}
 for(const [d,f] of Object.entries(p.splits)){
  if(!['10','20','30','40'].includes(d)||+d>r.distance||!valid(f))throw Error('Invalid split mark.')
  splits[d]=f
 }
 const steps=p.steps.map(({foot,contact,off,yd})=>{
  if(!['L','R'].includes(foot)||!valid(contact)||!valid(off)||off<=contact||(yd!=null&&(!Number.isFinite(yd)||yd<0||yd>r.distance)))throw Error('Invalid step proposal.')
  return {foot,contact,off,yd:yd??null}
 })
 let overlay=null
 if(obj.overlay&&Object.keys(obj.overlay).length){
  overlay=Object.create(null)
  for(const [key,points] of Object.entries(obj.overlay)){
   if(!valid(+key)||String(+key)!==key||!Array.isArray(points)||points.length!==14||!points.every(p=>p===null||Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw Error('Invalid joint coordinates.')
   overlay[key]=points
  }
 }
 if(!steps.length&&!Object.keys(splits).length&&!overlay)throw Error('No events proposed. Review manually.')
 const warnings=(obj.warnings||[]).slice(0,15).map(s=>String(s).slice(0,300))
 if(overlay)warnings.push('Estimated joint overlay for this viewing session. Reimport to restore it after leaving the clip.')
 confirmProposals(splits,steps.length?steps:null,warnings,'Local pose proposals',overlay)
}
