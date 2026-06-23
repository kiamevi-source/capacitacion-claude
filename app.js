/* ============================================================
   CLAUDE ARENA · Friopacking Trujillo
   Plataforma de capacitación gamificada multijugador.
   Cliente puro + Supabase (realtime). Sin servidor.
   ============================================================ */

// ── Config ────────────────────────────────────────────────
const SUPABASE_URL = 'https://iiceeajjmugtuzcfqggs.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlpY2VlYWpqbXVndHV6Y2ZxZ2dzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkxODg5OTUsImV4cCI6MjA5NDc2NDk5NX0.xeOFlxEGoPsqO5mBLz2_o6UqMCiUw5t8Aghg0ieRqs4';
const HOST_PIN = '2026';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ── Niveles ───────────────────────────────────────────────
const LEVELS = [
  { min: 0,   name: 'Explorador Claude', icon: '🧭' },
  { min: 120, name: 'Prompt Builder',    icon: '✍️' },
  { min: 280, name: 'Claude Power User', icon: '⚡' },
  { min: 480, name: 'AI Strategist',     icon: '♟️' },
  { min: 720, name: 'Claude Master',     icon: '👑' },
];
function levelFor(xp){
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i].min) idx = i;
  return idx; // 0-based
}
function levelProgress(xp){
  const i = levelFor(xp);
  const cur = LEVELS[i].min;
  const next = i < LEVELS.length - 1 ? LEVELS[i+1].min : cur;
  if (next === cur) return { pct: 100, toNext: 0, i };
  return { pct: Math.round(((xp - cur) / (next - cur)) * 100), toNext: next - xp, i };
}

// ── Insignias ─────────────────────────────────────────────
const BADGES = {
  'primer-punto':  { icon: '⭐', name: 'Primer Punto',  desc: 'Te uniste a la Arena' },
  'primer-prompt': { icon: '✍️', name: 'Primer Prompt', desc: 'Construiste tu primer prompt' },
  'detective':     { icon: '🔍', name: 'Detective IA',  desc: 'Dominaste los Projects' },
  'estratega':     { icon: '♟️', name: 'Estratega',     desc: 'Elegiste la herramienta correcta' },
  'innovador':     { icon: '💡', name: 'Innovador',     desc: 'Entregaste tu reto de hackathon' },
  'prompt-ninja':  { icon: '🥷', name: 'Prompt Ninja',  desc: 'Quiz perfecto 5/5' },
  'claude-expert': { icon: '🏅', name: 'Claude Expert', desc: 'Completaste todas las misiones' },
};
const BADGE_ORDER = ['primer-punto','primer-prompt','detective','estratega','innovador','prompt-ninja','claude-expert'];

// ── Equipos (presets para el hackathon) ───────────────────
const TEAM_PRESETS = [
  { name: 'Pingüinos Polares', color: '#3DC6AC', emblem: '🐧', challenge_title: 'Startup logística',
    challenge: 'Diseña una startup de logística de última milla con cadena de frío para Trujillo. Define el problema, la propuesta de valor y cómo Claude acelera tu operación.' },
  { name: 'Titanes del Hielo', color: '#6C8CFF', emblem: '🧊', challenge_title: 'Empresa agroexportadora',
    challenge: 'Crea una empresa agroexportadora de un nuevo producto peruano. Define mercado destino, diferenciación y un plan de lanzamiento con apoyo de Claude.' },
  { name: 'Zorros Árticos', color: '#F6C453', emblem: '🦊', challenge_title: 'App para mascotas',
    challenge: 'Inventa una app para mascotas que resuelva un dolor real de los dueños. Define el público, el modelo de negocio y cómo Claude te ayuda a construirla.' },
  { name: 'Dragones de Fuego', color: '#FF7A8A', emblem: '🐉', challenge_title: 'Restaurante innovador',
    challenge: 'Concibe un restaurante innovador con un concepto único. Define la experiencia, el menú estrella y la estrategia de marketing potenciada por Claude.' },
  { name: 'Fénix Verde', color: '#5BD66B', emblem: '♻️', challenge_title: 'Negocio de economía circular',
    challenge: 'Lanza un negocio de economía circular que reaproveche residuos. Define el impacto, el modelo de ingresos y el plan de escalamiento con ayuda de Claude.' },
];

// ── Estado local del jugador ──────────────────────────────
const LS_KEY = 'claudeArena.me';
let me = null;          // { id, name, area, avatar, xp, level, badges[], missions_done[], prompts_created, team_id }
let ROLE = 'player';    // 'player' | 'host'
let players = [];       // ranking cache
let teams = [];         // teams cache
let session = null;     // cap_session row
let myTeam = null;

function loadMe(){
  try { me = JSON.parse(localStorage.getItem(LS_KEY)); } catch(e){ me = null; }
}
function saveMe(){ if (me) localStorage.setItem(LS_KEY, JSON.stringify(me)); }

// ── Helpers DOM ───────────────────────────────────────────
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = (s='') => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function show(id){ ['screen-start','screen-register','app','podium','host'].forEach(s=>{ const el=$('#'+s); if(el){ if(s===id){ el.classList.remove('hidden'); el.style.display = (s==='app'?'flex':(s==='screen-start'||s==='screen-register')?'grid':'block'); } else { el.style.display='none'; } } }); }
function avatarUrl(seed){ return `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(seed)}&radius=18&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`; }

// ── FX: toast, floating XP, confetti, level-up ────────────
function toast(emoji, title, sub){
  const t = document.createElement('div');
  t.className = 'toast';
  t.style.bottom = (18 + $$('#fx .toast').length * 78) + 'px';
  t.innerHTML = `<div class="em">${emoji}</div><div><b>${esc(title)}</b><small>${esc(sub||'')}</small></div>`;
  $('#fx').appendChild(t);
  setTimeout(()=>{ t.style.transition='.4s'; t.style.opacity='0'; t.style.transform='translateX(40px)'; setTimeout(()=>t.remove(),400); }, 3200);
}
function floatXP(amount, x, y){
  const f = document.createElement('div');
  f.className = 'floatxp'; f.textContent = '+' + amount + ' XP';
  f.style.left = (x||window.innerWidth/2) + 'px';
  f.style.top  = (y||window.innerHeight/2) + 'px';
  f.style.animation = 'floatup 1.1s ease-out forwards';
  $('#fx').appendChild(f);
  setTimeout(()=>f.remove(), 1150);
}
function beep(freq=660, dur=0.09){
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext; if(!Ctx) return;
    window._ac = window._ac || new Ctx();
    const o = _ac.createOscillator(), g = _ac.createGain();
    o.type='triangle'; o.frequency.value=freq; o.connect(g); g.connect(_ac.destination);
    g.gain.setValueAtTime(.12, _ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, _ac.currentTime+dur);
    o.start(); o.stop(_ac.currentTime+dur);
  }catch(e){}
}
// confetti
const cc = $('#confcanvas'); let cctx, parts = [], rafOn = false;
function sizeCanvas(){ if(!cc) return; cc.width = innerWidth; cc.height = innerHeight; }
addEventListener('resize', sizeCanvas); sizeCanvas();
function confetti(burst=90){
  if(!cc) return; cctx = cctx || cc.getContext('2d');
  const colors = ['#3DC6AC','#8B7BFF','#F6C453','#FF6FA5','#5B8DEF','#54E29A'];
  for(let i=0;i<burst;i++) parts.push({ x: innerWidth/2 + (Math.random()-.5)*200, y: innerHeight*0.32, vx:(Math.random()-.5)*9, vy:Math.random()*-9-3, g:0.22+Math.random()*.1, s:6+Math.random()*7, c:colors[i%colors.length], a:1, rot:Math.random()*6, vr:(Math.random()-.5)*.3 });
  if(!rafOn){ rafOn=true; requestAnimationFrame(drawConf); }
}
function drawConf(){
  cctx.clearRect(0,0,cc.width,cc.height);
  parts.forEach(p=>{ p.vy+=p.g; p.x+=p.vx; p.y+=p.vy; p.rot+=p.vr; p.a-=0.006; cctx.save(); cctx.globalAlpha=Math.max(0,p.a); cctx.translate(p.x,p.y); cctx.rotate(p.rot); cctx.fillStyle=p.c; cctx.fillRect(-p.s/2,-p.s/2,p.s,p.s*0.6); cctx.restore(); });
  parts = parts.filter(p=>p.a>0 && p.y<cc.height+30);
  if(parts.length){ requestAnimationFrame(drawConf); } else { rafOn=false; cctx.clearRect(0,0,cc.width,cc.height); }
}
function levelUp(newLevelIdx){
  const lv = LEVELS[newLevelIdx];
  $('#luIcon').textContent = lv.icon;
  $('#luText').textContent = `Nivel ${newLevelIdx+1} · ${lv.name}`;
  $('#levelup').classList.add('show');
  confetti(140); beep(880,.15); setTimeout(()=>beep(1175,.18),120);
  setTimeout(()=>$('#levelup').classList.remove('show'), 2600);
}

