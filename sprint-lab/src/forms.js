function show(title,body){
 pause()
 modal.innerHTML=`<div class="panelhead"><h2>${esc(title)}</h2>${ib('close','close','Close','bare')}</div>${body}`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
modal.addEventListener('close',()=>{if(!modal.open){controller?.abort();modal.innerHTML=''}})
function form(title,body,ok,fn){
 show(title,`<form>${body}<p class="error" role="alert"></p><button class="primary" type="submit">${esc(ok)}</button></form>`)
 const el=modal.querySelector('form')
 el.onsubmit=async ev=>{
  ev.preventDefault();const sub=el.querySelector('[type="submit"]')
  sub.disabled=true
  try{const res=await fn(Object.fromEntries(new FormData(el)),el)
   if(res!==false&&el.isConnected)modal.close()
  }catch(e){el.querySelector('.error').textContent=e.message||String(e);el.querySelector('.error').scrollIntoView({block:'nearest'})}
  finally{sub.disabled=false}
 }
}
function ask(title,message,yes,label='Confirm'){
 form(title,`<p>${esc(message)}</p>`,label,yes)
}
function input(name,label,value='',type='text',attrs=''){
 return `<label>${label}<input name="${name}" value="${esc(value)}" type="${type}" ${attrs}></label>`
}
const check=(k,t,val=false,req=false)=>`<label class="check"><input name="${k}" type="checkbox" ${val?'checked':''} ${req?'required':''}>${t}</label>`
const wide=(a,t,i,c='')=>btn(a,t,i,'widebtn '+c)
const fileField=`<label>Video · MP4 or MOV<input required type="file" accept=".mp4,.mov,video/mp4,video/quicktime" name="file"></label><button type="button" class="widebtn" data-record>Record video</button><input type="file" accept="video/*" capture="environment" name="recorded" hidden>`
function inspectVideo(file){
 if(!file||!file.size||!/\.(mp4|mov)$/i.test(file.name))return Promise.reject(Error('Choose a nonempty MP4 or MOV file.'))
 const v=document.createElement('video'),u=URL.createObjectURL(file)
 v.muted=true;v.playsInline=true;v.preload='auto'
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>finish(Error('This clip did not open. Try an H.264 MP4.')),20000)
  const finish=(e)=>{clearTimeout(timer);const facts={duration:v.duration,width:v.videoWidth,height:v.videoHeight};v.onerror=v.onloadeddata=null;v.removeAttribute('src');v.load();URL.revokeObjectURL(u);if(e)reject(e);else resolve(facts)}
  v.onerror=()=>finish(Error(M.codecError(v)));v.onloadeddata=()=>finish(!v.videoWidth||!Number.isFinite(v.duration)?Error('Unsupported video duration.'):null);v.src=u
 })
}
// Staff upload. The clip goes to private storage first; the sprint then opens for review.
function newSprint(){
 const list=db.athletes
 let inspectPromise
 form('New sprint',`<p class="callout">${ic('lock',15)} The video is stored privately in your coach account. Only linked family accounts with filming permission can watch it, and only after the review is finished.</p>
 <label>Athlete<select name="athleteId">${list.map(a=>opt(a.id,a.name+(a.consent?'':' · no filming permission'),a.id===ath?.id)).join('')}</select></label>
 <div class="fields">${input('date','Sprint date',today(),'date',`required max="${today()}"`)}<label>Distance<select name="distance">${[10,20,30,40].map(d=>opt(d,d+' yards',d===40)).join('')}</select></label></div>
 <label>Course<select name="course">${opt('marked','Marked turf or measured cones')+opt('estimate','Unmarked · approximate distance')}</select></label>
 <p class="sub">On unmarked turf, measure between cones if possible. Estimates assume the selected distance and stay out of bests and goals.</p>
 ${fileField}<p id="meta" class="sub">Use landscape, fixed side view and a full-speed original. A compatible codec is required.</p>
 <div class="fields">${input('fps','Camera FPS',120,'number','required min="1" max="1000" step="any"')+input('playbackFps','File FPS','','number','required min="1" max="1000" step="any"')}</div>
 ${check('confirmed','I checked the frame rates. The file retains each captured frame once with no speed ramps.',false,true)}
 <div class="fields">${input('watch','Stopwatch finish (s)','','number','step=".001" min=".01"')}</div>
 <label>Notes for staff<textarea name="notes" maxlength="2000" rows="2"></textarea></label>
 <p class="sub">The clip is kept until the retention date shown after upload, then removed by the clean-up job.</p>`,'Upload and start review',async(d,el)=>{
  const a=list.find(x=>x.id===d.athleteId)
  if(!a?.consent||a.consentDate>d.date)throw Error('Filming permission must be on file and dated on or before the sprint.')
  if(!inspectPromise)throw Error('Choose a video file first.')
  const {info,facts,error}=await inspectPromise
  if(error)throw error
  if(!el.isConnected)return false
  if(info.variable)throw Error('Variable frame spacing was detected. Use a constant-rate original to avoid incorrect timing.')
  const playbackFps=+d.playbackFps
  if(info.fps&&Math.abs(info.fps-playbackFps)>.15)throw Error('The file FPS differs from its timing metadata. Enter the file rate shown above.')
  const frames=info.timeline?.starts?.length||Math.round(facts.duration*playbackFps)
  if(frames<2||!Number.isSafeInteger(frames)||frames>400000)throw Error('Choose a shorter sprint clip with at least two frames.')
  const stopwatch=d.watch?{[d.distance]:+d.watch}:{}
  const x={athleteId:a.id,date:d.date,distance:+d.distance,approx:d.course==='estimate',fps:+d.fps,playbackFps,frames,notes:d.notes,
    status:'draft',start:null,steps:[],splits:{},method:'manual',gates:[],angles:[],feedback:'',
    stopwatchReference:stopwatch,stopwatchRefType:d.watch?'Stopwatch':'',reference:{...stopwatch},refType:d.watch?'Stopwatch':''}
  const saved=await repo.upload(x,d.file)
  Object.assign(x,saved,{fileName:d.file.name,warnings:[...(info.warnings||[])]})
  if(x.fps<100)x.warnings.push('Low capture rate limits foot timing precision.')
  if(!info.timeline)x.warnings.push('Frame positions use nominal file FPS. Confirm against the original.')
  db.runs.push(x)
  await openRun(x,a,d.file,info)
 })
 const el=modal.querySelector('form'),controls=el.elements
 controls.file.onchange=async()=>{
  const f=controls.file.files[0];if(!f)return
  const meta=$('#meta');meta.textContent='Reading video timing…'
  controls.playbackFps.value=''
  inspectPromise=Promise.all([M.inspect(f),inspectVideo(f)]).then(([info,facts])=>({info,facts})).catch(error=>({error}))
  const {info,facts,error}=await inspectPromise
  if(controls.file.files[0]!==f||!el.isConnected)return
  if(error){meta.textContent=error.message;return}
  if(info.fps)controls.playbackFps.value=+info.fps.toFixed(5)
  if(info.captureFps||info.fps>=90)controls.fps.value=info.captureFps||Math.round(info.fps)
  meta.textContent=`${facts.width} × ${facts.height} · ${fmt(info.fps,3)} file FPS · ${fmt(facts.duration)} s. ${info.warnings.join(' ')} Check camera FPS. A 240 FPS recording saved at 30 FPS must retain every frame.`
 }
 const rec=el.querySelector('input[name=recorded]')
 el.querySelector('[data-record]').onclick=()=>rec.click()
 rec.onchange=()=>{const f=rec.files[0];if(!f)return;const t=new DataTransfer();t.items.add(f);controls.file.files=t.files;controls.file.dispatchEvent(new Event('change'))}
}
function editStep(n){
 const s=r.steps[n-1];if(!s)return
 const attrs=`min="0" max="${r.frames-1}" step="1"`
 form('Step '+n,`<label>Foot<select name="foot">${opt('L','Left',s.foot==='L')+opt('R','Right',s.foot==='R')}</select></label>
 <div class="fields">${input('contact','Contact frame',s.contact,'number',attrs+' required')}${input('off','Toe-off frame',s.off,'number',attrs)}</div>
 ${input('yd','Position at contact (yd)',s.yd,'number',`min="0" max="${r.distance}" step="any"`)}
 <p class="sub">Use the same body point each time. Leave blank to interpolate between timing lines.</p>
 ${r.gates?.length?wide('pickyd:'+n,'Pick position on frame','scan'):''}
 ${wide('removestep:'+n,'Remove step','bin','danger')}`,'Save step',d=>{
 if(d.off&&+d.off<=+d.contact)throw Error('Toe-off must follow contact.')
 if(r.steps.some(x=>x!==s&&x.contact===+d.contact))throw Error('Another step is already on this frame.')
 change(()=>Object.assign(s,{foot:d.foot,contact:+d.contact,off:d.off?+d.off:null,yd:d.yd?+d.yd:null}));seek(s.contact)
 })
}
function marks(){
 const lines=[[0,r.start],...Object.entries(r.splits)].filter(x=>x[1]!=null)
 show('All marks',`<div class="sessionlist">${lines.map(([d,f])=>`<div class="group">${btn('jump:'+f,(+d?d+' yd':'Start')+' · F'+f)}${ib('clearline:'+d,'bin','Clear mark','bare')}</div>`).join('')}</div>
 ${r.steps.map((s,i)=>`<div class="person">${btn('jump:'+s.contact,`Step ${i+1} · ${s.foot} · F${s.contact}`,'','bare')}${s.off!=null?btn('jump:'+s.off,`Off · F${s.off}`,'','small'):''}${ib('editstep:'+(i+1),'edit','Edit step','bare')}</div>`).join('')}
 ${(r.angles||[]).map((o,i)=>`<div class="person">${btn('jump:'+o.frame,fmt(o.deg,1)+'° · F'+o.frame,'angle','bare')}${ib('clearangle:'+i,'bin','Remove angle','bare')}</div>`).join('')}${!lines.length&&!r.steps.length?'<p>Pause and mark a frame to begin.</p>':''}`)
}
// Timing setup holds the stopwatch times. An official linked test never replaces them.
async function refs(){
 let tests=[]
 try{tests=(await repo.officialTests(ath.id)).filter(t=>t.test_date===r.date)}catch{}
 const linkLine=r.linkedTest?`<p class="sub">Official test linked and used for the finish comparison. ${btn('unlink','Remove link','flag','small')}</p>`
   :tests.length&&!r.approx&&r.status==='reviewed'?`<p class="sub">An official test is on file for this date. ${btn('link','Link official test','flag','small')}</p>`
   :'<p class="sub">No official test linked.</p>'
 form('Timing setup',`<div class="fields">${input('fps','Camera FPS',r.fps,'number','required min="1" max="1000" step="any"')}<label>Reference method<select name="refType">${['Stopwatch','Timing gates','Second reviewer','Illustrative'].map(t=>opt(t,t,t===r.stopwatchRefType)).join('')}</select></label></div>
 <p class="sub">File rate ${fmt(r.playbackFps,3)} FPS. Use cumulative seconds. A hand stopwatch includes reaction time, so a gap alone cannot establish video accuracy.</p>
 <div class="fields">${E.analyze(r).splits.map(s=>input('d'+s.yd,s.yd+' yd (s)',r.stopwatchReference?.[s.yd],'number','min=".001" step=".001"')).join('')}</div>
 ${linkLine}
 <label>Staff notes<textarea name="notes" rows="3" maxlength="2000">${esc(r.notes)}</textarea></label>`,'Save timing',d=>{
  change(()=>{
   r.fps=+d.fps;r.stopwatchRefType=d.refType;r.stopwatchReference={}
   for(const n of [10,20,30,40])if(d['d'+n])r.stopwatchReference[n]=+d['d'+n]
   r.reference=r.linkedTest?r.officialReference:r.stopwatchReference
   r.refType=r.linkedTest?'Linked test':r.stopwatchRefType
   r.notes=d.notes
  })
 })
}
async function linkForm(){
 if(!ath||!r)return
 if(r.approx)return show('Official test not available','<p>Estimated courses cannot be compared with official tests.</p>')
 if(r.status!=='reviewed')return show('Finish the review first','<p>Link an official test after the review is finished, so the comparison uses the checked marks.</p>')
 let tests
 try{tests=(await repo.officialTests(ath.id)).filter(t=>t.test_date===r.date)}
 catch(e){return toast(e.message||'Official results could not be loaded.')}
 if(!tests.length)return show('No official test on this date','<p>Official times come from the athlete’s test record. Add the attempt to the test results first, then link it here.</p>')
 const splitsText=t=>[['10 yd',t.split10],['20 yd',t.split20],['30 yd',t.split30],['40 yd',t.f40]]
   .filter(([,v])=>v!=null).map(([label,v])=>label+' '+fmt(+v,2)+' s').join(' · ')
 form('Link official test',`<p>Only the official attempt’s cumulative times are used for the finish comparison. Stopwatch times stay on this sprint.</p>
 <label>Official attempt<select name="test">${tests.map(t=>opt(t.id,dateText(t.test_date)+' · '+splitsText(t))).join('')}</select></label>`,'Link test',async d=>{
  const test=tests.find(t=>String(t.id)===d.test)
  referenceFor(r,test) // the same rules the database enforces, checked before anything is saved
  const reference=await repo.linkTest(r.id,d.test)
  Object.assign(r,{linkedTest:true,officialReference:reference,reference,refType:'Linked test'})
  render();toast('Official test linked.')
 })
}
function unlinkRun(){
 if(!r?.linkedTest)return toast('No official test is linked.')
 ask('Remove the official link?','Stopwatch times stay on this sprint. The finish comparison will use the stopwatch reference again.',async()=>{
  await repo.unlinkTest(r.id)
  Object.assign(r,{linkedTest:false,officialReference:null,reference:r.stopwatchReference,refType:r.stopwatchRefType})
  render();toast('Official link removed.')
 },'Remove link')
}
function finish(){
 pause();const a=E.analyze(r)
 const hard=a.issues.filter(s=>!s.startsWith('Add toe-off')&&!(r.approx&&s.match(/^Mark the \d+ yd split/)))
 if(!a.time||hard.length)return show('Check your marks',`<p>${esc(hard.join(' ')||'Mark the start and finish.')}</p>`)
 if(!currentBlob)return toast('Load the source clip before completing review.')
 form('Confirm review',`<p>${esc(ath.name)} · ${r.distance} yd · ${fmt(a.time,3)} s · ${a.stepCount} landings</p>
 <p>${r.approx?'Estimated course. No goal or record credit.':''} ${esc(a.issues.join(' '))} ${a.referenceError==null?'No independent finish comparison.':'Video minus reference is '+signed(a.referenceError,3)+' s.'}</p>
 ${check('verified','I checked the camera FPS, lines and marked steps against the source.',false,true)}`,'Complete review',()=>{
  r.status='reviewed';review=false;undoStack.delete(r.id);save();render();toast('Review complete. Saving…')
 })
}
function saveFile(name,text,type){
 const url=URL.createObjectURL(new Blob([text],{type}))
 const link=document.createElement('a');link.download=name;link.href=url;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function exportData(type){
 const a=E.analyze(r),g=goals()
 const name='Superb-Athletes-'+r.date+'-'+r.distance+'yd'
 modal.close()
 if(type==='csv'){
 const rows=[['step','foot','contact_frame','toe_off_frame','elapsed_s','position_yd','length_yd','speed_mph','contact_ms','flight_ms','interpolated','estimated_course','status','camera_fps','file_fps','method_note'],...a.steps.map(s=>[s.index,s.foot,s.contact,s.off,s.time,s.yd,s.lengthYd,s.mph,s.contactMs,s.flightMs,s.estimated,!!r.approx,r.status,r.fps,r.playbackFps,'interval averages - foot timing unvalidated'])]
 return saveFile(name+'.csv',rows.map(a=>a.join(',')).join('\r\n'),'text/csv')
 }
 if(type==='json'){
 const run={schema:'superb-sprint/v1',date:r.date,distance:r.distance,status:r.status,estimatedCourse:!!r.approx,
   cameraFps:r.fps,fileFps:r.playbackFps,frames:r.frames,start:r.start,splits:r.splits,steps:r.steps,gates:r.gates,angles:r.angles,
   stopwatchReference:r.stopwatchReference,linkedOfficialReference:r.linkedTest?r.officialReference:null,reviewedAt:r.reviewedAt,feedback:r.feedback}
 return saveFile(name+'.json',JSON.stringify({run,analysis:a,goal:g,cues:tips(),accuracy:'Interval averages. Foot and position errors unvalidated. Use only with the stated frame rate and calibration.'},null,2),'application/json')
 }
 if(type==='share')return saveFile(name+'-result.txt',`Superb Athletes · ${r.distance} yd · ${fmt(a.time,3)} s\n${a.splits.map(x=>x.yd+' yd   '+fmt(x.time,3)+' s').join('\n')}\n${r.status==='reviewed'?'Coach reviewed':'Draft'} · ${fmt(a.frameMs)} ms/frame · Finish difference ${signed(a.referenceError,3)} s (— means unchecked). No independent validation.`,'text/plain')
 const prev=family;family=true
 $('#output').innerHTML=`<h1>Superb Athletes · Sprint Lab</h1><p>${esc(ath.name)} · ${dateText(r.date)} · ${r.status} ${r.approx?' · Estimated course':''}</p>
 <h2>${r.distance} yd in ${fmt(a.time,3)} s · ${a.archetype}</h2>${details(a)}
 <p>${a.stepCount} steps · Mean contact ${fmt(a.contactMs,0)} ms · Mean flight ${fmt(a.flightMs,0)} ms</p>
 <h2>Coaching</h2><p>${esc(r.feedback||'')} ${esc(tips().map(t=>t.detail).join(' '))}</p>${accuracy(a)}
 <h2>Step timing</h2>${table(['Step','Foot','On','Off','Time (s)','Yards','mph','Ground ms','Air ms'],a.steps.map(s=>row([s.index,s.foot,s.contact,s.off??'—',fmt(s.time,3),(s.positionEstimated?'~':'')+fmt(s.yd),(s.estimated?'~':'')+fmt(s.mph),fmt(s.contactMs,0),fmt(s.flightMs,0)])))}<p>~ means interpolation. A dash indicates unavailable data.</p>`
 family=prev;window.print()
}
function help(){
 show('Superb Athletes · Sprint Lab',`<h3>Film from the sideline</h3><p>Set a landscape phone on a fixed tripod, level and square to the middle of the lane. Use 120 or 240 FPS in good light. Show the start, shoes, every 10 yd mark and the run through the finish. Get written permission first.</p>
 <h3>Check one step</h3><p>Select a bar or graph point to seek. Use Replay step or the loop button. Videos play from your account’s private storage.</p>
 <h3>Review a new clip</h3><p>Check camera FPS separately from encoded file FPS. Press Space to play or pause. Use the arrow keys one frame at a time. Mark first movement and each line crossing. Press L or R on landing and T on the first airborne frame.</p>
 <h3>Measure changes inside 10 yards</h3><p>Use Set lines to click each line in order. In Edit step, pick the same point on the hip at each landing, or enter surveyed positions. Perspective can distort positions. Without step positions the speed plot uses 10 yd averages. No known scale means only approximate speed.</p>
 <h3>Coach from the video</h3><p>One angle uses three taps, with the middle tap on the joint. Scan splits suggests crossings for a stationary camera and one runner. Import pose accepts the separate local helper’s JSON. Always verify proposals. A stopwatch is a cross-check only.</p>
 <h3>Family access</h3><p>Family accounts see reviewed sprints for their own athletes only. Staff notes stay with staff. Official test links come from the athlete’s test record, and stopwatch times are kept separately.</p>`)
}
// Profile and permissions. Staff record permission and goals. Family accounts can stop filming or results sharing.
function goalList(a){
 return [10,20,30,40].map(d=>`<div class="listline">${d} yd · ${a.goals?.[d]!=null?fmt(a.goals[d])+' s':'No goal set'}${family?'':' '+btn('goal:'+d+':'+a.id,'Edit','edit','small')}</div>`).join('')
}
function profileForm(a){
 if(!a)return toast('Choose an athlete first.')
 const consentLine=a.consent?`Filming permission on file from ${dateText(a.consentDate)}.`:'No filming permission on file. Sprint video cannot be uploaded for this athlete.'
 const shareLine=a.share?'Results sharing with other families is on.':'Results sharing with other families is off.'
 show('Profile & permissions',`<h3>${esc(a.name)}</h3>
 <p>${a.minor?'Youth account':'Adult account'}${a.sport?' · '+esc(a.sport):''}</p>
 <p class="sub">Name, age group and sport are maintained in the Superb Athletes app.</p>
 <p>${consentLine}</p>
 ${!family&&a.consentRef?`<p class="sub">Staff record: ${esc(a.consentRef)}</p>`:''}
 <p>${shareLine}</p>
 ${family?'':`<div class="group">${btn('consent:video:'+a.id,'Record filming permission','edit','small')}${btn('consent:results:'+a.id,'Record results sharing','edit','small')}</div>
 <p class="sub">Record permission only after you have checked the signed form. Enter a record ID or initials, never the form itself.</p>`}
 <h3>Goals</h3>${goalList(a)}
 ${family?`${a.consent?wide('withdraw:video:'+a.id,'Stop filming permission','bin','danger'):''}${a.share?wide('withdraw:results:'+a.id,'Stop sharing results with other families','lock'):''}
 <p class="sub">Stopping filming permission deletes this athlete’s sprint videos and their timing marks. Test results in the athlete record are not changed.</p>`:''}`)
}
function consentForm(a,purpose){
 if(!a)return
 const what=purpose==='video'?'filming':'results sharing'
 form(`Record ${what} permission`,`<p>${esc(a.name)}. Record this only after you have checked the signed form.</p>
 <div class="fields"><label>Permission<select name="granted">${opt('yes','Granted',true)}${opt('no','Withdrawn')}</select></label>${input('date','Effective date',today(),'date',`required max="${today()}"`)}</div>
 ${input('ref','Record ID or initials','','text','required maxlength="70"')}
 <p class="sub">Enter a reference only. Keep signed forms in your protected records.${purpose==='video'?' Withdrawing filming permission deletes this athlete’s sprint videos and their timing marks.':''}</p>`,'Save permission',async d=>{
  if(!d.ref.trim())throw Error('Enter a record ID or initials.')
  await repo.recordPermission(a.id,purpose,d.granted==='yes',d.date,d.ref.trim())
  await refreshRoster(a.id)
  render();toast('Permission saved.')
 })
}
function withdrawForm(a,purpose){
 if(!a)return
 const video=purpose==='video'
 ask(video?'Stop filming permission?':'Stop sharing results?',video?'Every sprint video and its timing marks for this athlete will be deleted by the clean-up job. Test results in the athlete record are not changed. This cannot be undone.':'Results will no longer be shown to other families. Your coach keeps the records.',async()=>{
  await repo.withdraw(a.id,purpose)
  if(video){await loadWorkspace();await showLatest()}
  else{await refreshRoster(a.id);render()}
  toast(video?'Filming permission stopped. Videos are being removed.':'Results sharing stopped.')
 },video?'Stop filming and delete videos':'Stop sharing')
}
function goalForm(d,a=ath){
 if(!a||!d)return
 form(`Goal for ${d} yd`,`${input('goal',d+' yd time (seconds)',a.goals?.[d]??'','number','step=".001" min=".5" max="600"')}<p class="sub">Leave blank to remove this goal. Goals use reviewed sprints and are set by the coach.</p>`,'Save goal',async x=>{
  const next={...(a.goals??{})}
  if(x.goal)next[d]=+x.goal;else delete next[d]
  await repo.setGoals(a.id,next)
  await refreshRoster(a.id)
  render();toast('Goal saved.')
 })
}
