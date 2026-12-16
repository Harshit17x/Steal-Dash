import { PET_BY_ID } from '../data/petConfig';
import { COSMETIC_BY_ID } from '../data/cosmeticConfig';
import { petPortrait } from './art/Companions';
import { cosmeticSvg } from './art/Inventory';
import { BOSS_SECONDS, jobs, TwinLock, type HeistBoard, type Route } from '../systems/HeistBoard';
import { createIcon } from './icons';

function action(label:string, run:()=>void, tone='primary') {
  const b = document.createElement('button');
  b.type='button';
  b.className='sd-btn sd-btn--sm sd-btn--'+tone;
  b.textContent=label;
  b.onclick=run;
  return b;
}
export function showBoard(body:HTMLElement, board:HeistBoard, track:(route:Route)=>void, journal:()=>void) {
  board.refresh();
  body.classList.add('jobs');
  const s=board.state;
  const tasks=jobs(s.week);
  const done=tasks.filter(j=>s[j.id]>=j.goal).length;
  const intro=document.createElement('div');
  intro.className='week-intro';
  const monday=new Date((s.week*7+4)*86400000).toUTCString().slice(0,11);
  const bonus = done === tasks.length ? '10 bonus diamonds earned!' : 'Finish all three for 10 bonus diamonds.';
  intro.innerHTML='<div><strong>Weekly heists · '+done+'/'+tasks.length+'</strong><p>'+bonus+'</p><small>Resets '+monday+' at 00:00 UTC</small></div>';
  intro.prepend(createIcon('ill-vault-shop'));
  if (board.busy) {
    const run = document.createElement('section');
    run.className = 'run-options';
    if (board.bossActive) {
      run.innerHTML = '<strong>Warden · Seal '+(board.seal+1)+'/3 · '+Math.ceil(board.seconds)+'s</strong>'+
        '<p>Hold F or Use at each seal. Run out of the ring, sidestep the lane and jump the shockwave. Red attacks cost 6s. A tag costs 4s.</p>';
      run.append(action('Back to the seals', () => track('boss')));
    } else {
      run.innerHTML = '<strong>'+board.item+' · '+board.payout+' coins at risk</strong>'+
        '<p>Wanted '+board.wanted+'/5 · Guards pursue longer at higher levels. Getting caught loses this haul.</p>';
      if (board.onRoof) {
        run.append(action('Jump to the zipline · +25', () => track('roof')));
      } else {
        run.append(action('Track Plaza drop · Bank '+board.payout, () => track(null), 'cash'));
        const safe = board.nextSafe;
        if (safe) run.append(action(safe.name+' · +'+safe.bonus+' coins'+(board.wanted<5?' · Wanted '+Math.min(5,board.wanted+2)+'/5':''), () => track('bonus')));
        if (board.canEscape) {
          run.append(action('Gold Bank rooftops · +25 coins', () => track('roof')));
          run.append(action(board.tunnel.name+' · Clear wanted for 15 coins', () => track('tunnel'), 'muted'));
        }
      }
    }
    body.append(run);
  }
  body.append(intro);
  const prize = document.createElement('section');
  prize.className = 'weekly-prize';
  const pet = PET_BY_ID[board.prize.pet]!;
  const aura = COSMETIC_BY_ID[board.prize.aura]!;
  prize.innerHTML = '<div class="prize-icons">'+petPortrait(pet.id)+cosmeticSvg(aura)+'</div>'+
    '<div><strong>'+pet.name+' + '+aura.name+'</strong><p>'+
    (s.rewardClaimed ? 'Claimed · Find both in your bag.' : 'Weekly pet and aura · Finish all three jobs. Repeat auras pay 10 diamonds.')+'</p></div>';
  if (board.completed && !s.rewardClaimed) {
    prize.append(action('Claim', () => {
      board.claimWeekly();
      body.replaceChildren();
      showBoard(body, board, track, journal);
    }, 'cash'));
  }
  body.append(prize);
  const cache = board.clue;
  const routes = {
    deposits: { icon:'art-cash', route:'builder' },
    caches: { icon:'ill-daily-chest', route:'cache' },
    escapes: { icon:'art-ruby', route:'crew' },
  } as const;
  for (const task of tasks) {
    const {icon, route} = routes[task.id];
    const progress = Math.min(s[task.id], task.goal);
    const paid = progress === task.goal;
    const article = document.createElement('article');
    const text = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = task.title+' · '+progress+'/'+task.goal;
    const hint = document.createElement('p');
    if (route === 'cache') {
      hint.textContent = cache
        ? cache.hint+'. Search on foot. Warmer means closer. +20 coins.'
        : 'Both found today. Two new locations at 00:00 UTC.';
    } else if (route === 'crew') {
      hint.textContent = board.item === 'Ruby'
        ? 'Hold Use at the green Plaza drop to deliver the ruby.'
        : 'Memorize two codes at Gold Bank. Bring the ruby home for 35 coins or raid both side safes for 150.';
    } else {
      hint.textContent = task.text;
    }
    const meter = document.createElement('progress');
    meter.max = task.goal;
    meter.value = progress;
    meter.ariaLabel = task.title;
    text.append(heading, hint, meter);

    const actions = document.createElement('div');
    actions.className = 'job-actions';
    const reward = document.createElement('b');
    reward.textContent = paid ? 'Paid' : '+'+task.reward+' coins';
    actions.append(reward);
    const available = route === 'crew' || (route === 'cache' ? !!cache : !paid);
    if (!board.busy && available) {
      const active = board.route === route;
      const button = action(active?'Stop':'Track', () => track(active?null:route), active?'muted':'cash');
      button.ariaLabel = button.textContent+' '+task.title;
      actions.append(button);
    }
    article.append(createIcon(icon), text, actions);
    body.append(article);
  }
  const boss = document.createElement('section');
  boss.className = 'boss-brief';
  boss.innerHTML = '<strong>Eclipse Crown · Solo boss</strong><p>Deep Vault · Activate three seals in '+BOSS_SECONDS+
    ' seconds while the Warden hunts you. Dodge the ring, sidestep the lane, jump the shockwave. Bank the crown in the Plaza.</p><b>'+
    (s.bossWins ? s.bossWins+' wins this week · +80 coins per replay' : 'First win this week · 200 coins + 5 diamonds')+'</b>';
  if (!board.busy) {
    const active = board.route === 'boss';
    boss.append(action(active ? 'Stop tracking' : 'Track Eclipse Crown', () => track(active ? null : 'boss'), active?'muted':'primary'));
  }
  if (!board.busy) intro.after(boss);
  body.append(action('Sun Keys · 4/4',journal));
}