// ── XP / award / badges ───────────────────────────────────
async function award(key, amount, evt, label){
  if(!me) return;
  me.missions_done = me.missions_done || [];
  if(key && me.missions_done.includes(key)) return; // dedupe
  if(key) me.missions_done.push(key);

  const prevLevel = levelFor(me.xp);
  me.xp += amount;
  const newLevel = levelFor(me.xp);
  me.level = newLevel + 1;
  saveMe();

  // FX
  let x = innerWidth/2, y = innerHeight/2;
  if(evt && evt.clientX){ x = evt.clientX; y = evt.clientY; }
  floatXP(amount, x, y); beep(720,.08);
  if(label) toast('✨', label, `+${amount} XP`);

  renderHUD();
  if(newLevel > prevLevel) levelUp(newLevel);

  // persist
  await sb.from('cap_players').update({
    xp: me.xp, level: me.level, missions_done: me.missions_done,
    badges: me.badges, prompts_created: me.prompts_created, last_seen: new Date().toISOString()
  }).eq('id', me.id);
}
async function grant(badge){
  if(!me) return;
  me.badges = me.badges || [];
  if(me.badges.includes(badge)) return;
  me.badges.push(badge); saveMe();
  const b = BADGES[badge];
  toast(b.icon, '¡Insignia desbloqueada!', b.name);
  confetti(70); beep(990,.12);
  renderBadges();
  await sb.from('cap_players').update({ badges: me.badges }).eq('id', me.id);
}

// ============================================================
//  REGISTRO
// ============================================================
let avatarSeed = '';
function newSeed(){ avatarSeed = Math.random().toString(36).slice(2,10); $('#avPreview').src = avatarUrl(avatarSeed); }

function initRegister(){
  $('#goRegister').onclick = ()=>{ show('screen-register'); if(!avatarSeed) newSeed(); };
  $('#goHostLogin').onclick = ()=>{
    const pin = prompt('PIN del facilitador:');
    if(pin === HOST_PIN){ location.hash = '#host'; ROLE='host'; bootHost(); }
    else if(pin!==null) alert('PIN incorrecto');
  };
  $('#avShuffle').onclick = newSeed;
  $('#regSubmit').onclick = doRegister;
  $('#regName').addEventListener('keydown', e=>{ if(e.key==='Enter') doRegister(); });
  $('#btnBadges').onclick = ()=>{ const c=$('#badgesCard'); c.scrollIntoView({behavior:'smooth',block:'center'}); };
}

async function doRegister(){
  const name = $('#regName').value.trim();
  const area = $('#regArea').value;
  const err = $('#regErr');
  err.style.display='none';
  if(name.length < 2){ err.textContent='Escribe tu nombre completo.'; err.style.display='block'; return; }
  if(!area){ err.textContent='Selecciona tu área.'; err.style.display='block'; return; }
  $('#regSubmit').disabled = true;

  const id = (crypto.randomUUID ? crypto.randomUUID() : 'p_'+Date.now()+Math.random().toString(36).slice(2));
  me = { id, name, area, avatar: avatarSeed, xp: 0, level: 1, badges: [], missions_done: [], prompts_created: 0, team_id: null, pretest_score: null, posttest_score: null };

  const { error } = await sb.from('cap_players').insert({
    id, name, area, avatar: avatarSeed, xp: 0, level: 1,
    badges: [], missions_done: [], prompts_created: 0, last_seen: new Date().toISOString()
  });
  if(error){ err.textContent='No se pudo registrar. Intenta de nuevo.'; err.style.display='block'; $('#regSubmit').disabled=false; console.error(error); return; }

  saveMe();
  show('app');
  startPlayer();
  await award('reg-welcome', 10, null, '¡Bienvenido a la Arena!');
  await grant('primer-punto');
  confetti(110);
}

// ============================================================
//  HUD + RANKING + BADGES
// ============================================================
function renderHUD(){
  if(!me) return;
  $('#hudAv').src = avatarUrl(me.avatar);
  $('#hudName').textContent = me.name;
  $('#hudArea').textContent = me.area;
  const lp = levelProgress(me.xp);
  $('#hudLv').textContent = `Nivel ${lp.i+1} · ${LEVELS[lp.i].name}`;
  $('#hudXp').textContent = me.xp;
  $('#hudXpBar').style.width = lp.pct + '%';
  const myPos = players.findIndex(p=>p.id===me.id);
  $('#hudRank').textContent = myPos>=0 ? '#'+(myPos+1) : '#–';
}
function renderRanking(){
  const list = $('#lbList'); if(!list) return;
  const top = players.slice(0, 12);
  list.innerHTML = top.map((p,i)=>{
    const cls = i===0?'top1':i===1?'top2':i===2?'top3':'';
    const mine = me && p.id===me.id ? ' me' : '';
    const medal = i===0?'🥇':i===1?'🥈':i===2?'🥉':(i+1);
    return `<div class="lrow ${cls}${mine}">
      <div class="pos">${medal}</div>
      <img class="av" src="${avatarUrl(p.avatar)}" alt="">
      <div class="nm">${esc(p.name)}<div class="lvtag">Nv ${p.level||1}</div></div>
      <div class="pts">${p.xp}</div>
    </div>`;
  }).join('') || '<p class="dim" style="font-size:13px;color:var(--muted-2)">Aún no hay jugadores…</p>';
  renderHUD();
}
function renderBadges(){
  const strip = $('#badgesStrip'); if(!strip) return;
  const mine = me?.badges || [];
  strip.innerHTML = BADGE_ORDER.map(k=>{
    const b = BADGES[k]; const on = mine.includes(k);
    return `<div class="bdg ${on?'on':''}" title="${esc(b.name)} — ${esc(b.desc)}">${b.icon}</div>`;
  }).join('');
}

// ============================================================
//  MISIONES (contenido educativo gamificado)
// ============================================================
const MISSIONS = [
  { id:'m0', icon:'🧭', name:'Conociendo a Claude', sub:'Quiz + usa Claude', xp:64 },
  { id:'m1', icon:'✍️', name:'El Arte del Prompt',  sub:'Quiz + escribe un prompt', xp:56 },
  { id:'m2', icon:'📁', name:'Projects',            sub:'Quiz + diseña un Project', xp:56 },
  { id:'m3', icon:'🎨', name:'Artifacts',           sub:'Quiz + crea un Artifact', xp:56 },
  { id:'m4', icon:'🤖', name:'Cowork',              sub:'Quiz + tarea con Cowork', xp:64, optional:true },
  { id:'m5', icon:'👑', name:'Maestría Claude',     sub:'Quiz jefe + automatiza', xp:112, optional:true },
];
const CORE_MISSIONS = MISSIONS.filter(m=>!m.optional);
let currentMission = null;

function missionDoneCount(){
  if(!me) return 0;
  return MISSIONS.filter(m => me.missions_done?.includes('mission:'+m.id)).length;
}
function renderMissionMap(){
  const done = me?.missions_done || [];
  return `
  <div class="mission-head"><span class="big">🎯</span>
    <div><span class="eyebrow">Fase de misiones</span>
    <h1 style="font-size:clamp(24px,4vw,34px)">Tu mapa de misiones</h1></div></div>
  <p class="lead" style="margin:4px 0 18px">Completa misiones a tu ritmo. Cada una suma XP, sube tu nivel y desbloquea insignias. Las marcadas <b>Opcional</b> requieren la app de escritorio (Cowork/Code) — si solo usas el chat, igual completas todo con las demás. ¡Compite en el ranking en vivo! →</p>
  <div class="mapgrid">
    ${MISSIONS.map((m,i)=>{
      const isDone = done.includes('mission:'+m.id);
      return `<button class="mtile ${isDone?'done':''} ${m.optional?'opt':''}" data-m="${m.id}">
        <span class="st">${isDone?'✓':''}</span>
        ${m.optional?'<span class="opttag">Opcional</span>':''}
        <span class="ic">${m.icon}</span>
        <span class="nm">${m.name}</span>
        <span class="sb">${m.sub}</span>
        <span class="xpb">+${m.xp} XP</span>
      </button>`;
    }).join('')}
  </div>`;
}

// ── Verificación real: utilidades ─────────────────────────
const QUIZ_XP = 8;        // XP SOLO por respuesta correcta
const EVID_XP = 28;       // XP por evidencia práctica válida
const MISSION_BONUS = 12; // bonus al completar (quiz aprobado + práctica válida)

function norm(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); }

// Marca un hito sin dar XP ni efectos (para registrar progreso de control).
async function markDone(key){
  me.missions_done = me.missions_done || [];
  if(me.missions_done.includes(key)) return false;
  me.missions_done.push(key); saveMe();
  await sb.from('cap_players').update({ missions_done: me.missions_done }).eq('id', me.id);
  return true;
}

