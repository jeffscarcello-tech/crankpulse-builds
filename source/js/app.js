(function(){
'use strict';
var APP={build:'__BUILD__',label:'__LABEL__',support:'support@shotpulse.app'};
var CP=window.CP;CP.build=APP.build;
var KEY='cp_state';
var st=load();
function load(){try{var s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.v===1)return s}catch(e){}return{v:1,token:null,user:null,theme:'auto',updSeen:null,updTo:null,lastBackup:null}}
function save(){try{if(CP.app&&st.riders)CP.riders.stash()}catch(e){}try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}autoSoon()}
var $=function(s,r){return(r||document).querySelector(s)};
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}

/* ---------- theme: auto follows the phone, night is red-on-black for dark rides ---------- */
function applyTheme(){var t=st.theme;if(t==='auto')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t;document.documentElement.dataset.text=st.text||'';var m=document.querySelector('meta[name=theme-color]');if(m)m.content=t==='light'?'#f3f5ee':t==='night'?'#000000':'#0b0d0a';nudgeSoon()}
applyTheme();

/* iPhone Home Screen app. An icon added before v0.16.1 (status bar black-translucent) keeps starting short: iOS reports the page 20 to
   70 points shorter than the screen and draws nothing below it. Class short colours that strip like the tabs. Nothing is ever laid out
   below innerHeight. An old icon is known by its top inset: with a new one the page starts under the status bar and the inset is 0. */
function topInset(){return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat'))||0}
function oldIcon(){return navigator.standalone===true&&innerHeight>innerWidth&&topInset()>=20}
function homeFit(){var g=screen.height-innerHeight,o=oldIcon(),c=document.getElementById('oldIcon');document.documentElement.classList.toggle('short',o&&g>=20&&g<=70);if(c)c.hidden=!o}
homeFit();addEventListener('resize',homeFit);
/* iOS picks the status bar colour from the bar at the top (see .top and #edge), but may look for it only when the page scrolls, which this
   page never does. So make the page 2 px too tall, scroll it 1 px and put it back. #app is fixed, so nothing is seen to move. */
var fingers=0,nudging=false;
['touchstart','touchend','touchcancel'].forEach(function(n){document.addEventListener(n,function(e){fingers=e.touches.length},{capture:true,passive:true})});
function nudge(){
  var d=document.documentElement,f=document.activeElement;
  if(nudging||fingers||document.hidden||navigator.standalone!==true||innerHeight<=innerWidth||(f&&/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName))||CP.ride.state().swiping)return;
  nudging=true;d.style.height=Math.max(innerHeight,d.offsetHeight)+2+'px';scrollTo(0,1);
  requestAnimationFrame(function(){scrollTo(0,0);d.style.height='';nudging=false})}
function nudgeSoon(){homeFit();setTimeout(nudge,60);setTimeout(nudge,400)}
addEventListener('pageshow',nudgeSoon);
document.addEventListener('visibilitychange',function(){fingers=0;if(!document.hidden)nudgeSoon()});
/* a screen with the other kind of bar (a ride starts or ends, signing in or out) */
(function(){var a=document.getElementById('app'),had=null;new MutationObserver(function(){var t=!!a.querySelector('.top');if(t!==had){had=t;nudgeSoon()}}).observe(a,{childList:true})})();

/* ---------- small helpers ---------- */
var toastT;function toast(m,ms){var t=$('#toast');t.textContent=m;t.classList.toggle('top',$('#sheet').style.display==='flex');t.style.display='block';clearTimeout(toastT);toastT=setTimeout(function(){t.style.display='none'},ms||2600)}
/* shrink big numbers and long names to fit their box instead of wrapping or clipping */
function fit(el,min){if(!el)return;el.style.fontSize='';var fs=parseFloat(getComputedStyle(el).fontSize),m=min||10;while(el.scrollWidth>el.clientWidth+1&&fs>m){fs-=1;el.style.fontSize=fs+'px'}}
function api(path,opt){opt=opt||{};var h={'Content-Type':'application/json'};if(st.token)h.Authorization='Bearer '+st.token;
  return fetch(path,{method:opt.method||'GET',headers:h,body:opt.body,cache:'no-store'}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){j._status=r.status;return j})})}
function device(){var u=navigator.userAgent;var d=/iPhone/.test(u)?'iPhone':/iPad/.test(u)?'iPad':/Android/.test(u)?'Android':'Browser';return d}
function sheet(html){var s=$('#sheet'),b=$('#sheetBody');b.innerHTML=html;s.style.display='flex';b.scrollTop=0;$('#toast').classList.add('top');
  $('#shX').hidden=!!b.querySelector('.crs,[data-nox]');   /* the crash countdown has no ✕: it must be answered */
  sheetVals=vals()}
/* ✕ in the corner: get out quickly and keep what you changed. It presses the sheet's own finishing button, so its checks and saving run:
   Keep riding on the Stop sheet; Save when a box was changed (or when the sheet has no boxes, so toggles are kept); otherwise
   Done, Close or OK; and if there is none of those it just closes. It never presses Create, Send, Delete or Cancel. */
