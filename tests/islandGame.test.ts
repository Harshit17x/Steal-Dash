import { readFileSync } from 'node:fs';
import { expect,it,vi } from 'vitest';
import * as THREE from 'three';

vi.mock('three',async importOriginal=>{
  const lib=await importOriginal<typeof import('three')>();
  return {...lib,
    WebGLRenderer:class {
      shadowMap={}; setSize(){} setPixelRatio(){} dispose(){} compile(){}
      render(scene:THREE.Scene,camera:THREE.Camera) {
        camera.updateMatrixWorld();
        // Three invokes scene callbacks with a render target in place of mesh data.
        Reflect.apply(scene.onBeforeRender,scene,[this,scene,camera,null]);
      }
    },
    PMREMGenerator:class {fromScene(){return {texture:null};} dispose(){}}
  };
});

// Execute the production UI wiring and fixed tick. Only the GPU and asset decoder
// are replaced. All pickups, timers, menu transitions and rewards run normally.
it.each([
  {w:1366,h:768,touch:false,fps:60},
  {w:907,h:510,touch:false,fps:144},
  {w:821,h:462,touch:false,fps:165},
  {w:390,h:844,touch:true,fps:30},
  {w:844,h:390,touch:true,fps:24},
])('clears four islands, restarts, leaves and reopens the map at $w × $h',{timeout:40000},async({w,h,touch,fps})=>{
  vi.resetModules();
  const {GameEngine}=await import('../src/core/GameEngine');
  const {LevelLoader}=await import('../src/world/LevelLoader');
  const {loadArena}=await import('./arenaFixture');
  vi.stubGlobal('innerWidth',w);
  vi.stubGlobal('innerHeight',h);
  document.body.innerHTML=new TextDecoder().decode(readFileSync('index.html')).split('<body>')[1]!.split('<script')[0]!;
  window.history.replaceState({},'','/?islandRun=jobs'+(touch?'&touch=1':''));
  vi.stubGlobal('requestAnimationFrame',()=>1);
  vi.spyOn(LevelLoader.prototype,'loadAll').mockResolvedValue({
    paletteMaterial:new THREE.MeshStandardMaterial(),facesTexture:new THREE.Texture(),level:loadArena(),
    playerParts:new Map(),hatParts:new Map(),wardenParts:new Map(),botParts:new Map(),guardParts:new Map(),
    petGeometries:new Map(),relicGeometries:new Map(),
  });
  vi.spyOn(LevelLoader.prototype,'loadHouseTiers').mockResolvedValue(new Map());
  const boot=vi.spyOn(GameEngine.prototype,'start');
  try {
    await import('../src/main');
    await vi.waitFor(()=>expect(boot).toHaveBeenCalled(),{timeout:2000});
    const game=boot.mock.instances[0] as InstanceType<typeof GameEngine>;
    let time=performance.now();
    const tick=()=>game['stepFrame'](time+=1000/fps);
    const panel='.modal-panel--island-jobs';
    const routes=new Set<string>();
    for(let i=0;i<250*fps && !document.querySelector(panel);i++) {
      tick();
      const title=document.querySelector<HTMLElement>('.island-running .island-strip')?.dataset.job;
      if(title) routes.add(title);
    }
    expect([...routes]).toEqual(['Pearl Run','The Exact Take','Circuit Breaker','Phantom Archive']);
    const result=document.querySelector(panel);
    expect(result?.textContent).toContain('Golden sail unlocked');
    expect(result?.textContent).toContain('+15 diamonds');
    expect(result?.textContent).toContain('Veil Wisp aura unlocked!');
    const scores=Array.from(result!.querySelectorAll('article'),card=>[
      card.querySelector('h3')!.textContent, card.querySelector('strong')!.textContent
    ].join(' '));
    expect(scores).toHaveLength(4);
    expect(scores.every(score=>score.includes('Clean ✓'))).toBe(true);
    const report=(globalThis as {process?:{env?:Record<string,string>}}).process?.env?.HEIST_REPORT;
    if(report==='1') console.info('Heist times',w,h,scores.join(' / '));
    expect(document.querySelector('#sd-icon-golden-sail')).not.toBeNull();
    expect(game.isSimulationPaused()).toBe(true);
    const click=(selector:string)=>document.querySelector<HTMLButtonElement>(selector)!.click();
    expect(result?.querySelectorAll('button[data-aura]')).toHaveLength(4);
    click(panel+' button[data-aura="aura_wisp"]');
    expect(result?.querySelector('[aria-pressed="true"]')?.textContent).toBe('Equipped');
    click(panel+' button[aria-label="Replay Phantom Archive"]');
    expect(game.isSimulationPaused()).toBe(false);
    for(let i=0;i<10;i++) tick();
    expect(document.querySelector('.island-strip')?.textContent).toContain(touch?'Tap Shift':'F to shift');
    click('.island-strip button:last-child');
    for(let i=0;i<10;i++) tick();
    expect(document.querySelector('.island-strip')?.textContent).toContain('0.0 /');
    click('.island-strip button:first-child');
    for(let i=0;i<10;i++) tick();
    expect(document.querySelector('.island-running')).toBeNull();
    click('button[aria-label="Island map"]');
    expect(game.isSimulationPaused()).toBe(true);
    click('.title-atlas button:nth-child(2)');
    click('.title-atlas button:nth-child(5)');
    expect(document.querySelector(panel+' h3')?.textContent).toBe('The Exact Take');
    expect(document.querySelectorAll(panel+' button:disabled')).toHaveLength(0);
    click(panel+' button[aria-label="Replay The Exact Take"]');
    for(let i=0;i<10;i++) tick();
    expect(document.querySelector('.island-strip')?.textContent).toContain('kg');
    click('.island-strip button:first-child');
    for(let i=0;i<8;i++) tick();
    click('.hud-shell button[aria-label="More"]');
    expect(document.querySelector('[data-more-item="islands"]')?.textContent).toContain('4/4 cleared');
    click('[data-more-item="gallery"] button');
    const sail=Array.from(document.querySelectorAll<HTMLButtonElement>('.gallery-choices button'))
      .find(button=>button.textContent==='Golden sail')!;
    expect(sail.disabled).toBe(false);
    sail.click();
    expect(document.querySelector('.gallery-choices [aria-pressed="true"] use[href="#sd-icon-golden-sail"]')).not.toBeNull();
    game.stop();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