// Completa la misión SOLO si aprobó el quiz Y entregó evidencia válida.
async function tryCompleteMission(mid, badge){
  const d = me.missions_done || [];
  if(d.includes('mission:'+mid)) return;
  if(d.includes('quizpass:'+mid) && d.includes('ev:'+mid)){
    const m = MISSIONS.find(x=>x.id===mid);
    await award('mission:'+mid, MISSION_BONUS, null, '✅ Misión completada: '+m.name);
    confetti(90);
    if(badge) await grant(badge);
    await checkAllMissions();
  }
}

// QUIZ con puntaje REAL: solo suman las respuestas correctas (1 intento c/u).
// keyPrefix evita doble-conteo de XP al reabrir. onDone(correct,total).
function buildQuiz(qs, keyPrefix, onDone){
  const wrap = document.createElement('div');
  let answered = 0, right = 0;
  wrap.innerHTML = qs.map((q,qi)=>`
    <div class="tile" style="margin-bottom:12px" data-qi="${qi}">
      <h3 style="font-size:15px">${qi+1}. ${esc(q.q)}</h3>
      <div class="opts">${q.opts.map((o,oi)=>`<button class="q-opt" data-oi="${oi}">${esc(o)}</button>`).join('')}</div>
      <div class="q-fb"></div>
    </div>`).join('');
  wrap.querySelectorAll('[data-qi]').forEach(block=>{
    const qi = +block.dataset.qi; const q = qs[qi];
    block.querySelectorAll('.q-opt').forEach(btn=>{
      btn.onclick = async (e)=>{
        if(block.dataset.locked) return; block.dataset.locked='1';
        const oi = +btn.dataset.oi; const ok = oi===q.a;
        block.querySelectorAll('.q-opt').forEach((b,bi)=>{ b.disabled=true; if(bi===q.a) b.classList.add('correct'); });
        if(!ok) btn.classList.add('wrong');
        const fb = block.querySelector('.q-fb');
        fb.className = 'q-fb show ' + (ok?'ok':'no');
        fb.textContent = (ok ? `✓ ¡Correcto! +${QUIZ_XP} XP — ` : '✗ Incorrecto. ') + q.fb;
        answered++;
        if(ok){ right++; await award(keyPrefix+':'+qi, QUIZ_XP, e); } else beep(300,.12);
        if(answered===qs.length) onDone && onDone(right, qs.length);
      };
    });
  });
  return wrap;
}

// RETO PRÁCTICO: el participante USA Claude y pega evidencia.
// Auto-chequeo: longitud mínima + palabras clave esperadas.
// cfg: {emoji,title,steps[],placeholder,minLen,keywords[],minKeywords,xp,doneKey,badge,countsPrompt,onValid}
function buildEvidence(cfg){
  const wrap = document.createElement('div');
  const xp = cfg.xp || EVID_XP;
  const minLen = cfg.minLen || 130;
  const already = me.missions_done?.includes(cfg.doneKey);
  wrap.innerHTML = `
    <div class="tile" style="border-color:rgba(246,196,83,.3)">
      <span class="pill gold" style="margin-bottom:10px">🎯 Reto práctico · usa Claude de verdad</span>
      <h3>${cfg.emoji||'🚀'} ${esc(cfg.title)}</h3>
      <ol style="margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:13.5px;line-height:1.75">
        ${cfg.steps.map(s=>`<li>${s}</li>`).join('')}</ol>
      <div class="hk-field" style="margin-top:14px">
        <label>Pega aquí la evidencia (lo que te respondió Claude)</label>
        <textarea class="evtx" rows="6" placeholder="${esc(cfg.placeholder||'Pega aquí la respuesta real de Claude…')}" ${already?'disabled':''}>${already?'✓ Evidencia ya validada en esta misión.':''}</textarea>
      </div>
      <div class="actbar">
        <button class="btn ${already?'ghost':'gold'} evbtn" ${already?'disabled':''}>${already?'✓ Reto completado':`✅ Validar evidencia (+${xp} XP)`}</button>
        <span class="hint">Mín. ${minLen} caracteres. El sistema verifica que sea real, no se puede inventar.</span>
      </div>
      <div class="q-fb"></div>
    </div>`;
  const btn = wrap.querySelector('.evbtn');
  const tx  = wrap.querySelector('.evtx');
  const fb  = wrap.querySelector('.q-fb');
  if(!already) btn.onclick = async (e)=>{
    const val = tx.value.trim();
    if(val.length < minLen){
      fb.className='q-fb show no';
      fb.textContent = `✗ Tu evidencia tiene ${val.length} caracteres; necesitas al menos ${minLen}. Haz la tarea en Claude y pega su respuesta completa.`;
      beep(300,.12); return;
    }
    const n = norm(val);
    const kws = cfg.keywords || [];
    const hits = kws.filter(k=>n.includes(norm(k)));
    const need = cfg.minKeywords || Math.min(2, kws.length);
    if(kws.length && hits.length < need){
      fb.className='q-fb show no';
      fb.textContent = '✗ La evidencia no parece corresponder al reto. Asegúrate de que tu tarea en Claude trate realmente sobre el tema indicado.';
      beep(300,.12); return;
    }
    btn.disabled = true; tx.disabled = true;
    btn.textContent = '✓ Reto completado'; btn.classList.remove('gold'); btn.classList.add('ghost');
    fb.className = 'q-fb show ok'; fb.textContent = '✓ ¡Evidencia válida! Excelente uso de Claude.';
    if(cfg.countsPrompt){ me.prompts_created = (me.prompts_created||0)+1; saveMe(); await sb.from('cap_players').update({prompts_created: me.prompts_created}).eq('id', me.id); }
    await award(cfg.doneKey, xp, e, 'Reto superado');
    if(cfg.badge) await grant(cfg.badge);
    cfg.onValid && cfg.onValid();
  };
  return wrap;
}

// Encabezado reutilizable para el bloque de quiz.
function quizHeading(text, pass, total){
  const h = document.createElement('div');
  h.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin:22px 0 10px';
  h.innerHTML = `<h3 style="font-size:16px;margin:0">🧠 ${esc(text)}</h3><span class="pill violet">Aprobar: ${pass}/${total}</span>`;
  return h;
}

// quiz jefe final (5 preguntas)
const BOSS_QUIZ = [
  {q:'¿Cuál es la mejor forma de obtener un buen resultado de Claude?', opts:['Darle contexto claro: rol, tarea y formato','Escribir solo una palabra','Mientras más vago, mejor'], a:0, fb:'Contexto + Tarea + Formato: la fórmula que siempre funciona.'},
  {q:'¿Dónde guardas documentos para que Claude los use en todas tus conversaciones de un tema?', opts:['En un Artifact','En un Project','En el historial del chat'], a:1, fb:'Los Projects tienen base de conocimiento e instrucciones fijas.'},
  {q:'¿Qué te permite construir una curva S o un checklist interactivo y compartirlo por enlace?', opts:['Cowork','Code','Artifacts'], a:2, fb:'Los Artifacts se ven en un panel y se publican con un enlace.'},
  {q:'¿Qué herramienta de escritorio ejecuta tareas de varios pasos con tus archivos y apps, sin programar?', opts:['Cowork','El Chat móvil','Projects'], a:0, fb:'Cowork es el agente de trabajo de la app de escritorio.'},
  {q:'Para usar Claude Code, ¿es obligatorio saber programar?', opts:['Sí, es solo para programadores','No, le describes lo que quieres en español'], a:1, fb:'Code escribe el código por ti a partir de tu pedido en lenguaje natural.'},
];