var sheetVals='';
function vals(){return [].map.call(document.querySelectorAll('#sheetBody input,#sheetBody select,#sheetBody textarea'),function(e){return e.type==='checkbox'||e.type==='radio'?String(e.checked):e.value}).join('\u0001')}
function sheetX(){var b=$('#sheetBody'),btns=[].filter.call(b.querySelectorAll('button'),function(x){return x.offsetParent&&!x.disabled}),lab=function(x){return (x.textContent||'').trim()},
    find=function(re,pri){return btns.filter(function(x){return re.test(lab(x))&&(!pri||x.classList.contains('pri'))})[0]};
  var keep=find(/^Keep riding$/);if(keep)return keep.click();
  var boxes=b.querySelectorAll('input,select,textarea').length,save=find(/^Save\b/,true);
  if(save&&(!boxes||vals()!==sheetVals))return save.click();
  var done=find(/^(Done|Close|OK|Got it)$/);if(done)return done.click();
  closeSheet()}
function closeSheet(){$('#sheet').style.display='none'}
$('#sheet').addEventListener('click',function(e){if(e.target.id==='sheet')closeSheet()});
$('#shX').onclick=sheetX;

function choose(title,opts,cur,cb){sheet('<h3>'+esc(title)+'</h3><div class="list">'+opts.map(function(o){return '<button class="item" data-v="'+esc(o[0])+'"><span class="l"><b>'+esc(o[1])+'</b></span><span class="r">'+(o[0]===cur?'✓':'')+'</span></button>'}).join('')+'</div><p></p><button class="btn" id="chNo">Cancel</button>');
  $('#chNo').onclick=closeSheet;[].forEach.call(document.querySelectorAll('#sheetBody .item'),function(b){b.onclick=function(){closeSheet();cb(b.dataset.v)}})}

