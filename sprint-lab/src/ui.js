'use strict'
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)]
const E=SprintEngine, M=SprintMedia, modal=$('#modal')
const iconPaths={
 analysis:'M3 3v17h18M6 14l4-5 4 3 6-8',
 people:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M9 10a4 4 0 1 0 0-8 4 4 0 1 0 0 8M17 3a4 4 0 0 1 0 7m1 5a5 5 0 0 1 4 5v1',
 progress:'M3 17l7-7 4 4 7-8m-6 0h6v6',
 goal:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 6-6m-1 1V4l3-3v3h3l-3 3z',
 help:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9.1 9a3 3 0 0 1 5.8 1c-.5 1.7-2.9 2-2.9 4m0 3h.01',
 plus:'M12 4v16M4 12h16',down:'m6 9 6 6 6-6',close:'M6 6l12 12M18 6 6 18',
 export:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',cal:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
 timer:'M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM10 2h4m-2 0v3m0 9 3-4m3-2 2-2',
 gauge:'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6M6 12l1 .5M9 8l.5 1m3-2v1',
 contact:'M3 21h18M3 15c2-2 3-7 3-10l4-1c0 4 4.5 8 9 8 1.6 0 2 1.5 2 3v2H3zM5 11l4 3h12M11 9l2-2m1 4 2-2',
 air:'M2 12h16a3 3 0 1 0-3-3M4 8h5a2.5 2.5 0 1 0-2.5-2.5M5 16h9a3 3 0 1 1-3 3',
 play:'M6 4l13 8L6 20z',pause:'M7 5v14h3V5zm7 0v14h3V5z',prev:'M5 5v14m14-14L9 12l10 7z',next:'M19 5v14M5 5l10 7-10 7z',
 expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',pose:'M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM4 8l8 2 8-2m-8 2v4l-5 7m5-7 5 7',
 flag:'M5 22V4c5-4 9 4 15 0v11c-6 4-10-4-15 0',
 check:'m4 12 5 5L20 6',more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
 edit:'M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4',bin:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',film:'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4',
 angle:'M16 3 3 20h18m-8 0a10 10 0 0 0-4-8',loop:'M20 8a9 9 0 0 0-15-3L3 8m0-5v5h5M4 16a9 9 0 0 0 15 3l2-3m0 5v-5h-5',
 report:'M5 2h9l5 5v15H5zM14 2v6h5m-10 4h6m-6 5h6',scan:'M3 7V3h4m10 0h4v4M3 17v4h4m10 0h4v-4M2 12h20M12 7v10',back:'M20 12H4m7 7-7-7 7-7',
 info:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM12 11v5m0-9v.1'
}
const ic=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-width="${name==='more'?4:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[name]}"/></svg>`
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const fmt=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—'
const signed=(n,d=2)=>Number.isFinite(n)?(n>0?'+':'')+fmt(n,d):'—'
const dateText=(d,year=true)=>new Date(d+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined})
const today=()=>new Date(Date.now()-60000*new Date().getTimezoneOffset()).toISOString().slice(0,10)
const btn=(act,label,icon='',cl='',title='')=>`<button type="button" class="${cl}" data-act="${esc(act)}" ${title?`aria-label="${esc(title)}" title="${esc(title)}"`:''}>${icon?ic(icon):''}${label}</button>`
const ib=(a,i,t,c='')=>btn(a,'',i,'square '+c,t)
const opt=(value,text,selected=false)=>`<option value="${esc(value)}" ${selected?'selected':''}>${esc(text)}</option>`
// The athlete list and sprint records come from the signed-in server session (server.js). Nothing is stored in this browser.
let db={athletes:[],runs:[]}
let r=null,ath=null
let page='analysis',family=false,frame=0,selected=0,playing=false,rate=.25,showPose=true,showPrior=true,chartMode='speed',range=0,stepMode='bars',review=false,loop=false,zoom=1,angle=[],tool='',gates=[],videoURL='',currentBlob=null,mediaInfo={},moving=false,manualScrub=false,controller=null,loadToken=0,noticeTimer,compareId='',until=null
let importedPose=null
const video=document.createElement('video')
video.muted=true;video.playsInline=true;video.preload='auto'
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('on');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#toast').classList.remove('on'),4300)}
const byDate=(a,b)=>a.date.localeCompare(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||''))
const runsFor=(a=ath)=>db.runs.filter(x=>x.athleteId===a.id&&(!family||x.status==='reviewed')).sort(byDate)
const runHistory=()=>runsFor().filter(x=>x.status==='reviewed'&&!x.approx&&x.distance===r.distance)
const previous=()=>r.approx?null:runHistory().find(x=>x.id===compareId&&x.id!==r.id)||runHistory().filter(x=>byDate(x,r)<0).at(-1)
const avatar=a=>`<span class="avatar">${esc(a.name.trim().split(/\s+/).slice(0,2).map(t=>t[0]).join('').toUpperCase())}</span>`
const logo=`<span class="brand"><svg width="39" height="31" viewBox="0 0 44 32" aria-hidden="true"><path fill="currentColor" d="M2 12 10 1h33l-7 10H15l-2 3h21L22 31H0l7-10h12l2-3H0l4-6Z"/></svg>Superb<span>Athletes</span></span>`
function top(){
 $('#top').innerHTML=btn('go:analysis',logo,'','bare home')+`<nav>${[['analysis','Analysis','analysis'],['athletes','Athletes','people'],['progress','Progress','progress'],['coach','Coaching','goal']].filter(x=>!family||x[0]!=='athletes').map(([k,t,i])=>btn('go:'+k,t,i,'bare '+(page===k?'active':''))).join('')}</nav><div class="group right">${ib('help','help','How to use Sprint Lab','bare')}${family?'':btn('new','New sprint','plus','primary')}</div>`
 $('#footer').innerHTML=`<span>${ic('lock',15)} ${family?'Family view · read only':'Coach workspace · private'}</span><span id="savestate" class="sub" aria-live="polite">${saveLabel()}</span>${btn('help','Filming & timing guide','','bare')}`
}
function head(){
 return `<div class="session"><div class="group who">${btn(family?'profile':'choose',avatar(ath)+`<span class="name">${esc(ath.name)}</span>`+(family?'':ic('down',17)),'','bare')}${r&&r.status!=='reviewed'?'<span class="badge orange">Draft</span>':''}</div><div class="group tools">${r?btn('sessions',`${r.distance} yd sprint <i></i> ${dateText(r.date)} ${ic('down',16)}`,'cal')+btn('export','Export','export'):''}${ib('menu','more','More options')}</div></div>`
}
function render(){
 top()
 if(page==='athletes'){ $('#app').innerHTML=roster();return}
 if(!ath){$('#app').innerHTML=`<section class="panel empty"><h2>${family?'No athlete linked':'No athletes yet'}</h2><p>${family?'This account has no athlete with Sprint Lab access yet. Ask your coach to link it.':'Athlete profiles are created in the Superb Athletes app. They will appear here.'}</p></section>`;return}
 if(!r){$('#app').innerHTML=head()+`<section class="panel empty"><h2>No sprints yet</h2><p>${family?'Reviewed sprints appear here after a coach finishes the review.':'Upload a clip to begin frame review.'}</p>${family?'':btn('new','New sprint','plus','primary')}</section>`;return}
 const a=E.analyze(r), p=previous(),b=p&&E.analyze(p)
 $('#app').innerHTML=head()+(r.approx?'<p class="callout warn">Estimated course · Distance and speed are approximate. This run stays out of personal bests and goal progress.</p>':'')+(page==='analysis'?dashboard(a,b):page==='progress'?progress(a):coaching(a))
 if(page==='analysis'){
  if($('#screen')){$('#screen').prepend(video);video.hidden=!currentBlob}
  sync(true); drawOverlay()
 }
}
function metrics(a,b){
 const cards=[['timer',r.distance+' yd time','time','s',2],['gauge','Fastest 10 yd','peakMph','mph',2],['contact','Avg. ground contact','contactMs','ms',0],['air','Avg. flight time','flightMs','ms',0]]
 return `<div class="metrics">${cards.map(([icon,title,k,u,d])=>{
  const value=a[k],diff=value!=null&&b?.[k]!=null?+(value-b[k]).toFixed(d):null
  const better=k==='time'?diff<0:k==='peakMph'?diff>0:false
  const data=runHistory().filter(x=>byDate(x,r)<=0).slice(-8).map(x=>E.analyze(x)[k]).filter(Number.isFinite)
  return `<section class="panel metric"><div class="label">${ic(icon,19)}${title}</div><div class="num">${fmt(value,d)} <small>${u}</small></div>${spark(data,k)}<div class="delta">${diff==null?'No comparison':`<b class="${better?'green':k==='time'||k==='peakMph'?'orange':''}">${diff>0?'↑':diff<0?'↓':'='} ${fmt(Math.abs(diff),d)} ${u}</b> vs ${compareId?'selected':'previous'}`}</div></section>`
 }).join('')}</div>`
}
function spark(values,k){
 if(values.length<2)return ''
 const min=Math.min(...values),span=Math.max(...values)-min||1
 const path=values.map((x,i)=>`${i?'L':'M'}${i*86/(values.length-1)},${29-(x-min)/span*23}`).join(' ')
 return `<svg class="spark" viewBox="-2 0 92 36" aria-label="Recent trend"><defs><linearGradient id="s${k}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".25"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${path}L86 36H0Z" fill="url(#s${k})"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`
}
function dashboard(a,b){
 return `${review?'':metrics(a,b)}<div class="workspace ${review?'reviewing':''}">${player()}${review?editor(a):graph(a,b)}</div>
 ${review?'':stepSection(a)}${stepChart(a)}
 <div class="grid2">${details(a)}${review?stepSection(a):insight(a)}</div>${accuracy(a)}`
}
function player(){
 return `<section class="panel player" id="player"><div class="stage"><div id="screen" style="aspect-ratio:${(video.videoWidth||16)+'/'+(video.videoHeight||9)}">
 ${currentBlob?'':`<div class="missing">${ic('film',34)}<p>${family?'The reviewed video is loading or not available right now.':'The video is loading or not available right now.'}</p>${btn('retry','Try again','film','small')}</div>`}
 <svg id="drawing" class="draw"></svg></div>
 <div class="floating"><span class="caps"><em></em>${fmt(r.fps,r.fps%1?2:0)} FPS</span><div class="group">${importedPose?btn('pose','Pose','pose','chip '+(showPose?'lit':'')):currentBlob&&!family?ib('angle','angle','Measure an angle','chip'):''}${ib('full','expand','Full screen','chip')}</div></div>
 <div class="stage-bottom"><span id="stepTag"></span><span class="sim">${importedPose?'Estimated pose':''}</span></div></div>
 <div class="transport"><div class="scrub"><input aria-label="Video frame" type="range" min="0" max="${r.frames-1}" step="1" id="seek" value="${frame}"><div class="ticks">${r.steps.map(s=>`<i style="left:${100*s.contact/(r.frames-1)}%"></i>`).join('')}</div></div>
 <div class="group controls">${ib('prev','prev','Previous frame (left arrow)','bare')}${ib('play','play','Play or pause (space)','round')}${ib('next','next','Next frame (right arrow)','bare')}<span class="time" id="time"></span><div class="group right">${ib('loop','loop','Loop selected step','bare '+(loop?'lit':''))}<select aria-label="Playback speed" id="speed">${[.1,.25,.5,1,2].map(n=>opt(n,n+'×',n===rate)).join('')}</select>${family?'':btn('review',review?'Analysis':'Review',review?'analysis':'edit','small')}</div></div></div></section>`
}
function points(a){
 if(!a)return []
 if(chartMode==='contact'||chartMode==='flight')return a.steps.filter(s=>s.yd!=null&&s[chartMode+'Ms']!=null).map(s=>[s.yd,s[chartMode+'Ms'],s.index])
 const p=a.steps.filter(s=>s.mph!=null).map(s=>[s.yd,s.mph,s.index])
 if(!p.length&&a.avgMph&&a.splits.every(s=>s.mph==null))return [[0,a.avgMph,0,a.distance],[a.distance,a.avgMph,0,a.distance]];if(!p.length||a.stepLengthEstimated)return a.splits.filter(s=>s.mph!=null).flatMap(s=>[[s.yd-10,s.mph,0,s.yd],[s.yd,s.mph,0,s.yd]])
 const first=a.steps[0]
 if(first.yd>0&&first.time>0)p.unshift([first.yd,first.yd/first.time*3600/1760,first.index])
 return p
}
function graph(a,b){
 const end=range||r.distance,start=range?end-10:0
 const pts=x=>points(x).filter(p=>p[0]>=start&&p[0]<=end)
 const data=pts(a),other=showPrior?pts(b):[],unit=chartMode==='speed'?'mph':'ms'
 const max=Math.max(...data.concat(other).map(p=>p[1]),1),step=unit==='mph'?Math.ceil(max/25)*5:Math.ceil(max/50)*10
 const x=v=>44+(v-start)/(end-start)*446,y=v=>205-v/(5*step)*176
 const path=p=>p.map(([v,h],i)=>`${i?'L':'M'}${x(v)} ${y(h)}`).join(' ')
 const count=range||r.distance===10?5:r.distance/5
 const labels=Array.from({length:count+1},(_,i)=>start+(end-start)*i/count)
 const est=chartMode==='speed'&&(a.stepLengthEstimated||!a.steps.some(s=>s.mph!=null))
 return `<section class="panel graph"><div class="panelhead"><h2>${chartMode==='speed'?'Speed profile':chartMode==='flight'?'Flight time':'Ground contact'}</h2><select aria-label="Distance range" id="rangeSel">${opt(0,'Full sprint',!range)}${a.splits.map(s=>opt(s.yd,`${s.yd-10}–${s.yd} yd`,s.yd===range)).join('')}</select></div>
 <div class="legend"><span><i></i>${est?(r.approx?'Estimated avg.':'10 yd averages'):'This sprint'}</span>${b?btn('prior',`<i></i> ${compareId?'Comparison':'Previous sprint'}`,'','bare prior '+(showPrior?'':'dim')):''}<select id="measure" aria-label="Graph metric">${['speed','contact','flight'].map((v,i)=>opt(v,['Speed','Contact','Flight'][i],v===chartMode)).join('')}</select></div>
 <div class="plot">${data.length?`<svg id="chart" viewBox="0 0 518 246" role="img" aria-label="${chartMode} by distance in yards">
 <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#86df27" stop-opacity=".36"/><stop offset="1" stop-color="#86df27" stop-opacity="0"/></linearGradient></defs>
 ${[0,1,2,3,4,5].map(i=>`<path d="M44 ${y(i*step)}H490" stroke="#2d4052" stroke-dasharray="4 4"/><text x="30" y="${y(i*step)+4}" text-anchor="end">${i*step}</text>`).join('')}
 ${labels.map(n=>`<text text-anchor="middle" x="${x(n)}" y="228">${n}</text>`).join('')}<text x="508" y="228">yd</text><text x="10" y="12">${unit}</text>
 <path d="${path(data)}L${x(data.at(-1)[0])} 205 H${x(data[0][0])}Z" fill="url(#fill)"/>
 <path d="${path(other)}" stroke="#a2a7b3" stroke-dasharray="6 5" fill="none" stroke-width="2.1"/>
 <path class="trace" d="${path(data)}" pathLength="1" stroke="#91e333" fill="none" stroke-width="3.2" stroke-linejoin="round"/>
 ${data.map(([d,v,index,line])=>`<circle class="point" cx="${x(d)}" cy="${y(v)}" r="3.7" stroke="#a9f753" stroke-width="2" fill="#0d1d2e" data-step="${index}" data-act="${index?'step:'+index:'split:'+line}" data-value="${fmt(v,unit==='mph'?2:0)} ${unit}" data-yard="${d}"/>`).join('')}<g id="focus" pointer-events="none"></g></svg>`:`<div class="empty">${ic('analysis',32)}<p>${chartMode==='speed'?'Mark two consecutive lines to chart speed.':'Mark footfalls, toe-offs and distances to plot timing.'}</p></div>`}</div>
 <div class="splitblock"><div class="panelhead"><h3>Split times</h3><span class="sub">Cumulative</span></div><div class="splits">${a.splits.map(s=>`<button data-act="split:${s.yd}" class="bare" title="Go to ${s.yd} yards"><span>${s.yd} yd</span><strong>${fmt(s.time)}<small> s</small></strong></button>`).join('')}</div></div></section>`
}
function focusPoint(c){
 const g=$('#focus');if(!g)return
 if(!c){g.innerHTML='';return}
 const x=+c.getAttribute('cx'),y=+c.getAttribute('cy'),t=Math.max(1,y-47),l=Math.max(37,Math.min(410,x-47))
 g.innerHTML=`<path d="M${x} ${y}V205" stroke="#91e333" stroke-width="1.6" stroke-dasharray="4 4"/><circle cx="${x}" cy="${y}" r="12" fill="#91e333" opacity=".22"/><circle cx="${x}" cy="${y}" r="5.8" fill="#98e943" stroke="white" stroke-width="2.4"/><rect x="${l}" y="${t}" width="94" height="29" rx="7" fill="#91e333"/><text style="fill:#0b1828;font-size:14px;font-weight:700" x="${l+47}" y="${t+19}" text-anchor="middle">${c.dataset.value}</text>`
}

const table=(headers,rows)=>`<div class="scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
const row=(cells,act='',cl='')=>`<tr class="${cl}" ${act?`data-act="${act}" tabindex="0" role="button"`:''}>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`
function stepSection(a){
 const max=Math.max(1,...a.steps.map(s=>(s.contactMs||0)+(s.flightMs||0)))
 return `<section class="panel pad steps"><div class="panelhead"><h2>Step breakdown <small>${a.stepCount} steps</small></h2><div class="group">${!review&&stepMode==='bars'?'<span class="key"><i></i>Ground contact <i></i>Flight time</span>':''}${review?'':`<div class="switch">${btn('bars','Chart','','bare '+(stepMode==='bars'?'sel':''))}${btn('table','Table','','bare '+(stepMode==='table'?'sel':''))}</div>`}</div></div>
 ${!a.steps.length?`<p>Use Review to mark each landing and toe-off. Select any step here to replay it.</p>`:stepMode==='table'||review?table(['Step','Foot','Time (s)','Yards','Speed (mph)','Ground (ms)','Flight (ms)','Length (yd)','Contact','Toe-off',...(review?['Edit']:[])],a.steps.map(s=>row([s.index,s.foot,fmt(s.time,3),(s.positionEstimated?'~':'')+fmt(s.yd),(s.estimated?'~':'')+fmt(s.mph),fmt(s.contactMs,0),fmt(s.flightMs,0),(s.estimated?'~':'')+fmt(s.lengthYd),s.contact,s.off??'—',...(review?[ib('editstep:'+s.index,'edit','Edit step '+s.index,'bare')]:[])],'step:'+s.index,'step-row'))):`<div class="bar-scroll"><div class="bars">${a.steps.map(s=>`<button data-act="step:${s.index}" class="bare column" aria-label="Step ${s.index}, ${s.foot} foot. Replay step"><span class="tower"><i style="height:${(s.flightMs||0)*100/max}%"></i><i style="height:${(s.contactMs||0)*100/max}%"></i></span>${s.index}</button>`).join('')}</div></div>`}
 ${a.steps.length?`<div id="stepDetail" class="panelhead"></div>`:''}${a.stepLengthEstimated?'<p class="sub">~ denotes an estimate from split times assuming constant speed between lines. Add positions to measure changes within a split.</p>':''}</section>`
}
// Coach-only comparison with the 40 yd step chart. Never shown to families. Not a goal, score or ranking.
function stepChart(a){
 if(family||review||r.distance!==40||r.approx)return ''
 const head=`<div class="panelhead"><h2>Step positions vs 40 yd chart <small>Coach only</small></h2></div>`
 if(a.time==null)return `<section class="panel pad">${head}<p>Mark the start and finish to choose the chart row for this sprint.</p></section>`
 const cmp=SprintStepChart.compare(a.steps,a.time,a.distance)
 if(!cmp)return `<section class="panel pad">${head}<p>Video 40 yd time ${fmt(a.time)} s is outside the chart's 4.3–5.0 s range, so no row applies.</p></section>`
 const feet=inches=>inches==null?'Not marked':Math.floor(inches/12)+"'"+(inches%12)+'"'
 const diff=n=>n==null?'—':(n>0?'+':n<0?'−':'')+Math.abs(n)+' in'
 return `<section class="panel pad">${head}
 <p>Video 40 yd time ${fmt(a.time)} s uses the ${cmp.label} row. ${cmp.marked?`${cmp.marked} of ${cmp.of} positions marked.`:'Mark positions for steps 1–7 in Review to compare.'}</p>
 ${table(['Step','Your mark','Chart','Difference'],cmp.marks.map(m=>row([m.step,feet(m.mine),feet(m.reference),diff(m.difference)])))}
 <p class="sub">Difference is your mark minus the chart. Negative means less distance than the chart at that step. Reference only: not a goal, and not part of scores or results.</p>
 <p class="sub">Source: 40 yd step chart entered into the app; the original publisher is not recorded. Uncertainty: each mark is placed by hand from the clip, and the app cannot check how positions were collected.${a.referenceError==null?'':` Finish error ${signed(a.referenceError,3)} s against ${esc(r.refType||'reference')} time.`}</p></section>`
}
function details(a){
 return `<section class="panel pad"><div class="panelhead"><h2>Sprint metrics</h2>${ib('help','info','About these metrics','bare')}</div>
 <div class="stats">${[['Average speed',fmt(a.avgMph),'mph'],['Fastest step',fmt(a.peakStepMph),'mph'],['Step rate',fmt(a.cadence),'steps/s'],['Mean step length',(a.stepLengthEstimated?'~':'')+fmt(a.stepLengthYd),'yd'],['Left contact',fmt(a.leftMs,0),'ms'],['Right contact',fmt(a.rightMs,0),'ms']].map(([t,v,u])=>`<div><span>${t}</span><strong>${v} <small>${u}</small></strong></div>`).join('')}</div>
 ${table(['Line','Elapsed','Last 10 yd','Avg. mph','Error'],a.splits.map(s=>row([s.yd+' yd',fmt(s.time,3),fmt(s.segment,3),fmt(s.mph),signed(s.error,3)],'split:'+s.yd)))}</section>`
}
function accuracy(a){
 return `<section class="panel pad note"><div class="panelhead"><h2>${ic('info')} Timing & accuracy</h2>${!family?btn('refs','Timing setup','timer','small'):''}</div>
 <p>${r.status==='reviewed'?`Reviewed by ${esc(reviewerLabel(r))}${r.reviewedAt?' on '+dateText(r.reviewedAt.slice(0,10)):''}.`:'Draft. Review all marks before sharing.'} ${esc(r.method||'Manual frames')}. ${fmt(a.frameMs)} ms per capture frame. ${a.referenceError==null?'No finish reference.':`Finish error ${signed(a.referenceError,3)} s against ${esc(r.refType||'reference')} time.`} Split errors are video minus reference, in seconds. Foot timing and position accuracy are unverified. Speeds are interval averages.</p>
 ${r.warnings?.length?`<p class="warn">${esc(r.warnings.join(' '))}</p>`:''}${a.issues.length?`<p class="warn">${esc(a.issues.join(' '))}</p>`:''}
 ${!family&&r.notes?`<p>Staff notes · ${esc(r.notes)}</p>`:''}${r.angles?.length?`<div class="group flow">${r.angles.map(o=>btn('jump:'+o.frame,`${fmt(o.deg,1)}° · F${o.frame}`,'angle','small')).join('')}</div>`:''}</section>`
}
const goals=()=>r.approx?{progress:0,stages:[],note:'Estimates do not count toward goals.'}:E.goals(r,runHistory(),ath.goals)
function tips(){
 if(r.approx)return [{title:'Repeat on a measured course',detail:'Estimated distances cannot establish a record. Place two measured cones and repeat with the same start cue.'}]
 const items=E.coach(r,runHistory(),ath.goals)
 const a=E.analyze(r)
 if(!a.time)return items
 const b=previous(),last=b&&E.analyze(b)
 const first=a.splits[0]
 const priority=r.distance===10||(last?.splits[0]?.time&&first.time-last.splits[0].time>.025)
 const drill=priority?['Start practice','Use a staggered start. Push the turf back and let the opposite arm drive forward. Compare the first 10 yd using the same cue.']:
 a.archetype==='Early peak'?['Run through the line','Set a target beyond the finish where there is room to slow down. Stay tall and relaxed. Compare the final 10 yd with this run.']:
 ['Build-up drill','Ease into an upright run. Let the hands stay loose and the arms swing forward and back. Watch the final two landings for a smooth rhythm.']
 items.splice(1,0,{title:drill[0],detail:drill[1]+(ath.minor?' Keep it playful, use one cue and give full recovery between efforts.':' Rest fully between efforts and stop if form deteriorates.')})
 if(a.leftMs&&a.rightMs&&a.contactCount>=6&&Math.abs(a.leftMs-a.rightMs)>2*a.frameMs)items.splice(1,0,{title:'Compare both sides',detail:'Mean landing times differ by '+fmt(Math.abs(a.leftMs-a.rightMs),0)+' ms. Review paired contacts for hidden shoes or missing frames before drawing conclusions.'})
 return items
}
function insight(a){
 const g=goals(),t=tips()[0]
 return `<section class="panel pad insight"><div class="panelhead"><h2>${ic('goal',22)} Coaching focus</h2>${btn('go:coach','View plan','','small')}</div><p class="eyebrow">Sprint archetype</p><h2 class="big">${a.archetype}</h2><p>${a.profileReason}</p>
 <div class="goal"><div class="panelhead"><strong>${r.distance} yd goal · ${fmt(g.nextTarget)} s</strong><span>${g.met?'Goal reached':g.progress+'%'}</span></div><progress value="${g.progress}" max="100"></progress></div>
 <h3>${esc(t.title)}</h3><p>${esc(t.detail)}</p></section>`
}
function progress(a){
 const list=runHistory(),times=list.map(x=>E.analyze(x).time).filter(Number.isFinite)
 const max=Math.max(...times),min=Math.min(...times)
 return `<div class="grid2"><section class="panel pad"><h2>${r.distance} yd progress</h2><p>Reviewed runs · lower time is faster</p><div class="timeline">${list.map(x=>{
  const v=E.analyze(x).time
  return `<button data-act="run:${x.id}" class="bare"><b>${fmt(v)}</b><span style="height:${50+(max-v)/(max-min||1)*110}px" class="${v===min?'pb':''}"></span>${dateText(x.date,false)}</button>`
 }).join('')||'<p>Finish one review to start tracking progress.</p>'}</div></section>${insight(a)}</div>
 <section class="panel pad wide"><div class="panelhead"><h2>Run history</h2>${btn('sessions','Select sprint','cal','small')}</div><p>Open a sprint to inspect any step, or compare a prior session on the speed graph.</p>
 ${table(['Date','Distance','Time','Fastest 10 yd','Contact','Flight','Archetype',''],runsFor().reverse().map(x=>{
 const m=E.analyze(x)
 return row([dateText(x.date),x.distance+' yd',fmt(m.time)+' s',fmt(m.peakMph)+' mph',fmt(m.contactMs,0)+' ms',fmt(m.flightMs,0)+' ms',x.status==='draft'?'Draft':x.approx?'Estimate':m.archetype,x.id===r.id?'<span class="orange">Selected</span>':x.distance===r.distance&&x.status==='reviewed'&&!x.approx&&!r.approx?btn('compare:'+x.id,'Compare','','small'):btn('run:'+x.id,'Open','','small')],'run:'+x.id)
 }))}</section>${accuracy(a)}`
}
function coaching(a){
 const g=goals()
 return `<div class="grid2"><section class="panel pad"><div class="panelhead"><h2>${r.distance} yd goal</h2>${family?'':btn('goal','Set goal','goal','small')}</div>
 <div class="stats">${[['Baseline',g.baseline],['Best',g.best],['Next goal',g.nextTarget]].map(([t,v])=>`<div><span>${t}</span><strong>${fmt(v)} <small>s</small></strong></div>`).join('')}</div>
 <progress value="${g.progress}" max="100"></progress><p>${g.note} ${g.remaining>0?fmt(g.remaining,3)+' s to go.':''}</p>
 ${g.stages.map(s=>`<div class="listline">${ic(s.met?'check':'goal')} ${s.label} <b>${fmt(s.time)} s</b></div>`).join('')}
 <p class="sub">Goals use reviewed runs through this date and the selected run. Draft results are provisional.</p></section>
 <section class="panel pad"><h2>${ic('flag')} ${a.archetype}</h2><p>${a.profileReason} This label describes one sprint.</p>${tips().map(t=>`<div class="tip"><h3>${esc(t.title)}</h3><p>${esc(t.detail)}</p></div>`).join('')}</section></div>
 <section class="panel pad wide"><h2>Coach feedback</h2>${family?`<p>${esc(r.feedback||'No feedback yet.')}</p>`:`<textarea id="feedback" placeholder="Add a cue, drill or observation for this athlete…" rows="4" maxlength="2500">${esc(r.feedback)}</textarea>${btn('feedback','Save feedback','check','primary')}`}<p class="sub">Guidance uses timing rules and personal history. A coach should verify form and adapt each cue to the athlete.</p></section>${accuracy(a)}`
}
function roster(){
 return `<div class="session"><h1>Athletes</h1></div><section class="panel pad"><p class="sub">Names, age groups and permissions are maintained in the Superb Athletes app.</p><input type="search" id="search" aria-label="Find an athlete" placeholder="Find an athlete"><div id="roster">${people()}</div></section>`
}
function people(s=''){
 return db.athletes.filter(a=>a.name.toLowerCase().includes(s.toLowerCase())).map(a=>`<div class="person">${btn('ath:'+a.id,avatar(a)+`<span>${esc(a.name)} <small>${runsFor(a).length} sprints</small></span>`,'','bare')}${family?'':ib('profile:'+a.id,'edit','Profile and permissions for '+a.name,'bare')}</div>`).join('')||'<p>No athletes found.</p>'
}