// ── Vista de una misión ───────────────────────────────────
// Cada misión = (1) intro breve, (2) QUIZ con puntaje real (solo correctas
// suman XP, hay umbral para aprobar) y (3) RETO PRÁCTICO con Claude validado
// por auto-chequeo. La misión se completa SOLO si aprueba el quiz Y entrega
// evidencia válida (tryCompleteMission).
function openMission(mid){
  currentMission = mid;
  const stage = $('#stage');
  const m = MISSIONS.find(x=>x.id===mid);
  const head = `<div class="navrow" style="margin:0 0 14px"><button class="btn ghost sm" id="backMap">← Mapa de misiones</button>
    <span class="pill violet">${m.icon} ${esc(m.name)}</span>${m.optional?'<span class="pill gold">Opcional</span>':''}</div>`;
  stage.innerHTML = head;
  const body = document.createElement('div');
  if(m.optional){
    body.innerHTML = `<div class="note warn" style="margin-bottom:14px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
      <p><b>Misión opcional (bonus).</b> El reto práctico usa la <b>app de escritorio de Claude</b> (Cowork/Code). Si solo tienes el chat web, puedes responder el quiz y dejar el reto para después — ¡no afecta completar la capacitación!</p></div>`;
  }
  stage.appendChild(body);

  // Helper: arma la sección de quiz con encabezado + umbral, marca quizpass al aprobar.
  function mountQuiz(intro, qs, pass, badgeOnPass){
    body.insertAdjacentHTML('beforeend', intro);
    body.appendChild(quizHeading('Comprueba lo que aprendiste', pass, qs.length));
    const passNote = document.createElement('div');
    body.appendChild(buildQuiz(qs, 'q:'+mid, async (right,total)=>{
      passNote.className = 'note ' + (right>=pass ? '' : 'warn');
      passNote.style.marginTop = '4px';
      if(right>=pass){
        passNote.innerHTML = `<p>✅ <b>Quiz aprobado (${right}/${total}).</b> Ahora completa el reto práctico de abajo para terminar la misión.</p>`;
        const fresh = await markDone('quizpass:'+mid);
        if(fresh && badgeOnPass) await grant(badgeOnPass);
        await tryCompleteMission(mid, MISSION_BADGE[mid]);
      } else {
        passNote.innerHTML = `<p>📚 Obtuviste ${right}/${total}. Necesitas ${pass} para aprobar el quiz. Repasa la teoría de arriba y vuelve a intentarlo más tarde.</p>`;
      }
    }));
    body.appendChild(passNote);
  }

  if(mid==='m0'){
    mountQuiz(`<div class="grid2" style="margin-bottom:16px">
      <div class="tile"><div class="ic">🧠</div><h3>¿Qué es Claude?</h3><p>Un asistente de IA que entiende lenguaje natural. Le escribes como a un colega experto y te ayuda a pensar, redactar, analizar y crear.</p></div>
      <div class="tile"><div class="ic">🔐</div><h3>Úsalo con cuidado</h3><ul class="clean"><li>No pegues datos sensibles de clientes sin autorización.</li><li>Verifica cifras y datos críticos.</li><li>Tú decides; Claude propone.</li></ul></div>
    </div>`, [
      {q:'¿Cómo le hablas a Claude para sacarle el máximo?', opts:['Como a un colega experto, con contexto','Con comandos secretos','Solo con una palabra'], a:0, fb:'Contexto claro = mejores respuestas.'},
      {q:'¿Qué deberías evitar al usar IA en el trabajo?', opts:['Pegar datos sensibles sin autorización','Pedirle que resuma','Darle contexto'], a:0, fb:'Cuida la confidencialidad de la información del grupo.'},
      {q:'¿Quién toma la decisión final?', opts:['La IA siempre','Tú: Claude propone, tú decides','Nadie'], a:1, fb:'Tú tienes el criterio; Claude es tu copiloto.'},
    ], 2);
    body.appendChild(buildEvidence({
      emoji:'💬', title:'Pregúntale a Claude qué es y para qué sirve',
      steps:[
        `Abre Claude y escríbele: <b>"Trabajo en el área de ${esc(me.area||'mi empresa')}. Explícame en 3 puntos concretos cómo me puedes ayudar en mi día a día."</b>`,
        'Lee su respuesta.',
        'Pega aquí la respuesta completa que te dio Claude.',
      ],
      placeholder:'Pega aquí los 3 puntos que te respondió Claude…',
      minLen:140, keywords:['claude','ayud','trabajo','area','tarea','propon','analiz','puedo','puedes'], minKeywords:2,
      doneKey:'ev:m0', onValid:()=> tryCompleteMission('m0', MISSION_BADGE.m0),
    }));
  }
  else if(mid==='m1'){
    mountQuiz(`<div class="tile" style="margin-bottom:16px"><div class="ic">✍️</div><h3>La fórmula de un buen prompt</h3>
      <p><b>Contexto + Tarea + Formato.</b> Dile a Claude quién eres y el escenario (contexto), qué quieres que haga (tarea) y cómo quieres la respuesta (formato: lista, tabla, correo, etc.).</p></div>`, [
      {q:'¿Qué tiene un prompt ganador?', opts:['Contexto, tarea y formato claros','Solo una palabra suelta','Cuanto más vago mejor'], a:0, fb:'Contexto + Tarea + Formato: la fórmula que siempre funciona.'},
      {q:'¿Qué pides al indicar el "formato"?', opts:['Cómo quieres la respuesta: tabla, lista, correo…','El color de la pantalla','Nada, da igual'], a:0, fb:'El formato define la forma de la respuesta.'},
    ], 2, 'primer-prompt');
    body.appendChild(buildEvidence({
      emoji:'🎯', title:'Escribe TU propio prompt con la fórmula y pruébalo',
      steps:[
        'Piensa en una tarea real de tu día (un correo, un resumen, un análisis).',
        'Escríbele a Claude un prompt que incluya <b>contexto + tarea + formato</b>.',
        'Pega aquí <b>tu prompt</b> y la respuesta que te dio Claude.',
      ],
      placeholder:'Mi prompt:\n"Eres… (contexto). Necesito que… (tarea). Dámelo como… (formato)."\n\nRespuesta de Claude:\n…',
      minLen:160, keywords:['eres','necesito','contexto','tarea','formato','dame','lista','tabla','correo','resume','analiza'], minKeywords:2,
      doneKey:'ev:m1', badge:'primer-prompt', countsPrompt:true,
      onValid:()=> tryCompleteMission('m1', MISSION_BADGE.m1),
    }));
  }
  else if(mid==='m2'){
    mountQuiz(`<div class="tile" style="margin-bottom:16px"><div class="ic">📁</div><h3>Projects: memoria de un tema</h3>
      <p>Un Project guarda <b>documentos de referencia</b> e <b>instrucciones fijas</b> (rol y tono). Así, en cada conversación de ese tema, Claude ya conoce tu contexto sin que se lo repitas.</p></div>`, [
      {q:'¿Para qué sirve un Project?', opts:['Guardar docs e instrucciones fijas de un tema','Cambiar el idioma','Borrar el historial'], a:0, fb:'Los Projects tienen base de conocimiento e instrucciones fijas.'},
      {q:'¿Qué ventaja da frente a un chat suelto?', opts:['Claude recuerda el contexto del tema siempre','Responde más lento','No tiene ventaja'], a:0, fb:'No repites el contexto en cada conversación.'},
    ], 2, 'detective');
    body.appendChild(buildEvidence({
      emoji:'🗂️', title:'Diseña un Project para tu área (con ayuda de Claude)',
      steps:[
        'Pídele a Claude: <b>"Ayúdame a diseñar un Project para mi área. Propón nombre, instrucciones fijas y qué 3 documentos debería subir."</b>',
        'Revisa su propuesta.',
        'Pega aquí el diseño del Project que armaron juntos.',
      ],
      placeholder:'Nombre del Project:\nInstrucciones fijas (rol/tono):\nDocumentos a subir:\n…',
      minLen:160, keywords:['project','instruccion','document','nombre','rol','subir','base','contexto'], minKeywords:2,
      doneKey:'ev:m2', onValid:()=> tryCompleteMission('m2', MISSION_BADGE.m2),
    }));
  }
  else if(mid==='m3'){
    mountQuiz(`<div class="tile" style="margin-bottom:16px"><div class="ic">🎨</div><h3>Artifacts: crea cosas reales</h3>
      <p>Un Artifact es algo que Claude <b>construye en un panel aparte</b> y puedes ver, editar y <b>compartir por enlace</b>: un documento, una tabla, una calculadora, un checklist interactivo, una mini-web.</p></div>`, [
      {q:'¿Qué es un Artifact?', opts:['Algo que Claude crea en un panel y compartes por enlace','Un tipo de error','Una contraseña'], a:0, fb:'Los Artifacts se ven en un panel y se publican con un enlace.'},
      {q:'¿Cuál de estos puede ser un Artifact?', opts:['Un checklist interactivo o una calculadora','El brillo del monitor','Tu correo personal'], a:0, fb:'Documentos, tablas, calculadoras, mini-webs… todo eso son Artifacts.'},
    ], 2);
    body.appendChild(buildEvidence({
      emoji:'🛠️', title:'Crea un Artifact útil para tu trabajo',
      steps:[
        `Pídele a Claude que cree un Artifact útil para tu área (${esc(me.area||'tu trabajo')}). Ejemplos: una checklist interactiva, una calculadora, una tabla o un documento que uses de verdad.`,
        'Mira cómo aparece en el panel de Artifacts.',
        'Pega aquí lo que generó Claude (el contenido del Artifact).',
      ],
      placeholder:'Pega aquí el contenido del Artifact que creó Claude…',
      minLen:150, keywords:['checklist','tabla','calcula','document','revis','paso','lista','plantilla','formato','herramienta'], minKeywords:2,
      doneKey:'ev:m3', onValid:()=> tryCompleteMission('m3', MISSION_BADGE.m3),
    }));
  }
  else if(mid==='m4'){
    mountQuiz(`<div class="tile" style="margin-bottom:14px"><div class="ic">🤖</div><h3>Cowork: tu agente de escritorio</h3>
      <p>Es el agente de la app de escritorio. Ejecuta tareas de varios pasos usando tus archivos y apps — sin que programes nada. Tú describes el objetivo, él lo hace.</p></div>
      <table class="cmp" style="margin-bottom:8px"><tr><th>Herramienta</th><th>Para qué sirve</th></tr>
      <tr><td>💬 Chat</td><td>Preguntas y exploración rápida</td></tr>
      <tr><td>📁 Project</td><td>Memoria de un tema (docs + instrucciones)</td></tr>
      <tr><td>🎨 Artifact</td><td>Crear cosas compartibles por enlace</td></tr>
      <tr><td>🤖 Cowork</td><td>Ejecutar tareas multi-paso con tus apps</td></tr></table>`, [
      {q:'¿Qué hace especial a Cowork?', opts:['Ejecuta tareas de varios pasos con tus archivos y apps','Solo chatea','Solo escribe código'], a:0, fb:'Cowork actúa por ti en tu escritorio.'},
      {q:'¿Necesitas programar para usar Cowork?', opts:['Sí, es solo para programadores','No, describes el objetivo en español'], a:1, fb:'Le hablas en lenguaje natural.'},
      {q:'¿Cuál NO es una tarea típica de Cowork?', opts:['Organizar archivos y armar un reporte','Recorrer varias apps por ti','Apagar físicamente una máquina'], a:2, fb:'Cowork trabaja con tus archivos y apps, no con hardware físico.'},
    ], 2);
    body.appendChild(buildEvidence({
      emoji:'⚙️', title:'Define una tarea multi-paso para Cowork',
      steps:[
        'Pídele a Claude: <b>"Describe paso a paso una tarea de mi trabajo que Cowork podría hacer por mí usando mis archivos y apps."</b>',
        'Revisa los pasos que propone.',
        'Pega aquí la tarea de varios pasos que armaron.',
      ],
      placeholder:'Tarea para Cowork:\nPaso 1…\nPaso 2…\nPaso 3…',
      minLen:150, keywords:['cowork','paso','archivo','app','tarea','reporte','organiz','automatiz'], minKeywords:2,
      doneKey:'ev:m4', onValid:()=> tryCompleteMission('m4', MISSION_BADGE.m4),
    }));
  }
  else if(mid==='m5'){
    // Quiz jefe: decisión de herramienta (4) + conocimiento general (los 5 del BOSS_QUIZ).
    const FINAL_QUIZ = [
      {q:'Necesitas que Claude recuerde el contexto de un tema en todas tus conversaciones. ¿Qué usas?', opts:['Un Project','Un Artifact','Nada, lo repites cada vez'], a:0, fb:'Los Projects guardan contexto e instrucciones fijas.'},
      {q:'Quieres una calculadora compartible por enlace. ¿Qué usas?', opts:['Cowork','Un Artifact','El Chat normal'], a:1, fb:'Los Artifacts se publican con un enlace.'},
      {q:'Quieres que ejecute una tarea de varios pasos con tus archivos y apps. ¿Qué usas?', opts:['Cowork','Un Project','Un Artifact'], a:0, fb:'Cowork es el agente de escritorio.'},
      {q:'Para usar Claude Code, ¿hace falta saber programar?', opts:['Sí, solo para programadores','No, le describes lo que quieres en español'], a:1, fb:'Code escribe el código a partir de tu pedido en lenguaje natural.'},
      ...BOSS_QUIZ,
    ];
    mountQuiz(`<div class="tile" style="margin-bottom:14px"><div class="ic">⌨️</div><h3>Claude Code (sin saber programar)</h3>
      <p>Le describes lo que quieres en español y escribe el código por ti. Ideal para automatizar y crear herramientas a medida. Esta es la misión final: demuestra todo lo aprendido.</p></div>
      <h3 style="margin:0 0 4px;font-size:16px">👑 Quiz Jefe Final</h3>`, FINAL_QUIZ, 7, 'estratega');
    body.appendChild(buildEvidence({
      emoji:'🚀', title:'Reto final: automatiza algo de tu trabajo con Claude',
      steps:[
        'Elige una tarea repetitiva de tu trabajo.',
        'Pídele a Claude (Chat, Cowork o Code) que te ayude a automatizarla o crear una herramienta para ella.',
        'Pega aquí qué le pediste y qué te entregó Claude.',
      ],
      placeholder:'Tarea a automatizar:\nLo que le pedí a Claude:\nLo que me entregó:\n…',
      minLen:170, keywords:['automatiz','claude','code','cowork','tarea','herramienta','repetit','script','reporte'], minKeywords:2,
      doneKey:'ev:m5', onValid:()=> tryCompleteMission('m5', MISSION_BADGE.m5),
    }));
  }

  $('#backMap').onclick = ()=>{ renderPhase(); checkAllMissions(); };
}

