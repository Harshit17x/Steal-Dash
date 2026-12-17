import { ISLAND_JOBS, type IslandJob, type JobRecords, type JobResult } from '../data/islandJobs';
import { SUN_KEYS, type KeyId } from '../data/sunKeys';
import type { IslandJobRun } from '../systems/IslandJobRun';
import { GUARDIANS } from '../data/islandStages';
import { COSMETIC_BY_ID } from '../data/cosmeticConfig';
import { cosmeticSvg } from './art/Inventory';
import { createIcon } from './icons';

const art:Record<KeyId,string>={
  hub:'<path fill="#fc9c91" d="M8 34Q29 47 56 34Q51 58 32 59Q12 57 8 34Z"/><path fill="#ffe3e5" d="M9 34Q-1 17 15 18Q17 6 27 11Q32 3 39 11Q52 6 51 20Q70 21 55 34Q35 45 9 34Z"/><circle fill="white" cx="32" cy="32" r="14"/><circle stroke="none" fill="#ffd2e9" cx="36" cy="36" r="7"/>',
  z1:'<path fill="#ffae21" d="M4 48L10 31H28L32 48ZM32 48L36 31H54L60 48ZM16 31L22 14H42L48 31Z"/><path stroke="#fff2ac" stroke-width="4" d="M25 20H39M13 36H24M40 36H51"/>',
  z2:'<rect fill="#5873a4" x="14" y="6" width="36" height="52" rx="9"/><rect fill="#47f2ff" x="10" y="15" width="44" height="34" rx="7"/><path fill="#fff05a" d="M35 10L19 34H31L27 53L46 26H34Z"/>',
  z3:'<path fill="#ffc557" d="M6 23L20 30L32 6L44 30L58 23L48 46L32 57L16 46Z"/><path fill="#a969ff" d="M32 16L48 35L32 57L16 35Z"/><path fill="#e9ceff" d="M32 16L32 44L16 35Z"/><path stroke="white" d="M36 31L39 35"/>',
};
function emblem(id:KeyId) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true" stroke="#23203b" stroke-width="3" stroke-linejoin="round">'+art[id]+'</svg>';
}
const fmt=(v:number)=>v.toFixed(2)+'s';

