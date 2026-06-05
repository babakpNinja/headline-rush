'use strict';
const $ = (id) => document.getElementById(id);
const screens = { start: $('screen-start'), game: $('screen-game'), end: $('screen-end') };
function show(name){ Object.values(screens).forEach(s=>s.classList.remove('active')); screens[name].classList.add('active'); }

let rounds = [], idx = 0, score = 0, streak = 0, best = 0, answered = false;
let timer = null, timeLeft = 0;
const ROUND_TIME = 15; // seconds

async function loadGame(){
  const badge = $('live-badge');
  try{
    const r = await fetch('/api/game'); const data = await r.json();
    if(!data.ok || !data.rounds.length) throw new Error('no rounds');
    rounds = data.rounds;
    if(data.live){ badge.textContent = '🟢 live headlines loaded — ready!'; badge.classList.add('on'); }
    else { badge.textContent = '🟡 using sample headlines (live feed unavailable)'; }
    $('round-total').textContent = rounds.length;
    $('src-note').textContent = data.live ? 'live feed' : 'sample set';
    $('btn-start').disabled = false;
  }catch(e){
    badge.textContent = '⚠️ could not load — tap Play to retry';
  }
}

function startGame(){
  if(!rounds.length){ loadGame(); return; }
  idx = 0; score = 0; streak = 0; best = 0;
  $('score').textContent = 0; $('streak').textContent = 0;
  show('game'); renderRound();
}

function startTimer(){
  timeLeft = ROUND_TIME; $('timerfill').style.width = '100%';
  clearInterval(timer);
  timer = setInterval(()=>{
    timeLeft -= 0.1;
    const pct = Math.max(0, (timeLeft/ROUND_TIME)*100);
    $('timerfill').style.width = pct + '%';
    if(timeLeft <= 0){ clearInterval(timer); if(!answered) timeUp(); }
  }, 100);
}

function renderRound(){
  answered = false;
  const r = rounds[idx];
  $('round-num').textContent = idx + 1;
  $('feedback').textContent=''; $('feedback').className='feedback';
  const body = $('round-body'); body.innerHTML = '';

  if(r.type === 'source'){
    body.innerHTML = `<div class="qtype">🔎 Guess the Source</div>
      <div class="headline">"${esc(r.headline)}"</div>
      <div class="options" id="opts"></div>`;
    const wrap = $('opts');
    r.options.forEach(opt=>{
      const b = document.createElement('button');
      b.className='opt'; b.textContent = opt;
      b.onclick = ()=> answerSource(b, opt, r.correct);
      wrap.appendChild(b);
    });
  } else {
    body.innerHTML = `<div class="qtype">⚖️ Higher or Lower — which got more upvotes?</div>
      <div class="hl" id="hl">
        <button class="hl-card" data-k="a"><div class="t">${esc(r.a.title)}</div><div class="d">${esc(r.a.domain||'')}</div><div class="pts">▲ ${r.a.score}</div></button>
        <div class="hl-vs">— VS —</div>
        <button class="hl-card" data-k="b"><div class="t">${esc(r.b.title)}</div><div class="d">${esc(r.b.domain||'')}</div><div class="pts">▲ ${r.b.score}</div></button>
      </div>`;
    const winner = r.a.score >= r.b.score ? 'a' : 'b';
    document.querySelectorAll('.hl-card').forEach(c=>{
      c.onclick = ()=> answerHL(c.dataset.k, winner);
    });
  }
  startTimer();
}

function answerSource(btn, choice, correct){
  if(answered) return; answered = true; clearInterval(timer);
  const opts = document.querySelectorAll('.opt'); opts.forEach(o=>o.disabled=true);
  const ok = choice === correct;
  opts.forEach(o=>{ if(o.textContent===correct) o.classList.add('correct'); });
  if(!ok) btn.classList.add('wrong');
  resolve(ok, ok ? `✓ Right — it was ${correct}` : `✗ It was ${correct}`);
}

function answerHL(choice, winner){
  if(answered) return; answered = true; clearInterval(timer);
  const cards = document.querySelectorAll('.hl-card');
  cards.forEach(c=>{ c.disabled=true; c.classList.add('reveal'); });
  const ok = choice === winner;
  cards.forEach(c=>{ if(c.dataset.k===winner) c.classList.add('correct'); });
  if(!ok) document.querySelector(`.hl-card[data-k="${choice}"]`).classList.add('wrong');
  resolve(ok, ok ? '✓ Nailed it!' : '✗ The other one was bigger');
}

function timeUp(){
  answered = true;
  document.querySelectorAll('.opt,.hl-card').forEach(o=>{ o.disabled=true; o.classList.add('reveal'); });
  const r = rounds[idx];
  if(r.type==='source') document.querySelectorAll('.opt').forEach(o=>{ if(o.textContent===r.correct) o.classList.add('correct'); });
  else { const w = r.a.score>=r.b.score?'a':'b'; document.querySelector(`.hl-card[data-k="${w}"]`).classList.add('correct'); }
  resolve(false, "⏰ Time's up!");
}

function resolve(ok, msg){
  const fb = $('feedback');
  if(ok){
    streak++; best = Math.max(best, streak);
    const bonus = Math.round(timeLeft); // faster = more points
    const pts = 100 + bonus*10 + (streak-1)*25;
    score += pts;
    fb.textContent = `${msg}  +${pts}`; fb.className='feedback good';
  } else {
    streak = 0;
    fb.textContent = msg; fb.className='feedback bad';
  }
  $('score').textContent = score; $('streak').textContent = streak;
  setTimeout(()=>{ idx++; idx < rounds.length ? renderRound() : endGame(); }, 1400);
}

function endGame(){
  clearInterval(timer);
  const maxIsh = rounds.length * 250;
  const ratio = score / maxIsh;
  let emoji='📰', title='Cub reporter';
  if(ratio>0.8){ emoji='🏆'; title='News Oracle!'; }
  else if(ratio>0.55){ emoji='🦅'; title='Sharp Editor'; }
  else if(ratio>0.3){ emoji='📰'; title='Solid Reader'; }
  else { emoji='🐣'; title='Cub Reporter'; }
  $('end-emoji').textContent = emoji;
  $('end-title').textContent = title;
  $('final-score').textContent = score;
  $('end-detail').textContent = `Best streak: ${best} 🔥 · ${rounds.length} rounds`;
  const txt = encodeURIComponent(`I scored ${score} on Headline Rush 📰 (best streak ${best}🔥). Can you beat me? ${location.origin}`);
  $('share').href = `https://twitter.com/intent/tweet?text=${txt}`;
  show('end');
}

function esc(s){ return String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

$('btn-start').addEventListener('click', startGame);
$('btn-replay').addEventListener('click', ()=>{ rounds=[]; loadGame().then(startGame); });
$('btn-start').disabled = true;
loadGame();