// Insignia que otorga completar cada misión (al cumplir quiz + evidencia).
// Solo claves válidas de BADGES; null = sin insignia extra (grant() ignora null).
const MISSION_BADGE = { m0:null, m1:'primer-prompt', m2:'detective', m3:null, m4:null, m5:'prompt-ninja' };

async function checkAllMissions(){
  if(!me) return;
  // La insignia "Claude Expert" se logra completando las misiones CORE
  // (las opcionales Cowork/Code son bonus y no bloquean a quien solo tiene chat).
  const coreDone = CORE_MISSIONS.every(m => me.missions_done?.includes('mission:'+m.id));
  if(coreDone) await grant('claude-expert');
}

// ============================================================
//  DIAGNÓSTICO PRE / POST — mide aprendizaje real
//  Las MISMAS preguntas al inicio (sin nota) y al cierre (con XP).
//  La app calcula cuánto mejoró cada persona y el grupo.
// ============================================================
const DIAG_QUIZ = [
  {q:'¿Cuál es la mejor forma de pedirle algo a Claude?', opts:['Darle contexto: quién eres, qué tarea y en qué formato','Escribir una sola palabra','Mientras más vago, mejor'], a:0},
  {q:'Al usar IA con información del trabajo, ¿qué debes cuidar?', opts:['No pegar datos sensibles sin autorización','Nada, todo se puede pegar','Pegar contraseñas para que ayude mejor'], a:0},
  {q:'¿Para qué sirve un "Project" en Claude?', opts:['Guardar documentos e instrucciones fijas de un tema','Cambiar el color de la app','Borrar el historial'], a:0},
  {q:'¿Qué es un "Artifact"?', opts:['Algo que Claude crea en un panel y se comparte por enlace','Un error del sistema','Una contraseña temporal'], a:0},
  {q:'¿Quién toma la decisión final sobre lo que propone Claude?', opts:['Tú: Claude propone, tú decides','La IA siempre','Nadie'], a:0},
  {q:'Para sacarle provecho a Claude, ¿es obligatorio saber programar?', opts:['No, le hablas en español natural','Sí, solo es para programadores','Solo con comandos secretos'], a:0},
];
const DIAG_XP = 6; // XP por acierto SOLO en el diagnóstico final

// reveal=muestra correctas/feedback · awardXp=suma XP por acierto
function buildDiagQuiz(reveal, awardXp, keyPrefix, onComplete){
  const wrap = document.createElement('div');
  let answered = 0, right = 0;
  wrap.innerHTML = DIAG_QUIZ.map((q,qi)=>`
    <div class="tile" style="margin-bottom:12px" data-qi="${qi}">
      <h3 style="font-size:15px">${qi+1}. ${esc(q.q)}</h3>
      <div class="opts">${q.opts.map((o,oi)=>`<button class="q-opt" data-oi="${oi}">${esc(o)}</button>`).join('')}</div>
      ${reveal?'<div class="q-fb"></div>':''}
    </div>`).join('');
  wrap.querySelectorAll('[data-qi]').forEach(block=>{
    const qi = +block.dataset.qi; const q = DIAG_QUIZ[qi];
    block.querySelectorAll('.q-opt').forEach(btn=>{
      btn.onclick = async (e)=>{
        if(block.dataset.locked) return; block.dataset.locked='1';
        const oi = +btn.dataset.oi; const ok = oi===q.a;
        block.querySelectorAll('.q-opt').forEach(b=>b.disabled=true);
        if(reveal){
          block.querySelectorAll('.q-opt').forEach((b,bi)=>{ if(bi===q.a) b.classList.add('correct'); });
          if(!ok) btn.classList.add('wrong');
          const fb = block.querySelector('.q-fb');
          fb.className = 'q-fb show ' + (ok?'ok':'no');
          fb.textContent = ok ? `✓ ¡Correcto! +${DIAG_XP} XP` : '✗ La respuesta correcta está marcada en verde.';
          if(!ok) beep(300,.12);
        } else {
          btn.classList.add('chosen');
        }
        answered++; if(ok) right++;
        if(ok && awardXp) await award(keyPrefix+':'+qi, DIAG_XP, e);
        if(answered===DIAG_QUIZ.length) onComplete(right, DIAG_QUIZ.length);
      };
    });
  });
  return wrap;
}