/* ---------- views ---------- */
var view='ride';
var ICON={hist:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12,7 12,12 15.5,14"/></svg>',prog:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/></svg>',home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="5,13 9,13 11,8 14,17 16,12 19,12"/></svg>',team:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/></svg>',set:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>'};
function render(){
  var app=$('#app');
  /* keep your place: after closing a pop-up or changing a setting the same page is drawn again, so go back to where you were.
     A different page (another tab, a ride opened from the list) starts at the top. */
  var om=$('#main'),keep=om&&render._v===view+(view==='settings'?SG:'')?{s:om.scrollTop,head:om.textContent.slice(0,60)}:null;
  if(!st.token){CP.ride.unmount();app.innerHTML=signInHtml();bindSignIn();return}
  CP.history.cleanup();
  if(CP.ride.active()){CP.ride.mount(app);return}
  CP.ride.unmount();if(view!=='ride')CP.ride.leave();
  var body=view==='settings'?settingsHtml():view==='history'?'<div id="hist"></div>':view==='progress'?CP.progress.html():view==='teams'?CP.teams.html():view==='routes'?CP.routes.html():view==='help'?CP.help.html():view==='profile'?CP.profile.html():CP.ride.idleHtml();
  app.innerHTML='<div class="top"><img class="tlogo" src="/icon.svg?v='+APP.build+'" alt=""><h1>Crank<b>Pulse</b></h1>'+(view==='help'?'':'<button class="thelp" id="tHelp" aria-label="Help">?</button>')+CP.riders.chipHtml()+'</div><div class="main" id="main">'+body+'</div>'+
   '<nav class="tabs"><button class="tab" data-v="ride" aria-current="'+(view==='ride'||view==='routes')+'">'+ICON.home+'Ride</button><button class="tab" data-v="history" aria-current="'+(view==='history')+'">'+ICON.hist+'History</button><button class="tab" data-v="progress" aria-current="'+(view==='progress')+'">'+ICON.prog+'Progress</button><button class="tab" data-v="teams" aria-current="'+(view==='teams')+'">'+ICON.team+'Teams</button><button class="tab" data-v="settings" aria-current="'+(view==='settings')+'">'+ICON.set+'Settings</button></nav>';
  [].forEach.call(app.querySelectorAll('.tab'),function(b){b.onclick=function(){if(b.dataset.v==='history'&&view==='history')CP.history.open(null);SG='';sgTop=0;view=b.dataset.v;render()}});
  if(view==='settings')bindSettings();
  if(view==='ride')CP.ride.bindIdle();
  if(view==='history')CP.history.mount($('#hist'));
  if(view==='progress')CP.progress.mount($('#main'));
  if(view==='teams')CP.teams.mount($('#tmBody'));
  if(view==='routes')CP.routes.mount($('#rtBody'));else CP.routes.cleanup();
  if(view==='help')CP.help.mount();
  if(view==='profile')CP.profile.mount();
  if($('#tHelp'))$('#tHelp').onclick=function(){CP.help.open(view)};
  CP.riders.bindChip();
  [].forEach.call(app.querySelectorAll('.big'),function(e){fit(e)});
  render._v=view+(view==='settings'?SG:'');
  var nm=$('#main');
  if(keep&&keep.s&&nm&&nm.textContent.slice(0,60)===keep.head){nm.scrollTop=keep.s;requestAnimationFrame(function(){if(nm.isConnected&&nm.scrollTop<keep.s)nm.scrollTop=keep.s})}
}
function signInHtml(){
  return '<div class="main" style="padding-top:calc(var(--sat) + 12px)"><div class="logo"><img src="/icon.svg?v='+APP.build+'" alt=""><h1>Crank<b>Pulse</b></h1><p>Your family\'s bike computer.</p></div>'+
   '<div class="card" id="siBox"><h2>Sign in</h2><label class="dim" for="siEmail">Email</label><input class="field" id="siEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="you@example.com"><div class="err" id="siErr"></div><button class="btn pri" id="siGo">Email me a code</button>'+CP.passkey.button()+'</div>'+
   CP.family.signInCard()+'<p class="dim" style="text-align:center;font-size:13px">Version '+esc(APP.label)+' ('+esc(APP.build)+')</p></div>';
}
function bindSignIn(){
  CP.family.bindSignIn();
  var email='';
  $('#siGo').onclick=start;
  $('#siEmail').addEventListener('keydown',function(e){if(e.key==='Enter')start()});
  function msg(m){$('#siErr').textContent=m||''}
  function inside(r){return signedIn(r).then(function(){var j=st.joinCode;view=j?'teams':'ride';render();toast('Signed in');quietUpdateCheck();CP.sync.soon(800);if(!j)CP.passkey.offer(r)})}
  CP.passkey.bind(inside,msg);
  function start(){
    email=$('#siEmail').value.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return msg('Enter a valid email address.');
    var b=$('#siGo');if(b.disabled)return;b.disabled=true;msg('');
    api('/api/auth/start',{method:'POST',body:JSON.stringify({email:email})}).then(function(r){b.disabled=false;
      if(r.ok)return codeStep(r.devCode);
      msg(r.error==='slow_down'?'Too many tries. Wait a little and try again.':r.error==='email_not_set_up'?'Email is not set up on this site yet.':r.error==='mail_failed'?'The email could not be sent. Try again.':'Could not start sign-in.');
    }).catch(function(){b.disabled=false;msg('No connection. Sign-in needs signal.')});
  }
  function codeStep(dev){
    $('#siBox').innerHTML='<h2>Enter your code</h2><p class="dim">We emailed a 6-digit code to '+esc(email)+'. It works for 10 minutes.</p>'+(dev?'<p style="color:var(--acc);font-weight:800">Test site: your code is '+esc(dev)+'</p>':'')+
     '<input class="field big" id="siCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" style="text-align:center;letter-spacing:.3em"><div class="err" id="siErr"></div><button class="btn pri" id="siVer">Sign in</button><p></p><button class="btn" id="siBack">Use a different email</button>';
    $('#siVer').onclick=verify;$('#siBack').onclick=function(){render()};
    $('#siCode').addEventListener('input',function(){if(this.value.length===6)verify()});
    $('#siCode').focus();
  }
  function verify(){
    var code=$('#siCode').value.trim();if(!/^\d{6}$/.test(code))return msg('Enter the 6 digits.');
    var b=$('#siVer');if(b.disabled)return;b.disabled=true;msg('');
    api('/api/auth/verify',{method:'POST',body:JSON.stringify({email:email,code:code,device:device()})}).then(function(r){b.disabled=false;
      if(r.ok){inside(r);return}
      msg(r.error==='wrong_code'?'That code is not right. '+r.triesLeft+' tries left.':'That code has expired. Go back and ask for a new one.');
    }).catch(function(){b.disabled=false;msg('No connection.')});
  }
}
/* Settings is a short menu; each part opens on its own page. All parts are on the page (hidden), so every row has its place. */
var SG='',sgTop=0;
function settingsHtml(){
  var u=st.user||{};
  var me=CP.riders.get(CP.riders.cur());
  var parts=[
   ['ride','🚴','Riding','Ride screens, auto-pause, sounds',CP.ride.settingsHtml()],
   ['sens','📡','Sensors','Heart rate, power, speed, radar, gears',CP.coach.sensorsHtml()],
   ['train','💪','Training','FTP, zones, alerts, workouts',CP.coach.trainingHtml()],
   ['safe','🛟','Safety and navigation','Crash detection, contacts, voice, maps',CP.safety.settingsHtml()],
   ['strava','🔗','Strava','Send your rides',CP.strava.settingsHtml()],
   ['look','🎨','Look and text size','Light, dark or night, larger text',
    '<div class="card"><h2>Look</h2><div class="seg" id="themeSeg">'+['auto','light','dark','night'].map(function(t){return '<button data-t="'+t+'" aria-pressed="'+(st.theme===t)+'">'+t[0].toUpperCase()+t.slice(1)+'</button>'}).join('')+'</div><p class="dim" style="font-size:13px">Night is dim red for riding in the dark.</p></div>'+
    '<div class="card"><h2>Text size</h2><div class="seg" id="textSeg">'+[['','Normal'],['l','Large'],['xl','Largest']].map(function(t){return '<button data-tx="'+t[0]+'" aria-pressed="'+((st.text||'')===t[0])+'">'+t[1]+'</button>'}).join('')+'</div><p class="dim" style="font-size:13px">For this phone. The numbers on the ride screens are already as big as they fit.</p></div>'],
   ['data','☁️','Your data','Ride sync, backup, storage',
    '<div class="card"><h2>Your data</h2><div class="list">'+
    '<div class="item"><span class="l"><b>Signed in as</b></span><span class="r">'+esc(u.email)+'</span></div>'+CP.passkey.row()+
    '<div class="item"><span class="l"><b>Ride sync</b><small id="syncLine">'+esc(CP.riders.lineText())+'</small></span></div>'+
    '<button class="item" id="sBk"><span class="l"><b>Back up to the cloud</b><small id="bkSmall">'+esc(backupLine())+'</small></span></button>'+
    '<button class="item" id="sRs"><span class="l"><b>Restore from the cloud</b><small>Settings, riders and routes from your last backup</small></span></button>'+
    '<button class="item" id="sFile"><span class="l"><b>Save a backup file</b></span></button>'+
    '<div class="item"><span class="l"><b>Storage used on this phone</b></span><span class="r" id="stUsed">…</span></div></div></div>'],
   ['app','📱','App','Version '+esc(APP.label)+', updates, help, problems',
    '<div class="card"><h2>App</h2><div class="list">'+
    '<div class="item"><span class="l"><b>Version</b></span><span class="r" id="verLine">'+esc(APP.label)+' ('+esc(APP.build)+')</span></div>'+
    '<button class="item" id="sUpd"><span class="l"><b>Check for updates</b><small id="updSmall">Looks for a newer version</small></span></button>'+
    '<button class="item" id="sHelp"><span class="l"><b>Help & FAQ</b><small>How each part works, with answers you can search</small></span><span class="r">›</span></button>'+
    '<button class="item" id="sRep"><span class="l"><b>Report a problem</b><small>Your version and phone type are added for you</small></span></button></div></div>']
  ];
  return '<div id="sgMenu"'+(SG?' hidden':'')+'>'+oldIconHtml()+'<div class="card"><h2>Rider</h2><div class="list">'+
    '<button class="item pfi" id="sProf">'+CP.avatar.av(CP.riders.name(me),me&&me.c,CP.riders.lookOf(me))+'<span class="l"><b>Profile and look</b><small>Your avatar, age, heart rate and bike</small></span><span class="r">›</span></button>'+
    '<button class="item" id="sName"><span class="l"><b>Name</b><small>Shown to friends and on leaderboards</small></span><span class="r">'+esc(u.name||'Add')+'</span></button>'+
    '<button class="item" id="sRiders"><span class="l"><b>Riders on this phone</b><small>Add family members, link their accounts</small></span><span class="r">'+CP.riders.list().length+'</span></button>'+
    '<button class="item" id="sOut"><span class="l"><b style="color:var(--bad)">Sign out</b><small style="overflow-wrap:anywhere">Signed in as '+esc(u.email)+'</small></span><span class="r">›</span></button></div></div>'+
    '<div class="card"><div class="list sgl">'+parts.map(function(p){return '<button class="item" data-sgo="'+p[0]+'"><span class="sgic" aria-hidden="true">'+p[1]+'</span><span class="l"><b>'+p[2]+'</b><small>'+p[3]+'</small></span><span class="r">›</span></button>'}).join('')+'</div></div></div>'+
   parts.map(function(p){return '<div data-sg="'+p[0]+'"'+(SG===p[0]?'':' hidden')+'><button class="btn" data-sgb style="margin-bottom:10px">‹ Settings</button>'+p[4]+'</div>'}).join('');
}
/* replacing an old Home Screen icon. Keep in step with what the backup holds: saved maps and alerts are only on the phone */
function oldIconHtml(){return '<div class="card" id="oldIcon"'+(oldIcon()?'':' hidden')+'><h2>Replace your Home Screen icon</h2>'+
  '<p>This icon was added with an older CrankPulse, so the iPhone can blur the top of the screen and leave a strip at the bottom. A new icon fixes both.</p>'+
  '<p><b>Do not remove the old icon yet.</b> Removing it can erase what is saved on this phone. Do these in order:</p><ol class="steps">'+
  '<li>Tap <b>Open Your data</b> below. Check that <b>Ride sync</b> says <b>Rides saved to the cloud</b> with a time from just now. Then tap <b>Back up to the cloud</b>. It says how many saved routes it kept.</li>'+
  '<li>In Safari, open <b style="overflow-wrap:anywhere">'+esc(location.host)+'/index.html</b>. Safari can show an old saved copy, so <b>wait 10 seconds, then reload the page</b>. Check that it says <b>Version '+esc(APP.label)+'</b> or higher: at the bottom of the page, or in Settings, App if you are signed in there. If not, wait and reload again.</li>'+
  '<li>Only then go to the Home Screen, hold the old CrankPulse icon and remove it.</li>'+
  '<li>Back in Safari, on that same page, tap <b>Share</b> (the square with an arrow; if you can\'t see it, tap <b>•••</b> first), then <b>Add to Home Screen</b>, then <b>Add</b>.</li>'+
  '<li>Open CrankPulse from the new icon and sign in with <b style="overflow-wrap:anywhere">'+esc((st.user||{}).email||'the same email')+'</b>. Then <b>Settings</b>, <b>Your data</b>, <b>Restore from the cloud</b>.</li>'+
  '<li>These are not in the backup, so set them up again: <b>Maps for no signal</b>, and <b>crash alerts</b> this phone gets for other riders (ask them for a new code). Family phones that get your alerts keep getting them.</li></ol>'+
  '<button class="btn pri" id="oiData">Open Your data</button></div>'}
/* open one part of Settings, or the menu with '' (the menu comes back where you left it) */
function openPart(id){
  var m=$('#main');if(view!=='settings'||!m)return;if(!SG)sgTop=m.scrollTop;SG=id||'';
  $('#sgMenu').hidden=!!SG;[].forEach.call(m.querySelectorAll('[data-sg]'),function(e){e.hidden=e.dataset.sg!==SG});
  m.scrollTop=SG?0:sgTop;render._v='settings'+SG}
/* go to a screen; with a row's id, Settings opens the part that has it */
function go(v,el){if(view!==v)SG='';view=v;render();if(v==='settings'&&el){var e=document.getElementById(el),g=e&&e.closest('[data-sg]');openPart(g?g.dataset.sg:'')}}
function nameSheet(){sheet('<h3>Your name</h3><p class="dim">Shown to your family, friends and on leaderboards.</p><input class="field" id="nmIn" aria-label="Your name" maxlength="40" value="'+esc((st.user||{}).name||'')+'" autocomplete="nickname"><div class="err" id="nmErr"></div><div class="row"><button class="btn" id="nmNo">Cancel</button><button class="btn pri" id="nmOk">Save</button></div>');
  $('#nmNo').onclick=closeSheet;$('#nmOk').onclick=function(){api('/api/me/profile',{method:'POST',body:JSON.stringify({name:$('#nmIn').value})}).then(function(r){if(r.ok){st.user.name=r.name;save();closeSheet();render()}else toast('Could not save the name')}).catch(function(){toast('No connection')})}}
function bindSettings(){
  $('#sProf').onclick=function(){CP.profile.open(CP.riders.cur(),'settings')};
  $('#sName').onclick=nameSheet;$('#oiData').onclick=function(){openPart('data')};
  [].forEach.call(document.querySelectorAll('[data-sgo]'),function(b){b.onclick=function(){openPart(b.dataset.sgo)}});
  [].forEach.call(document.querySelectorAll('[data-sgb]'),function(b){b.onclick=function(){openPart('')}});
  [].forEach.call(document.querySelectorAll('#textSeg button'),function(b){b.onclick=function(){st.text=b.dataset.tx;save();applyTheme();render()}});
  [].forEach.call(document.querySelectorAll('#themeSeg button'),function(b){b.onclick=function(){st.theme=b.dataset.t;save();applyTheme();render()}});
  $('#sRiders').onclick=function(){CP.riders.whoSheet()};
  CP.coach.bindSensors();CP.coach.bindTraining();CP.ride.bindSettings();CP.safety.bindSettings();CP.strava.bindSettings();
  $('#sUpd').onclick=checkButton;
  $('#sRep').onclick=reportSheet;$('#sHelp').onclick=function(){CP.help.open('settings')};
  $('#sBk').onclick=function(){cloudBackup()};$('#sPk').onclick=CP.passkey.manage;
  $('#sRs').onclick=cloudRestore;
  $('#sFile').onclick=fileBackup;
  $('#sOut').onclick=function(){sheet('<h3>Sign out?</h3><p>Your rides and settings are saved to the cloud first when there is a signal. Sign in again any time.</p><div class="row"><button class="btn" id="soNo">Cancel</button><button class="btn bad" id="soYes">Sign out</button></div>');$('#soNo').onclick=closeSheet;$('#soYes').onclick=function(){closeSheet();signOut()}};
  if(navigator.storage&&navigator.storage.estimate)navigator.storage.estimate().then(function(e){var el=$('#stUsed');if(el)el.textContent=(e.usage/1048576).toFixed(1)+' MB'});else $('#stUsed').textContent='n/a';
}

/* ---------- signing in and out ---------- */
/* a different account on this phone: the last account's rides and riders leave this phone (they are in its cloud) */
function signedIn(r){var prev=st.ownerUid;st.token=r.token;st.user=r.user;
  var wipe=prev&&prev!==r.user.id?CP.store.clearAll().catch(function(){}):Promise.resolve();
  return wipe.then(function(){if(prev&&prev!==r.user.id){st.riders=null;st.rider='me';st.dels=[];st.gone=[];st.lastSync=null;st.wel=null;st.segScan={};delete st.ride;st.lastBackup=null;st.lastBackupN=null;st.lastBackupLeft=0;st.bkWait=null;st.bkSig=null;st.rtGone=[]}
    CP.teams.reset();
    st.ownerUid=r.user.id;CP.riders.init();save()})}
function signOut(){var go=function(){api('/api/auth/logout',{method:'POST'}).catch(function(){});
    CP.riders.list().forEach(function(x){if(x.link&&x.link.tok){x.link.tok=null;x.link.lost=true}});
    st.token=null;st.user=null;CP.teams.reset();save();render()};
  /* save the rides to the cloud first when we can */
  if(navigator.onLine){toast('Saving first…');Promise.race([CP.sync.run().then(autoBackup),new Promise(function(ok){setTimeout(ok,8000)})]).then(go,go)}else go()}

/* ---------- backup ---------- */
function snapshot(){var s=JSON.parse(JSON.stringify(st));delete s.token;delete s.bkSig;delete s.bkWait;delete s.updSeen;delete s.updTo;return{app:'crankpulse',build:APP.build,at:Date.now(),state:s}}
var MAXBK=1880000;   /* the server takes 1,900,000 characters */
function nRoutes(n,w){return n+(w||'')+(n===1?' route':' routes')}
function backupLine(){return st.bkWait?'Your account has a backup from '+new Date(st.bkWait).toLocaleString()+'. Restore it first, or tap here to replace it':!st.lastBackup?'Happens by itself. Not backed up yet':'Happens by itself. Last backup '+new Date(st.lastBackup).toLocaleString()+(st.lastBackupN==null?'. Back up again to include your routes':', '+nRoutes(st.lastBackupN)+(st.lastBackupLeft?'. '+nRoutes(st.lastBackupLeft)+' did not fit':''))}
/* settings and riders, plus the saved routes that fit in room characters. Fails if the routes cannot be read, so a good backup is never replaced by one without them */
function fullSnapshot(room,old){var s=snapshot();s.routes=[];return CP.routes.toBackup(room-JSON.stringify(s).length,old).then(function(r){s.routes=r.list;return{snap:s,left:r.left,all:r.all}},function(){throw new Error('read')})}
var bkBusy=false,bkNext=null,autoT=null,autoAt=0;
function bkFree(){bkBusy=false;var n=bkNext;bkNext=null;if(n)cloudBackup(n[0])}
/* what the last backup held, without the parts that change by themselves, so nothing is sent when nothing changed */
var BKSKIP=['lastBackup','lastBackupN','lastBackupLeft','lastSync','live','liveEnd','places','segScan','wel','joinCode','updTries'];
function bkSig(){var s=snapshot().state;BKSKIP.forEach(function(k){delete s[k]});(s.riders||[]).forEach(function(x){delete x.at});return CP.store.listRoutes().catch(function(){throw new Error('read')}).then(function(a){
  var t=JSON.stringify(s,function(k,v){return k.charAt(0)==='_'?undefined:v})+a.map(function(o){return o.id+':'+o.at+':'+o.name+':'+o.len}).sort().join(),h=5381,g=52711,i;for(i=0;i<t.length;i++){h=(h*33^t.charCodeAt(i))|0;g=(g*31+t.charCodeAt(i))|0}return h+'.'+g+'.'+t.length})}
function bkDone(at,n,left,sig){st.lastBackup=at;st.lastBackupN=n;st.lastBackupLeft=left||0;st.bkWait=null;st.bkSig=sig;save();paintBk()}
function paintBk(){var el=$('#bkSmall');if(el)el.textContent=backupLine()}
/* the automatic backup: a little after a change, never during a ride. A phone that never backed up or restored (a new icon, a new
   phone) does not replace a backup that is already there: Settings says to restore it first. */
function autoSoon(ms){if(!st.token||autoT)return;autoT=setTimeout(function(){autoT=null;var w=autoAt+60000-Date.now();if(w>0)return autoSoon(w);autoBackup()},ms||6000)}
function autoBackup(){
  if(bkBusy||!st.token||!navigator.onLine||CP.ride.active())return Promise.resolve(false);bkBusy=true;var sig,tok=st.token,old;
  return bkSig().then(function(g){sig=g;if(g===st.bkSig&&st.lastBackup)return false;autoAt=Date.now();
    return api('/api/me/backup').then(function(r){if(r._status!==200)throw new Error('server');
      if(r.data&&!st.lastBackup){if(st.bkWait!==r.at){st.bkWait=r.at;save();paintBk()}return false}
      old=r.data&&r.data.routes;return fullSnapshot(MAXBK,old).then(function(o){if(st.token!==tok)return false;
        return api('/api/me/backup',{method:'PUT',body:JSON.stringify(o.snap)}).then(function(q){if(!q.ok)throw new Error('server');if(st.token===tok)bkDone(q.at,o.snap.routes.length,o.left.length,sig);return true})})})
  }).catch(function(){autoSoon(300000);return false}).then(function(v){bkFree();return v})}
/* Back up tapped. A backup made by another phone, or before a new icon, can have routes this phone does not: ask before replacing it */
function cloudBackup(anyway){if(bkBusy){bkNext=[anyway];return}bkBusy=true;var out,sig;
  bkSig().then(function(g){sig=g;return api('/api/me/backup')}).then(function(r){
    if(r._status!==200)throw new Error('server');
    var old=r.data&&r.data.routes||[],ask=anyway!==true&&r.data&&r.at>(st.lastBackup||0)&&!st.lastBackup;
    return CP.store.listRoutes().catch(function(){throw new Error('read')}).then(function(a){
      var n=old.filter(function(x){return !a.some(function(o){return o.id===x.id})}).length;
      if(ask&&n){
        sheet('<h3>Restore first?</h3><p>Your cloud backup from '+esc(new Date(r.at).toLocaleString())+' has '+nRoutes(n,' saved')+' that '+(n===1?'is':'are')+' not on this phone. Backing up now replaces it, and '+(n===1?'it is':'they are')+' lost.</p><button class="btn pri" id="bwRs">Restore first</button><p></p><div class="row"><button class="btn" id="bwNo">Cancel</button><button class="btn bad" id="bwGo">Back up anyway</button></div>');
        $('#bwRs').onclick=cloudRestore;$('#bwNo').onclick=closeSheet;$('#bwGo').onclick=function(){closeSheet();cloudBackup(true)};return}
      return fullSnapshot(MAXBK,anyway===true?null:old).then(function(o){out=o;return api('/api/me/backup',{method:'PUT',body:JSON.stringify(o.snap)})}).then(function(r){
        if(!r.ok)return toast(r.error==='too_big'?'Too big to back up':'Could not back up');
        var n=out.snap.routes.length;bkDone(r.at,n,out.left.length,sig);if(out.left.length)leftSheet(out);else toast('Backed up, with '+nRoutes(n))})})
  }).catch(function(e){toast(e&&e.message==='read'?'Could not read the routes on this phone, so nothing was backed up':e&&e.message==='server'?'Could not back up. Try again in a minute':'Backup needs a connection',4000)}).then(bkFree)}
function leftSheet(o){var L=o.left,m=L.slice(0,12);
  sheet('<h3>Some routes did not fit</h3><p>Everything else is backed up, but '+L.length+' of your '+o.all+' routes did not fit:</p><p class="dim" style="overflow-wrap:anywhere">'+m.map(esc).join(', ')+(L.length>m.length?' and '+(L.length-m.length)+' more':'')+'</p><p>To keep one, open it in <b>Ride</b>, <b>Route</b> and tap <b>Send to team</b>. Or delete routes you do not need and back up again.</p><button class="btn pri" id="blOk">OK</button>');$('#blOk').onclick=closeSheet}
/* routes that are only on this phone stay: restoring never deletes one */
function cloudRestore(){api('/api/me/backup').then(function(r){if(r.empty)return toast('No backup yet');if(!r.data||r.data.app!=='crankpulse')return toast('Backup not recognised');
  var rt=Array.isArray(r.data.routes)?r.data.routes:[],n=rt.length;
  sheet('<h3>Restore backup?</h3><p class="dim">From '+esc(new Date(r.at).toLocaleString())+'. This replaces the settings and riders on this phone. '+(n?'It has '+nRoutes(n,' saved')+'. ':'It has no saved routes. ')+'Routes already on this phone stay.</p><div class="row"><button class="btn" id="rsNo">Cancel</button><button class="btn pri" id="rsOk">Restore</button></div>');
  $('#rsNo').onclick=closeSheet;$('#rsOk').onclick=function(){$('#rsOk').disabled=true;CP.routes.fromBackup(rt).catch(function(){return{bad:n}}).then(function(q){
    var keep={token:st.token,user:st.user,lastBackup:r.at,lastBackupN:Array.isArray(r.data.routes)?n:null,lastBackupLeft:0,bkWait:null,bkSig:null,rtGone:[]};st=Object.assign({},r.data.state,keep);st.v=1;CP.riders.init();CP.riders.switchTo(st.rider);save();
    return CP.routes.prep().then(function(){closeSheet();applyTheme();render();toast(q.bad?'Restored, but '+nRoutes(q.bad)+' could not be read':n?'Restored, with '+nRoutes(n):'Restored',q.bad?5000:0)})})}
  }).catch(function(){toast('Restore needs a connection')})}
function fileBackup(){fullSnapshot(Infinity).then(function(o){var blob=new Blob([JSON.stringify(o.snap)],{type:'application/json'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='crankpulse-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},2000)}).catch(function(){toast('Could not read the routes on this phone',4000)})}

/* ---------- report a problem ---------- */
function reportInfo(){return[
  ['Build',APP.label+' ('+APP.build+')'],['Device',device()+' '+(navigator.userAgent.match(/(?:OS|Android) ([\d_.]+)/)||['',''])[1].replace(/_/g,'.')],
  ['Mode',(navigator.standalone||matchMedia('(display-mode: standalone)').matches)?'home-screen app':'browser'],
  ['Screen',screen.width+'x'+screen.height+', window '+innerWidth+'x'+innerHeight],['Page',view],['Online',navigator.onLine?'yes':'no'],
  ['Signed in',st.token?'yes':'no'],['Time',new Date().toString()],['User agent',navigator.userAgent]]}
function reportUrl(what,exp){
  var clean=function(t){return String(t||'').replace(/\s*[\r\n]+\s*/g,' / ').trim()};
  var b='1) What happened: '+clean(what)+'\r\n\r\n2) What I expected: '+clean(exp)+'\r\n\r\n- Details for the fix (please leave) -\r\n'+reportInfo().map(function(p){return '\u2022 '+p[0]+': '+p[1]}).join('\r\n');
  return 'mailto:'+APP.support+'?subject='+encodeURIComponent('CrankPulse problem ('+APP.build+')')+'&body='+encodeURIComponent(b)}
function reportSheet(){
  sheet('<h3>Report a problem</h3><p class="dim">Short is fine. Your version and phone type are added for you.</p><label for="rpA">What happened?</label><textarea class="field" id="rpA" maxlength="1000"></textarea><label for="rpB">What did you expect?</label><textarea class="field" id="rpB" maxlength="1000"></textarea><div class="row"><button class="btn" id="rpNo">Cancel</button><button class="btn pri" id="rpGo">Open email</button></div>');
  $('#rpNo').onclick=closeSheet;$('#rpGo').onclick=function(){var u=reportUrl($('#rpA').value,$('#rpB').value);closeSheet();location.href=u;setTimeout(function(){toast('If no email opened, write to '+APP.support,5000)},1200)};
  setTimeout(function(){var a=$('#rpA');if(a)a.focus()},50)}

/* ---------- updates: the server decides (no waiting-service-worker tricks) ---------- */
function liveBuild(){return fetch('/api/health?t='+Date.now(),{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http');return r.json()}).then(function(j){return j.build})}
function applyUpdate(build){
  st.updTo=build;save();
  var go=function(){caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).catch(function(){}).then(function(){location.reload()})};
  if(!('serviceWorker'in navigator))return go();
  navigator.serviceWorker.getRegistration().then(function(reg){if(!reg)return go();var done=false,t=setTimeout(function(){if(!done){done=true;go()}},4000);reg.update().catch(function(){}).then(function(){if(!done){done=true;clearTimeout(t);go()}})}).catch(go)}
function checkButton(){
  var s=$('#updSmall');if(s)s.textContent='Checking…';
  if(!navigator.onLine){if(s)s.textContent='Check for updates needs a connection';return toast('Check for updates needs a connection')}
  liveBuild().then(function(b){
    if(!b){if(s)s.textContent='Could not check right now';return}
    if(b===APP.build){var m='You have the latest version ('+b+')';if(s)s.textContent=m;toast(m)}
    else{if(s)s.textContent='Updating to '+b+'…';applyUpdate(b)}
  }).catch(function(){if(s)s.textContent='Could not check right now';toast('Could not check right now')})}
var lastQuiet=0;
function quietUpdateCheck(){
  if(Date.now()-lastQuiet<8000||!navigator.onLine)return;lastQuiet=Date.now();
  liveBuild().then(function(b){if(!b||b===APP.build||st.updSeen===b)return;st.updSeen=b;save();
    $('#bannerTx').textContent='A new version is ready ('+b+')';$('#banner').style.display='flex';$('#bannerGo').onclick=function(){applyUpdate(b)}}).catch(function(){})}
function afterReload(){
  if(!st.updTo)return;var want=st.updTo;
  if(APP.build===want){st.updTo=null;st.updSeen=null;st.updTries=0;save();toast('Updated to '+APP.build,3500)}
  else{ /* the Worker copy can lag a few seconds: try once more, then give up */
    var tries=(st.updTries||0)+1;if(tries>1){st.updTo=null;st.updTries=0;save();return}
    st.updTries=tries;save();setTimeout(function(){applyUpdate(want)},8000)}}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')quietUpdateCheck()});
addEventListener('online',quietUpdateCheck);
if('serviceWorker'in navigator){navigator.serviceWorker.addEventListener('controllerchange',function(){quietUpdateCheck()});
  addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}
setTimeout(quietUpdateCheck,2500);

CP.app={version:function(){return APP.label+' ('+APP.build+')'},autoBackup:autoBackup,autoSoon:autoSoon,device:device,api:api,st:function(){return st},tab:function(){return view},save:save,toast:toast,sheet:sheet,closeSheet:closeSheet,render:function(){render()},go:go,nameSheet:nameSheet,fit:fit,choose:choose};
CP.ble.setup(function(){return CP.ride.cfg()},save);
if(st.token){if(!st.ownerUid&&st.user)st.ownerUid=st.user.id;CP.riders.init();CP.riders.switchTo(st.rider)}
/* a sensor connected, dropped or came back: refresh the list on screen (not during a ride, and not under an open sheet) */
var bleT;CP.ble.on(function(){clearTimeout(bleT);bleT=setTimeout(function(){if(st.token&&!CP.ride.active()&&(view==='settings'||view==='ride')&&$('#sheet').style.display!=='flex')render()},150)});
/* an invite link (?join=CODE) opens the Join sheet on the Teams tab */
(function(){try{var q=new URLSearchParams(location.search),c=(q.get('join')||'').toUpperCase();if(/^[A-Z0-9]{6}$/.test(c)){st.joinCode=c;save();view='teams';history.replaceState(null,'',location.pathname)}}catch(e){}})();
/* a LiveTrack link (/l/<id>) shows only the live map, signed in or not */
var lvm=/^\/l\/(l[a-f0-9]{16})$/.exec(location.pathname);
if(lvm){CP.live.viewer($('#app'),lvm[1]);return}
render();CP.first.start(CP.family.fromLink());if(st.token){CP.strava.fromLink();CP.strava.resume()}afterReload();CP.ride.checkRecover();CP.ble.reconnect();if(st.token)CP.routes.prep();
if(st.token){CP.sync.soon(1500);autoSoon()}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&st.token){CP.sync.soon(1000);autoSoon()}});addEventListener('online',function(){if(st.token){CP.sync.soon(1000);autoAt=0;clearTimeout(autoT);autoT=null;autoSoon()}});
window.__CP={signedIn:signedIn,APP:APP,st:function(){return st},render:render,reportInfo:reportInfo,reportUrl:reportUrl,reportSheet:reportSheet,liveBuild:liveBuild,checkButton:checkButton,quietUpdateCheck:quietUpdateCheck,fit:fit,snapshot:snapshot,setView:function(v){view=v;render()},view:function(){return view}};
})();