export function renderIslandJobs(body:HTMLElement,records:JobRecords,selected:KeyId|undefined,blocked:string,
  result:JobResult|undefined,start:(job:IslandJob)=>void,
  wardrobe?:{unlockedIds:string[];auraId?:string;equip:(id:string)=>void}) {
  const list=document.createElement('div');
  list.className='island-list';
  const cleared=Object.keys(records).length;
  const clean=Object.values(records).filter(r=>r.clean).length;
  if (result) {
    const summary=document.createElement('div');
    summary.className='island-receipt';
    summary.textContent=[result.clean?'Clean escape!':'Escaped!',fmt(result.seconds),result.newBest?'Personal best':'',
      result.reward?COSMETIC_BY_ID[result.reward]!.name+' aura unlocked!':'',
      result.misses?result.misses+(result.misses===1?' retry':' retries'):'',result.coins?'+'+result.coins+' coins':'',
      result.diamonds?'+'+result.diamonds+' diamonds':'',result.trophy?'Golden sail unlocked in Vault display!':''].filter(Boolean).join(' · ');
    list.append(summary);
  }
  const info=document.createElement('p');
  info.textContent=blocked || (clean===4 ? 'Four clean escapes! Equip the Golden sail in Bag → Vault display.' :
    (cleared===4?'15 diamonds earned':'Clear all four for 15 diamonds · '+cleared+'/4')+
    '. Meet par with no mistakes to double each prize once. Golden sail · '+clean+'/4 clean.');
  const briefing=document.createElement('p');
  briefing.textContent='Open both gold seals, beat the guardian and sprint to the flag. Retry reshuffles the course.';
  list.append(info,briefing);
  const ordered=ISLAND_JOBS.filter(j=>j.id===selected).concat(ISLAND_JOBS.filter(j=>j.id!==selected));
  for (const j of ordered) {
    const record=records[j.id], card=document.createElement('article');
    card.style.setProperty('--tone','#'+j.dark.toString(16).padStart(6,'0'));
    card.style.setProperty('--sky','#'+j.accent.toString(16).padStart(6,'0'));
    const guard=GUARDIANS[j.id], aura=COSMETIC_BY_ID[guard.aura]!;
    const zone=SUN_KEYS.find(k=>k.id===j.id)!;
    card.innerHTML='<div class="job-emblem">'+emblem(j.id)+'</div><div><small>'+zone.name+' · Par '+j.par+'s</small>'+
      '<h3>'+j.title+'</h3><p>'+j.brief+'</p><p><b>'+guard.environment+' · '+guard.name+'</b> · '+guard.advice+' Escape in '+guard.escape+'s.</p>'+
      '<strong>'+(record?(record.full?'Best ':'Original course ')+fmt(record.time)+(record.clean?' · Clean ✓':' · Clean +'+j.fee+' coins'):'First clear +'+j.fee+' coins')+'</strong></div>';
    const btn=document.createElement('button');
    btn.className='sd-btn sd-btn--cash sd-btn--sm';
    btn.disabled=!!blocked;
    btn.textContent=record?'Replay':'Play';
    btn.setAttribute('aria-label',btn.textContent+' '+j.title);
    btn.onclick=()=>start(j);
    const reward=document.createElement('div');
    reward.className='island-prize';
    const owned=wardrobe?.unlockedIds.includes(aura.id);
    reward.innerHTML=cosmeticSvg(aura)+'<span>'+aura.name+'<br>'+(owned?'Unlocked':'Escape reward')+'</span>';
    if (wardrobe && owned) {
      const wear=document.createElement('button');
      wear.className='sd-btn sd-btn--sm sd-btn--primary';
      wear.dataset.aura=aura.id;
      wear.setAttribute('aria-label','Equip '+aura.name);
      wear.setAttribute('aria-pressed',String(wardrobe.auraId===aura.id));
      wear.textContent=wardrobe.auraId===aura.id?'Equipped':'Equip';
      wear.onclick=()=>{
        wardrobe.equip(aura.id);
        list.querySelectorAll<HTMLButtonElement>('[data-aura]').forEach(b=>{
          b.setAttribute('aria-pressed',String(b===wear));
          b.textContent=b===wear?'Equipped':'Equip';
        });
      };
      reward.append(wear);
    }
    card.append(btn,reward);
    list.append(card);
  }
  body.append(list);
}

export class IslandRunHud {
  private root=document.createElement('section');
  private time=document.createElement('strong');
  private hint=document.createElement('div');
  private progress=document.createElement('i');
  private title=document.createElement('span');
  constructor(host:HTMLElement,leave:()=>void,retry:()=>void,center:()=>void) {
    this.root.className='island-strip';
    const info=document.createElement('div');
    const stat=document.createElement('div');
    stat.append(this.title,this.time);
    info.append(stat,this.hint,this.progress);
    const button=(text:string,fn:()=>void)=>{
      const b=document.createElement('button');
      b.textContent=text;
      b.onclick=()=>{b.blur();fn();};
      return b;
    };
    const align=button('',center);
    align.append(createIcon('art-locate'));
    align.setAttribute('aria-label','Face course');
    this.root.append(button('Leave',leave),info,align,button('Retry',retry));
    host.append(this.root);
  }
  reset(job:IslandJob) {
    this.root.dataset.job=job.title;
    this.title.textContent=job.title;
    this.root.style.setProperty('--tone','#'+job.dark.toString(16).padStart(6,'0'));
  }
  update(run:IslandJobRun,touch:boolean) {
    const hint=run.hint(touch);
    const phase=run.defeated?'Escape':run.bossActive?run.guard.name+' '+run.bossRound+'/'+run.guard.rounds:
      run.checkpoint>=run.cache?'Seals '+run.seals.filter(n=>n<=run.checkpoint).length+'/2':run.job.title;
    if (this.title.textContent!==phase) this.title.textContent=phase;
    const time=run.elapsed.toFixed(1)+' / '+run.job.par+'s';
    if (this.time.textContent!==time) this.time.textContent=time;
    if (this.hint.textContent!==hint) this.hint.textContent=hint;
    this.progress.style.width=run.progress*100+'%';
  }
}