function renderDiagnostic(mode){
  const stage = $('#stage'); if(!stage || !me) return;
  const isPre = mode==='pre';
  const scoreKey = isPre ? 'pretest_score' : 'posttest_score';
  const total = DIAG_QUIZ.length;

  // Ya respondió: pantalla de espera + (en el final) la mejora.
  if(me[scoreKey]!=null){
    let extra = '';
    if(!isPre && me.pretest_score!=null){
      const d = me.posttest_score - me.pretest_score;
      const msg = d>0 ? `📈 ¡Subiste <b>${d}</b> ${d===1?'punto':'puntos'}! Eso es aprendizaje real.`
                : d===0 ? '¡Mantuviste tu nivel! 💪' : '¡Gracias por participar!';
      extra = `<div class="note" style="margin-top:16px"><p>Empezaste con <b>${me.pretest_score}/${total}</b> y terminaste con <b>${me.posttest_score}/${total}</b>. ${msg}</p></div>`;
    }
    stage.innerHTML = `<div class="card waitbox"><div class="spin"></div>
      <h2 style="font-size:22px">${isPre?'¡Diagnóstico inicial enviado! ✅':'¡Diagnóstico final enviado! 🏁'}</h2>
      <p class="lead" style="margin-top:8px">Tu puntaje: <b>${me[scoreKey]}/${total}</b>. ${isPre?'Espera a que el facilitador inicie las misiones.':'¡Mira el podio cuando el facilitador lo abra!'}</p>
      ${extra}</div>`;
    return;
  }

  const head = isPre
    ? `<div class="mission-head"><span class="big">🧪</span><div><span class="eyebrow">Antes de empezar</span>
       <h1 style="font-size:clamp(22px,4vw,30px)">Diagnóstico inicial</h1></div></div>
       <div class="note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
       <p><b>Sin nota y sin presión.</b> Solo queremos saber tu punto de partida. Responde con lo que sepas hoy — al final compararemos cuánto avanzaste. 💪</p></div>`
    : `<div class="mission-head"><span class="big">🏁</span><div><span class="eyebrow">Para cerrar</span>
       <h1 style="font-size:clamp(22px,4vw,30px)">Diagnóstico final</h1></div></div>
       <div class="note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>
       <p><b>¡Demuestra lo aprendido!</b> Son las mismas preguntas del inicio. Cada acierto suma XP y veremos cuánto mejoraste. 🚀</p></div>`;
  stage.innerHTML = head;
  const box = document.createElement('div'); box.style.marginTop = '14px';
  box.appendChild(buildDiagQuiz(!isPre, !isPre, 'post', async (right)=>{
    me[scoreKey] = right; saveMe();
    await sb.from('cap_players').update({ [scoreKey]: right, last_seen:new Date().toISOString() }).eq('id', me.id);
    confetti(isPre?40:130);
    if(!isPre) beep(880,.18);
    setTimeout(()=>renderDiagnostic(mode), isPre?450:1600);
  }));
  stage.appendChild(box);
}

// ============================================================
//  FASES (controladas por el facilitador vía cap_session)
// ============================================================
function renderPhase(){
  const stage = $('#stage'); if(!stage || !me) return;
  const phase = session?.phase || 'lobby';

  if(phase === 'lobby'){
    stage.innerHTML = `<div class="card waitbox"><div class="spin"></div>
      <h2 style="font-size:24px">¡Estás dentro, ${esc(me.name.split(' ')[0])}! 🎉</h2>
      <p class="lead" style="max-width:420px;margin:10px auto 0">Espera a que el facilitador inicie la capacitación. Mientras tanto, mira cómo se llena el ranking en vivo →</p>
      <div style="margin-top:18px"><span class="pill teal">Conectados: <b id="lobbyCount">${players.length}</b></span></div></div>`;
  }
  else if(phase === 'diagnostic'){ renderDiagnostic('pre'); }
  else if(phase === 'missions'){
    stage.innerHTML = renderMissionMap();
    stage.querySelectorAll('.mtile').forEach(t=> t.onclick = ()=> openMission(t.dataset.m));
  }
  else if(phase === 'teams'){ renderTeamView(); }
  else if(phase === 'hackathon'){ renderHackathon(); }
  else if(phase === 'posttest'){ renderDiagnostic('post'); }
  else if(phase === 'podium'){ showPodium(); }
}

// ── Vista de equipo ───────────────────────────────────────
function renderTeamView(){
  const stage = $('#stage');
  myTeam = teams.find(t => t.id === me.team_id);
  if(!myTeam){
    stage.innerHTML = `<div class="card waitbox"><div class="spin"></div>
      <h2 style="font-size:22px">Formando equipos… 🛡️</h2>
      <p class="lead" style="margin-top:8px">El facilitador está armando los equipos. ¡Prepárate para el hackathon!</p></div>`;
    return;
  }
  const mates = players.filter(p=>p.team_id===myTeam.id);
  stage.innerHTML = `
    <div class="teamcard card" style="background:linear-gradient(160deg,${myTeam.color}22,rgba(255,255,255,.02));border-color:${myTeam.color}66">
      <div class="em">${myTeam.emblem}</div>
      <span class="eyebrow" style="justify-content:center">Tu equipo</span>
      <h2 style="color:${myTeam.color}">${esc(myTeam.name)}</h2>
      <div class="team-members">${mates.map(p=>`<span class="m"><img src="${avatarUrl(p.avatar)}">${esc(p.name.split(' ')[0])}</span>`).join('')}</div>
    </div>
    <div class="note" style="margin-top:18px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
      <p><b>Reto asignado: ${esc(myTeam.challenge_title)}</b><br>${esc(myTeam.challenge)}</p></div>
    <p class="lead" style="margin-top:16px">Reúnete con tu equipo. Cuando el facilitador abra el <b>Hackathon Express</b>, podrás entregar su propuesta aquí. ⏱️ 15-20 min · presentación de 90 s.</p>`;
}

// ── Hackathon ─────────────────────────────────────────────
function renderHackathon(){
  const stage = $('#stage');
  myTeam = teams.find(t => t.id === me.team_id);
  if(!myTeam){ stage.innerHTML = `<div class="card waitbox"><p class="lead">No estás asignado a un equipo todavía.</p></div>`; return; }
  const sub = myTeam.submission || {};
  const submitted = !!sub.nombre;
  stage.innerHTML = `
    <div class="mission-head"><span class="big">${myTeam.emblem}</span>
      <div><span class="eyebrow">Hackathon Express · ${esc(myTeam.name)}</span>
      <h1 style="font-size:clamp(22px,4vw,30px)">${esc(myTeam.challenge_title)}</h1></div></div>
    <div class="note warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
      <p>${esc(myTeam.challenge)}</p></div>
    <div class="card" style="margin-top:16px">
      <div class="hk-field"><label>💡 Nombre del negocio / idea</label><input id="hkNombre" maxlength="60" value="${esc(sub.nombre||'')}" placeholder="Ej. FríoExpress"/></div>
      <div class="hk-field"><label>🎯 Propuesta de valor (¿qué problema resuelven y cómo?)</label><textarea id="hkValor" rows="3" placeholder="En 1-2 frases…">${esc(sub.valor||'')}</textarea></div>
      <div class="hk-field"><label>🧠 Estrategia / modelo de negocio</label><textarea id="hkEstrategia" rows="3" placeholder="Cómo ganan dinero y crecen…">${esc(sub.estrategia||'')}</textarea></div>
      <div class="hk-field"><label>🚀 Plan de lanzamiento (primeros pasos)</label><textarea id="hkPlan" rows="3" placeholder="3 acciones concretas…">${esc(sub.plan||'')}</textarea></div>
      <div class="hk-field"><label>🛠️ ¿Cómo usaron Claude? (herramientas y prompts)</label><textarea id="hkClaude" rows="2" placeholder="Chat, Projects, Artifacts, Cowork, Code…">${esc(sub.herramientas||'')}</textarea></div>
      <button class="btn gold" id="hkSubmit" style="width:100%;justify-content:center">${submitted?'✓ Actualizar entrega (+50 XP equipo)':'🚀 Entregar propuesta (+50 XP equipo)'}</button>
      <p id="hkMsg" style="text-align:center;font-size:13px;color:var(--green);margin:10px 0 0;display:${submitted?'block':'none'}">✓ Propuesta entregada. ¡Pueden seguir editando!</p>
    </div>`;
  $('#hkSubmit').onclick = submitHackathon;
}
async function submitHackathon(e){
  const payload = {
    nombre: $('#hkNombre').value.trim(),
    valor: $('#hkValor').value.trim(),
    estrategia: $('#hkEstrategia').value.trim(),
    plan: $('#hkPlan').value.trim(),
    herramientas: $('#hkClaude').value.trim(),
    by: me.name, at: new Date().toISOString(),
  };
  if(!payload.nombre || !payload.valor){ toast('⚠️','Faltan datos','Pon al menos nombre y propuesta de valor'); return; }
  $('#hkSubmit').disabled = true;
  await sb.from('cap_teams').update({ submission: payload, updated_at: new Date().toISOString() }).eq('id', myTeam.id);
  myTeam.submission = payload;
  $('#hkMsg').style.display='block';
  $('#hkSubmit').disabled = false;
  $('#hkSubmit').textContent = '✓ Actualizar entrega (+50 XP equipo)';
  await award('hackathon-submit', 50, e, '¡Propuesta entregada!');
  await grant('innovador');
  confetti(120);
}

