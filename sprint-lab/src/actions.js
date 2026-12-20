
// Button actions and keyboard shortcuts. Saves go through server.js; dialogs live in forms.js.
function refresh(){pause();render()}
async function openAthlete(id){
 const a=db.athletes.find(x=>x.id===id)
 if(!a)return toast('No access to this athlete.')
 const latest=runsFor(a).at(-1)
 if(latest)return openRun(latest,a)
 modal.close();pause();r=null;ath=a;page='analysis';review=false;tool='';angle=[];render();window.scrollTo(0,0)
}
async function act(action){
 const [k,v,w]=action.split(':'),n=+v
 switch(k){
 case 'go':modal.close();pause();page=v;review=false;tool='';render();window.scrollTo(0,0);break
 case 'close':modal.close();break
 case 'new':if(family)return toast('Only coaches can start a sprint.');newSprint();break
 case 'ath':await openAthlete(v);break
 case 'choose':show('Choose athlete',people());break
 case 'profile':profileForm(v?db.athletes.find(a=>a.id===v):ath);break
 case 'consent':consentForm(db.athletes.find(a=>a.id===w),v);break
 case 'withdraw':withdrawForm(db.athletes.find(a=>a.id===w),v);break
 case 'goal':if(!r&&!v)return toast('Open a sprint first.');goalForm(v?+v:r.distance,w?db.athletes.find(a=>a.id===w):ath);break
 case 'sessions':show('Select sprint',`<div class="sessionlist">${runsFor().reverse().map(x=>btn('run:'+x.id,`${dateText(x.date)} · ${x.distance} yd ${x.approx?'est.':''} <b>${x.status==='reviewed'?fmt(E.analyze(x).time)+' s':'Draft'}</b>`)).join('')}</div>`);break
 case 'run':{const found=db.runs.find(y=>y.id===v);if(found)await openRun(found,db.athletes.find(a=>a.id===found.athleteId));break}
 case 'compare':compareId=v;showPrior=true;page='analysis';chartMode='speed';range=0;refresh();window.scrollTo(0,0);toast('Compared with '+dateText(previous().date));break
 case 'menu':show('Sprint options',`${family?'':(r?wide('refs','Timing setup','timer'):'')+(r?(r.linkedTest?wide('unlink','Remove official test link','flag'):wide('link','Link official test','flag')):'')+(r?wide('delete','Delete sprint and video','bin','danger'):'')}${wide('profile','Profile & permissions','edit')}${wide('help','Filming & playback guide','help')}<p class="sub">${r?.expiresAt?'Video is scheduled for removal on '+dateText(r.expiresAt.slice(0,10))+'. ':''}Sprint records are private to the coach and linked family accounts.</p>`);break
 case 'help':help();break
 case 'play':await play();break
 case 'prev':case 'next':await seek(frame+(k==='next'?1:-1));break
 case 'step':case 'replay':await chooseStep(n,k==='replay');break
 case 'jump':modal.close();if(page!=='analysis'){page='analysis';render()}await seek(n);break
 case 'split':{if(r.splits[n]==null)return toast('Mark that line in Review.');if(page!=='analysis'){page='analysis';render()}await seek(r.splits[n]);$('#player').scrollIntoView({block:'nearest'});break}
 case 'loop':loop=!loop;loopStart=loopEnd=null;if(loop&&selected)[loopStart,loopEnd]=stepBounds(selected);$('[data-act=loop]').classList.toggle('lit',loop);toast(loop?'Loop on. Play a selected step.':'Loop off');break
 case 'pose':showPose=!showPose;$('[data-act=pose]').classList.toggle('lit',showPose);sync();break
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else if($('#player').requestFullscreen)await $('#player').requestFullscreen();else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen();else toast('Full screen is unavailable on this device.');break
 case 'prior':showPrior=!showPrior;refresh();break
 case 'table':case 'bars':stepMode=k;refresh();break
 case 'review':pause();if(document.fullscreenElement)await document.exitFullscreen();review=!review;angle=[];tool='';render();break
 case 'mark':mark(n);break
 case 'touch':touch(v);break
 case 'off':toeOff();break
 case 'undo':undo();break
 case 'gates':case 'angle':startTool(k);break
 case 'pickyd':modal.close();await chooseStep(n);tool='pos:'+n;drawOverlay();toast('Tap the same hip point at each landing.');break
 case 'editstep':editStep(n);break
 case 'removestep':modal.close();change(()=>r.steps.splice(n-1,1));break
 case 'clearline':modal.close();change(()=>{if(!n)r.start=null;else delete r.splits[n]});break
 case 'clearangle':modal.close();change(()=>r.angles.splice(n,1));break
 case 'marks':marks();break
 case 'scan':await scan();break
 case 'importPose':form('Import local pose analysis',`<p>Use the original clip with the optional Python helper. The source file, start and frame rates must match.</p><label>Review JSON<input type="file" name="json" accept=".json" required></label>`,'Preview proposals',async d=>{await readPose(d.json);return false});break
 case 'refs':refs();break
 case 'link':linkForm();break
 case 'unlink':unlinkRun();break
 case 'finish':finish();break
 case 'feedback':r.feedback=$('#feedback').value.trim();save();toast('Coach feedback saved.');break
 case 'export':show('Export results',`<p>${esc(ath.name)} · ${r.distance} yd · ${dateText(r.date)} · ${r.status}</p>
 ${wide('file:print','Print or save PDF report','report')}${r.steps.length?wide('file:csv','Step data · CSV','analysis'):''}${!family?wide('file:json','Analysis & marks · JSON','export'):''}
 ${ath.share&&r.status==='reviewed'&&!r.approx?wide('file:share','Results only · no name or video','lock'):''}
 <p class="sub">Exports never include the video. Keep reports and data private. The results-only option requires family opt-in.</p>`);break
 case 'file':exportData(v);break
 case 'retry':if(r)await openRun(r,ath);break
 case 'delete':ask('Delete this sprint?','This permanently removes the sprint, its video, timing marks and feedback. It cannot be undone.',async()=>{
  const a=ath,gone=r
  await repo.requestDeletion(gone.id)
  db.runs=db.runs.filter(y=>y!==gone)
  r=null
  const next=runsFor(a).at(-1)
  if(next)await openRun(next,a)
  else render()
  toast('Sprint deleted.')
 },'Delete sprint and video');break
 }
}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('[data-act]')
 if(el){act(el.dataset.act).catch(e=>toast(e.message));return}
 if(ev.target.closest('#drawing'))return onFrameClick(ev)
 if(ev.target.closest('#chart'))nearestPoint(ev,true)
})
function nearestPoint(ev,click=false){
 const svg=$('#chart'),box=svg.getBoundingClientRect(),x=(ev.clientX-box.x)/box.width*518
 const nearest=$$('.point').sort((a,b)=>Math.abs(x-a.cx.baseVal.value)-Math.abs(x-b.cx.baseVal.value))[0]
 if(nearest)click?act(nearest.dataset.act):focusPoint(nearest)
}
document.addEventListener('pointermove',ev=>{if(ev.target.closest('#chart')){moving=true;nearestPoint(ev)}else if(moving){moving=false;sync(true)}})
document.addEventListener('input',ev=>{
 const t=ev.target
 if(t.id==='seek')seek(+t.value)
 if(t.id==='search')$('#roster').innerHTML=people(t.value)
})
document.addEventListener('change',ev=>{
 const t=ev.target
 if(t.id==='speed'){rate=+t.value;if(playing){baseFrame=frame;baseTime=performance.now();video.playbackRate=rate}}
 if(t.id==='measure'){chartMode=t.value;refresh()}
 if(t.id==='rangeSel'){range=+t.value;refresh();if(range&&r.splits[range]!=null)seek(r.splits[range])}
 if(t.id==='currentF'&&t.value!==''){seek(+t.value);t.value=frame}
})
document.addEventListener('keydown',ev=>{
 if(ev.target.id==='currentF'&&ev.key==='Enter'){ev.preventDefault();seek(+ev.target.value);ev.target.blur();return}
 if(modal.open||ev.target.matches('input,textarea,select')||ev.altKey||ev.ctrlKey||ev.metaKey)return
 if(ev.key==='Enter'&&ev.target.matches('tr[data-act]')){ev.target.click();return}
 if(page!=='analysis'||!r)return
 if(ev.key==='Escape'){tool='';angle=[];drawOverlay();return}
 const which={'ArrowLeft':'prev','ArrowRight':'next',' ':'play',...(review?{l:'touch:L',r:'touch:R',t:'off'}:{})}[ev.key]
 if(which){if(ev.key===' '&&ev.target.matches('button')&&ev.target.matches(':focus-visible')&&ev.target.dataset.act!=='play')return;ev.preventDefault();act(which).catch(e=>toast(e.message))}
})
window.addEventListener('resize',drawOverlay)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
window.addEventListener('pagehide',pause)
// Entry point. Shows the sign-in notice, or the athlete chosen from the URL, after the roster check in server.js.
startWorkspace().catch(error=>{
 $('#app').innerHTML=`<section class="panel empty"><h2>Sprint Lab could not open</h2><p>${esc(error.message||'Please try again in a moment.')}</p></section>`
})
