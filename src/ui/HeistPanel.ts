import { CACHE_SITES, jobs, TwinLock, type HeistBoard, type Route } from '../systems/HeistBoard';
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
  body.append(intro);
  const first = board.sites[0];
  const cache = first === undefined ? undefined : CACHE_SITES[first];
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
        ? cache.hint+'. Each chest pays 20 coins.'
        : 'Both found today. Two new locations at 00:00 UTC.';
    } else if (route === 'crew') {
      hint.textContent = board.carrying
        ? 'Hold Use at the green Plaza drop to deliver the ruby.'
        : 'Match three signals at Gold Bank. Bring the ruby home for 35 coins per run.';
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
    if (!board.carrying && available) {
      const active = board.route === route;
      const button = action(active?'Stop':'Track', () => track(active?null:route), active?'muted':'cash');
      button.ariaLabel = button.textContent+' '+task.title;
      actions.append(button);
    }
    article.append(createIcon(icon), text, actions);
    body.append(article);
  }
  body.append(action('Sun Keys · 4/4',journal));
}

export function twinPanel(body: HTMLElement, win: () => void) {
  body.classList.add('jobs');
  const lock = new TwinLock();
  const keys = 'ASD';
  const shapes=['circle','triangle','diamond'];
  const glyphs=['<circle cx="16" cy="16" r="11"/>','<path d="M16 4 29 27H3Z"/>','<path d="M16 2 30 16 16 30 2 16Z"/>'];
  const mark=(i:number)=>'<svg viewBox="0 0 32 32" aria-hidden="true" fill="'+['#23cddd','#ffb722','#fc6498'][i]+'" stroke="#322444" stroke-width="2.5" stroke-linejoin="round">'+glyphs[i]+'</svg>';
  body.innerHTML = '<div class="lock-score"></div>' +
    '<p>Match the three signals from your lookout. Tap a shape or press A, S or D.</p>' +
    '<section class="lock-controls"><div class="lock-cue" aria-live="polite"></div></section>' +
    '<p role="status">Bring the ruby to the green drop at Home Plaza.</p>';
  const score = body.querySelector('.lock-score')!;
  const controls = body.querySelector('.lock-controls')!;
  const cue = controls.querySelector('.lock-cue')!;
  const status = body.querySelector('[role="status"]')!;

  function showSignal() {
    score.textContent = 'Lock ' + (lock.round + 1) + ' / ' + lock.total;
    cue.innerHTML = mark(lock.signal) + shapes[lock.signal];
  }

  function press(index: number) {
    const result = lock.press(index);
    if (result === 'ignored') return;
    if (result === 'done') {
      win();
      return;
    }
    if (result === 'miss') {
      status.textContent = 'Try again. Match the shape above.';
      return;
    }
    status.textContent = 'Lock opened! Match the next signal.';
    showSignal();
  }

  shapes.forEach((shape, index) => {
    const key = keys[index]!;
    const button = action(key, () => press(index));
    button.ariaLabel = shape + ' (' + key + ')';
    button.innerHTML = mark(index) + key;
    controls.append(button);
  });
  showSignal();

  function keydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const letter = e.code.startsWith('Key') ? e.code.slice(3) : e.key.toUpperCase();
    const index = letter.length === 1 ? keys.indexOf(letter) : -1;
    if (index < 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) press(index);
  }
  window.addEventListener('keydown', keydown, true);
  return () => window.removeEventListener('keydown', keydown, true);
}