// ============================================================
//  PODIO FINAL
// ============================================================
function showPodium(){
  show('podium');
  const sorted = [...players].sort((a,b)=>b.xp-a.xp);
  const top3 = sorted.slice(0,3);
  const order = [1,0,2]; // 2º, 1º, 3º visual
  $('#podTop3').innerHTML = order.map(rank=>{
    const p = top3[rank]; if(!p) return '';
    const cls = rank===0?'p1':rank===1?'p2':'p3';
    const medal = rank===0?'🥇':rank===1?'🥈':'🥉';
    return `<div class="pcol ${cls}"><div class="medal">${medal}</div>
      <img class="av" src="${avatarUrl(p.avatar)}" alt="">
      <div class="nm">${esc(p.name)}</div><div class="pts">${p.xp} XP</div>
      <div class="pedestal"><div style="font-size:24px">${rank+1}°</div></div></div>`;
  }).join('');
  $('#podRest').innerHTML = sorted.slice(3,10).map((p,i)=>`
    <div class="lrow"><div class="pos">${i+4}</div><img class="av" src="${avatarUrl(p.avatar)}">
    <div class="nm">${esc(p.name)} <span class="lvtag">· ${esc(p.area||'')}</span></div><div class="pts">${p.xp} XP</div></div>`).join('');

  const tsorted = [...teams].sort((a,b)=>(b.total_score||0)-(a.total_score||0));
  const torder = [1,0,2];
  $('#podTeams').innerHTML = tsorted.length ? torder.map(rank=>{
    const t = tsorted[rank]; if(!t) return '';
    const cls = rank===0?'p1':rank===1?'p2':'p3';
    return `<div class="pcol ${cls}"><div class="medal">${t.emblem}</div>
      <div class="nm" style="color:${t.color}">${esc(t.name)}</div><div class="pts">${(t.total_score||0).toFixed(1)} pts</div>
      <div class="pedestal"><div style="font-size:24px">${rank+1}°</div></div></div>`;
  }).join('') : '<p class="dim" style="text-align:center">No se jugó el hackathon.</p>';

  const totalXp = players.reduce((s,p)=>s+p.xp,0);
  const avg = players.length ? Math.round(totalXp/players.length) : 0;
  const missionsCompleted = players.reduce((s,p)=>s+(p.missions_done?.filter(k=>k.startsWith('mission:')).length||0),0);
  const prompts = players.reduce((s,p)=>s+(p.prompts_created||0),0);
  const T = DIAG_QUIZ.length;
  const both = players.filter(p=>p.pretest_score!=null && p.posttest_score!=null);
  const stats = [
    [players.length,'Participantes'],
    [avg,'XP promedio'],
    [missionsCompleted,'Misiones completadas'],
    [prompts,'Prompts creados'],
    [teams.length,'Equipos'],
  ];
  if(both.length){
    const aPre = both.reduce((s,p)=>s+p.pretest_score,0)/both.length;
    const aPost = both.reduce((s,p)=>s+p.posttest_score,0)/both.length;
    const pct = aPre>0 ? Math.round(((aPost-aPre)/aPre)*100) : (aPost>0?100:0);
    stats.push([`${aPre.toFixed(1)} → ${aPost.toFixed(1)}`,`Conocimiento (sobre ${T})`]);
    stats.push([`${pct>=0?'+':''}${pct}%`,'📈 Aprendimos juntos']);
  }
  $('#podStats').innerHTML = stats.map(([n,l])=>`<div class="statcard"><div class="n">${n}</div><small>${l}</small></div>`).join('');
  confetti(200); beep(880,.2); setTimeout(()=>confetti(160),500); setTimeout(()=>confetti(160),1100);
}

// ============================================================
//  PARTICIPANTE: arranque + realtime + heartbeat
// ============================================================
async function startPlayer(){
  show('app');
  renderHUD(); renderBadges();
  await refreshSession();
  await refreshPlayers();
  await refreshTeams();
  renderPhase();
  subscribeRealtime();
  startHeartbeat();
}

let hbTimer = null;
function startHeartbeat(){
  clearInterval(hbTimer);
  const ping = ()=> sb.from('cap_players').update({ last_seen: new Date().toISOString() }).eq('id', me.id);
  ping(); hbTimer = setInterval(ping, 20000);
}

async function refreshSession(){
  const { data } = await sb.from('cap_session').select('*').eq('id',1).maybeSingle();
  session = data || { phase:'lobby', teams_generated:false, hackathon_open:false };
}
async function refreshPlayers(){
  const { data } = await sb.from('cap_players').select('*').order('xp',{ascending:false});
  players = data || [];
  // sync my own team_id from server
  if(me){ const mine = players.find(p=>p.id===me.id); if(mine){ me.team_id = mine.team_id; saveMe(); } }
  if(ROLE==='host') renderHostTable(); else renderRanking();
}
async function refreshTeams(){
  const { data } = await sb.from('cap_teams').select('*').order('id');
  teams = data || [];
}

let lastPhase = null;
function onPhaseMaybeChanged(){
  if(session?.phase !== lastPhase){
    lastPhase = session?.phase;
    if(ROLE==='host'){ renderHostPhase(); }
    else { renderPhase(); }
  }
}

let rtDebounce = null;
let rtSubscribed = false;
function subscribeRealtime(){
  if(rtSubscribed) return;
  rtSubscribed = true;
  sb.channel('cap-players')
    .on('postgres_changes', { event:'*', schema:'public', table:'cap_players' }, ()=>{
      clearTimeout(rtDebounce); rtDebounce = setTimeout(async ()=>{ await refreshPlayers(); if(session?.phase==='lobby'){ const lc=$('#lobbyCount'); if(lc) lc.textContent=players.length; } }, 250);
    }).subscribe();
  sb.channel('cap-teams')
    .on('postgres_changes', { event:'*', schema:'public', table:'cap_teams' }, async ()=>{
      await refreshTeams();
      if(ROLE==='host') renderHostTeams();
      else if(['teams','hackathon'].includes(session?.phase)) renderPhase();
    }).subscribe();
  sb.channel('cap-session')
    .on('postgres_changes', { event:'*', schema:'public', table:'cap_session' }, async ()=>{
      await refreshSession(); onPhaseMaybeChanged();
      if(ROLE==='host') renderHostPhase();
    }).subscribe();
}

// ============================================================
//  FACILITADOR (HOST)
// ============================================================
const PHASES = [
  { k:'lobby',      label:'Lobby',              next:'diagnostic', nextLabel:'🧪 Diagnóstico inicial' },
  { k:'diagnostic', label:'Diagnóstico inicial', next:'missions',  nextLabel:'▶ Iniciar misiones' },
  { k:'missions',   label:'Misiones',          next:'teams',      nextLabel:'🛡️ Pasar a equipos' },
  { k:'teams',      label:'Equipos',           next:'hackathon',  nextLabel:'🚀 Abrir Hackathon' },
  { k:'hackathon',  label:'Hackathon',         next:'posttest',   nextLabel:'🏁 Diagnóstico final' },
  { k:'posttest',   label:'Diagnóstico final', next:'podium',     nextLabel:'🏆 Cerrar y ver podio' },
  { k:'podium',     label:'Podio',             next:null,         nextLabel:'' },
];

async function bootHost(){
  ROLE='host'; show('host');
  await refreshSession(); await refreshPlayers(); await refreshTeams();
  renderHostPhase(); renderHostStats(); renderHostTable(); renderHostTeams(); renderHostQR();
  subscribeRealtime();
  setInterval(()=>{ refreshPlayers(); renderHostStats(); }, 8000);
}

function renderHostPhase(){
  const phase = session?.phase || 'lobby';
  lastPhase = phase;
  $('#hostPhase').textContent = 'Fase: ' + (PHASES.find(p=>p.k===phase)?.label || phase);
  const ph = PHASES.find(p=>p.k===phase);
  const ctrls = $('#hostCtrls');
  let html = '';
  if(ph?.next) html += `<button class="btn violet" id="hostNext">${ph.nextLabel}</button>`;
  if(phase==='teams' && !session.teams_generated) html += `<button class="btn gold" id="hostGenTeams">🎲 Generar 5 equipos al azar</button>`;
  if(phase==='teams' && session.teams_generated) html += `<span class="pill teal">✓ Equipos generados</span>`;
  html += `<button class="btn ghost sm" id="hostReset">↺ Reiniciar todo</button>`;
  ctrls.innerHTML = html;

  if($('#hostNext')) $('#hostNext').onclick = ()=> hostAdvance(ph.next);
  if($('#hostGenTeams')) $('#hostGenTeams').onclick = hostGenerateTeams;
  if($('#hostReset')) $('#hostReset').onclick = hostReset;

  renderHostStats(); renderHostTeams();
  $('#hostQrCard').classList.toggle('hidden', !['lobby','diagnostic'].includes(phase));
}