export function twinPanel(body: HTMLElement, win: () => void, fail: () => void = () => {}) {
  body.classList.add('jobs');
  const keys = 'ASD';
  const shapes = ['circle','triangle','diamond'];
  const glyphs = ['<circle cx="16" cy="16" r="11"/>','<path d="M16 4 29 27H3Z"/>','<path d="M16 2 30 16 16 30 2 16Z"/>'];
  const mark = (i:number) => '<svg viewBox="0 0 32 32" role="img" aria-label="'+shapes[i]+'" fill="'+
    ['#23cddd','#ffb722','#fc6498'][i]+'" stroke="#322444" stroke-width="2.5" stroke-linejoin="round">'+glyphs[i]+'</svg>';
  body.innerHTML = '<div class="lock-score"></div><progress class="lock-time" aria-label="Time left"></progress>'+
    '<section class="lock-controls"><div class="lock-cue" aria-live="polite"></div></section>'+
    '<p role="status">Memorize each row, then repeat it from left to right. Two errors or timeouts trigger the alarm.</p>';
  const score = body.querySelector('.lock-score')!;
  const time = body.querySelector('progress')!;
  const controls = body.querySelector('.lock-controls')!;
  const cue = controls.querySelector('.lock-cue')!;
  const status = body.querySelector('[role="status"]')!;
  let phase: 'ready'|'preview'|'input'|'end' = 'ready';
  let lock: TwinLock;
  let stage = 0, errors = 0, deadline = 0;
  let hiddenAt: number | null = null;
  const buttons = shapes.map((shape, i) => {
    const button = action(keys[i]!, () => press(i));
    button.ariaLabel = shape + ' (' + keys[i] + ')';
    button.innerHTML = mark(i) + keys[i];
    button.disabled = true;
    controls.append(button);
    return button;
  });
  const ready = action('Reveal first code', () => preview(), 'cash');
  body.append(ready);
  score.textContent = 'Two locks · 3 then 5 shapes';
  cue.textContent = 'Tap shapes or press A, S, D';
  time.value = 1;

  function preview() {
    ready.remove();
    phase = 'preview';
    lock = new TwinLock(Math.random, stage === 0 ? 3 : 5);
    cue.innerHTML = lock.code.map(mark).join('');
    for (const b of buttons) b.disabled = true;
    time.max = stage === 0 ? 3000 : 4000;
    deadline = performance.now() + time.max;
    time.value = time.max;
    status.textContent = errors ? 'One more mistake sounds the alarm.' : 'Watch the row. Wait until it disappears.';
    update();
  }
  function slots() {
    cue.innerHTML = lock.code.map((n,i) => i < lock.round ? mark(n) : '<span class="lock-slot">?</span>').join('');
  }
  function miss() {
    if (++errors < 2) return preview();
    phase = 'end';
    fail();
  }
  function press(index: number) {
    if (phase !== 'input' || hiddenAt !== null) return;
    if (performance.now() >= deadline) return miss();
    const result = lock.press(index);
    if (result === 'miss') return miss();
    slots();
    if (result !== 'done') return;
    if (++stage === 1) return preview();
    phase = 'end';
    win();
  }
  function update() {
    if (phase === 'ready' || phase === 'end' || hiddenAt !== null) return;
    const now = performance.now();
    if (now >= deadline) {
      if (phase === 'input') return miss();
      phase = 'input';
      slots();
      for (const b of buttons) b.disabled = false;
      status.textContent = 'Repeat the hidden code from left to right.';
      time.max = stage === 0 ? 7500 : 9000;
      deadline = now + time.max;
    }
    time.value = deadline - now;
    score.textContent = 'Lock '+(stage+1)+'/2 · '+(phase === 'input' ? 'Repeat' : 'Memorize')+' · '+
      Math.ceil(time.value/1000)+'s · '+errors+'/2 errors';
  }
  function visibility() {
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt !== null) {
      deadline += performance.now() - hiddenAt;
      hiddenAt = null;
    }
  }
  function keydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const letter = e.code.startsWith('Key') ? e.code.slice(3) : e.key.toUpperCase();
    const index = letter.length === 1 ? keys.indexOf(letter) : -1;
    if (index < 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) press(index);
  }
  const timer = window.setInterval(update, 50);
  window.addEventListener('keydown', keydown, true);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    phase = 'end';
    window.clearInterval(timer);
    window.removeEventListener('keydown', keydown, true);
    document.removeEventListener('visibilitychange', visibility);
  };
}