async function hostAdvance(next){
  if(next==='teams' && !session.teams_generated){
    // ok, host can generate after
  }
  await sb.from('cap_session').update({ phase: next, updated_at:new Date().toISOString() }).eq('id',1);
  await refreshSession(); renderHostPhase();
}

async function hostGenerateTeams(){
  await refreshPlayers();
  if(players.length < 2){ alert('Necesitas al menos 2 participantes.'); return; }
  // crea/asegura 5 equipos
  const wanted = Math.min(5, Math.max(2, Math.ceil(players.length/4)));
  // upsert team presets (ids 1..wanted)
  for(let i=0;i<wanted;i++){
    const p = TEAM_PRESETS[i];
    await sb.from('cap_teams').upsert({
      id: i+1, name:p.name, color:p.color, emblem:p.emblem,
      challenge:p.challenge, challenge_title:p.challenge_title,
      submission:{}, score_tools:0, score_strategy:0, score_quality:0, total_score:0,
      updated_at:new Date().toISOString()
    });
  }
  // limpia equipos sobrantes
  await sb.from('cap_teams').delete().gt('id', wanted);
  // shuffle players y asigna round-robin
  const shuffled = [...players].sort(()=>Math.random()-0.5);
  for(let i=0;i<shuffled.length;i++){
    const tid = (i % wanted) + 1;
    await sb.from('cap_players').update({ team_id: tid }).eq('id', shuffled[i].id);
  }
  await sb.from('cap_session').update({ teams_generated:true, updated_at:new Date().toISOString() }).eq('id',1);
  await refreshSession(); await refreshPlayers(); await refreshTeams();
  renderHostPhase(); renderHostTeams();
  toast('🛡️','Equipos generados',`${wanted} equipos listos`);
}

async function hostReset(){
  if(!confirm('¿Reiniciar TODO? Se borran jugadores, equipos y progreso.')) return;
  await sb.from('cap_players').delete().neq('id','');
  await sb.from('cap_teams').delete().neq('id',0);
  await sb.from('cap_session').update({ phase:'lobby', teams_generated:false, hackathon_open:false, current_mission:0, updated_at:new Date().toISOString() }).eq('id',1);
  await refreshSession(); await refreshPlayers(); await refreshTeams();
  renderHostPhase(); renderHostStats(); renderHostTable(); renderHostTeams();
  toast('↺','Reiniciado','Listo para una nueva sesión');
}

function isOnline(p){ return p.last_seen && (Date.now() - new Date(p.last_seen).getTime() < 45000); }

function renderHostStats(){
  const online = players.filter(isOnline).length;
  const totalXp = players.reduce((s,p)=>s+p.xp,0);
  const avg = players.length ? Math.round(totalXp/players.length) : 0;
  const missionsCompleted = players.reduce((s,p)=>s+(p.missions_done?.filter(k=>k.startsWith('mission:')).length||0),0);
  const prompts = players.reduce((s,p)=>s+(p.prompts_created||0),0);
  const T = DIAG_QUIZ.length;
  const pre = players.filter(p=>p.pretest_score!=null);
  const post = players.filter(p=>p.posttest_score!=null);
  const avgPre = pre.length ? (pre.reduce((s,p)=>s+p.pretest_score,0)/pre.length) : null;
  const avgPost = post.length ? (post.reduce((s,p)=>s+p.posttest_score,0)/post.length) : null;
  const cards = [
    [players.length,'Registrados'],[online,'En línea'],[avg,'XP promedio'],
    [missionsCompleted,'Misiones ✓'],[prompts,'Prompts'],[teams.length,'Equipos'],
  ];
  if(avgPre!=null) cards.push([`${avgPre.toFixed(1)}/${T}`,'Pre-test prom.']);
  if(avgPost!=null) cards.push([`${avgPost.toFixed(1)}/${T}`,'Post-test prom.']);
  if(avgPre!=null && avgPost!=null){
    const delta = avgPost - avgPre;
    const pct = avgPre>0 ? Math.round((delta/avgPre)*100) : (avgPost>0?100:0);
    cards.push([`${delta>=0?'+':''}${pct}%`,'Mejora grupo']);
  }
  $('#hostStats').innerHTML = cards.map(([n,l])=>`<div class="hstat"><div class="n">${n}</div><small>${l}</small></div>`).join('');
}

function renderHostTable(){
  const t = $('#hostTable'); if(!t) return;
  const sorted = [...players].sort((a,b)=>b.xp-a.xp);
  t.innerHTML = `<thead><tr><th>#</th><th>Jugador</th><th>Área</th><th>XP</th><th>Nivel</th><th>Misiones</th><th>●</th></tr></thead><tbody>`+
    sorted.map((p,i)=>{
      const dots = MISSIONS.map(m=>`<span class="dot ${p.missions_done?.includes('mission:'+m.id)?'on':''}"></span>`).join('');
      const lv = levelFor(p.xp)+1;
      return `<tr><td>${i+1}</td>
        <td><img class="av" src="${avatarUrl(p.avatar)}">${esc(p.name)}</td>
        <td class="dim">${esc(p.area||'')}</td>
        <td style="font-family:var(--mono);color:var(--gold)">${p.xp}</td>
        <td>${lv}</td>
        <td><span class="miss">${dots}</span></td>
        <td>${isOnline(p)?'🟢':'⚪'}</td></tr>`;
    }).join('') + `</tbody>`;
  renderHostStats();
}

function renderHostTeams(){
  const c = $('#hostTeams'); if(!c) return;
  if(!teams.length){ c.innerHTML = `<p class="dim" style="font-size:13px">Genera los equipos cuando estés a mitad de la sesión (fase Equipos).</p>`; return; }
  c.innerHTML = teams.map(t=>{
    const mates = players.filter(p=>p.team_id===t.id);
    const sub = t.submission||{};
    const subView = sub.nombre ? `<div class="sub-view"><b>${esc(sub.nombre)}</b>\n💡 ${esc(sub.valor||'')}\n🧠 ${esc(sub.estrategia||'')}\n🚀 ${esc(sub.plan||'')}\n🛠️ ${esc(sub.herramientas||'')}</div>` : `<p class="dim" style="font-size:12px;margin:6px 0 0">Sin entrega aún…</p>`;
    return `<div class="host-team" data-tid="${t.id}" style="border-color:${t.color}55">
      <div class="hh"><span class="em">${t.emblem}</span><b style="color:${t.color}">${esc(t.name)}</b>
        <span class="pill" style="margin-left:auto;background:${t.color}22;color:${t.color}">${esc(t.challenge_title)}</span></div>
      <p class="dim" style="font-size:12px">${mates.map(m=>esc(m.name.split(' ')[0])).join(' · ')||'sin miembros'}</p>
      ${subView}
      <div class="scoreinputs">
        <label>Herramientas (30%)<br><input type="number" min="0" max="100" value="${t.score_tools||0}" data-f="score_tools"></label>
        <label>Estrategia (35%)<br><input type="number" min="0" max="100" value="${t.score_strategy||0}" data-f="score_strategy"></label>
        <label>Resultado (35%)<br><input type="number" min="0" max="100" value="${t.score_quality||0}" data-f="score_quality"></label>
        <label>Total<br><input type="text" value="${(t.total_score||0).toFixed(1)}" data-f="total" readonly style="color:var(--gold)"></label>
      </div>
    </div>`;
  }).join('');
  c.querySelectorAll('.host-team').forEach(block=>{
    const tid = +block.dataset.tid;
    block.querySelectorAll('input[type=number]').forEach(inp=>{
      inp.onchange = async ()=>{
        const tools = +block.querySelector('[data-f=score_tools]').value || 0;
        const strat = +block.querySelector('[data-f=score_strategy]').value || 0;
        const qual  = +block.querySelector('[data-f=score_quality]').value || 0;
        const total = tools*0.30 + strat*0.35 + qual*0.35;
        block.querySelector('[data-f=total]').value = total.toFixed(1);
        await sb.from('cap_teams').update({ score_tools:tools, score_strategy:strat, score_quality:qual, total_score:total, updated_at:new Date().toISOString() }).eq('id',tid);
      };
    });
  });
}

function renderHostQR(){
  const url = location.href.split('#')[0];
  $('#hostUrl').textContent = url;
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`;
  $('#hostQr').innerHTML = `<img src="${qr}" alt="QR" width="220" height="220">`;
}

// ============================================================
//  ARRANQUE
// ============================================================
function boot(){
  initRegister();
  loadMe();
  if(location.hash === '#host'){ bootHost(); return; }
  if(me && me.id){
    // re-entrar como jugador existente
    show('app');
    startPlayer();
  } else {
    show('screen-start');
  }
}
boot();
