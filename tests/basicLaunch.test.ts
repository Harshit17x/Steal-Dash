import {afterEach,expect,it,vi} from 'vitest';
import {EventBus} from '../src/core/EventBus';
import {InputManager} from '../src/core/InputManager';
import {AudioManager} from '../src/core/AudioManager';
import {CrazyGamesService} from '../src/sdk/CrazyGamesService';
import {ArenaFight,runes,safes} from '../src/systems/ArenaFight';

afterEach(()=>{
  delete window.CrazyGames;
  document.getElementById('crazygames-sdk-script')?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function live(){
  const game={gameplayStart:vi.fn(),gameplayStop:vi.fn(),loadingStart:vi.fn(),loadingStop:vi.fn(),happytime:vi.fn()};
  window.CrazyGames={SDK:{environment:'crazygames',init:async()=>{},game,ad:{requestAd:vi.fn()},
    user:{getUser:async()=>null,systemInfo:{device:{type:'tablet'}}},
    data:{getItem:()=>null,setItem:()=>{}}}};
  return game;
}
it('only reports playable time through overlapping dialogs and tab visibility changes',async()=>{
  const bus=new EventBus(), sdk=new CrazyGamesService(bus),game=live();
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(false);
  await sdk.init();
  expect(sdk.getDeviceType()).toBe('tablet');
  sdk.loadingStart();
  bus.emit('MODAL_OPENED',{modalId:'settings'});
  sdk.loadingStop();sdk.gameplayStart();
  expect(game.gameplayStart).not.toHaveBeenCalled();
  bus.emit('MODAL_CLOSED',{modalId:'settings'});
  expect(game.gameplayStart).toHaveBeenCalledTimes(1);
  bus.emit('MODAL_OPENED',{modalId:'map'});
  bus.emit('MODAL_OPENED',{modalId:'jobs'});
  bus.emit('MODAL_CLOSED',{modalId:'map'});
  hidden.mockReturnValue(true);document.dispatchEvent(new Event('visibilitychange'));
  bus.emit('MODAL_CLOSED',{modalId:'jobs'});
  expect(game.gameplayStart).toHaveBeenCalledTimes(1);
  expect(game.gameplayStop).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(false);document.dispatchEvent(new Event('visibilitychange'));
  sdk.gameplayStart();
  expect(game.gameplayStart).toHaveBeenCalledTimes(2);
  sdk.gameplayStop();
  expect(game.gameplayStop).toHaveBeenCalledTimes(2);
  expect(window.CrazyGames!.SDK.ad.requestAd).not.toHaveBeenCalled();
});
it('starts offline and sends one current gameplay start if the SDK arrives late',async()=>{
  vi.useFakeTimers();
  const script=document.createElement('script');script.id='crazygames-sdk-script';
  document.head.append(script);
  const sdk=new CrazyGamesService(new EventBus());
  const pending=sdk.init();
  await vi.advanceTimersByTimeAsync(1801);
  await pending;
  expect(sdk.isCrazyGamesEnvironment()).toBe(false);
  sdk.gameplayStart();
  const game=live();
  script.dispatchEvent(new Event('load'));
  await vi.advanceTimersByTimeAsync(1);
  expect(game.gameplayStart).toHaveBeenCalledTimes(1);
});
it('respects desktop SDK information on touch laptops and ignores browser shortcuts',()=>{
  const input=new InputManager();
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  input.attach(document.createElement('canvas'),undefined,'desktop');
  try {
    expect(input.isTouchMode()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyF',ctrlKey:true}));
    expect(input.poll().interactPressed).toBe(false);
  } finally { input.detach(); }
});
it('recovers interrupted iOS audio on a gesture',()=>{
  const resume=vi.fn(async()=>{});
  vi.stubGlobal('AudioContext',class {
    state='interrupted'; resume=resume; close=vi.fn();
    createBuffer(){return {};}
    createBufferSource(){return {connect(){},start(){}};}
  });
  const audio=new AudioManager();
  audio.unlock();
  expect(resume).toHaveBeenCalled();
  audio.dispose();
});
it('requires two different locks and rejects a wrong rune after the reveal',()=>{
  const press=new ArenaFight('z1',()=>0);
  press.start(0);
  const [x,z]=safes[press.target]!;
  expect(press.tick(1/60,x,z,0,true,true)).toBe('advance');
  expect(press.tick(1/60,x,z,0,true,true)).toBeUndefined();
  const curse=new ArenaFight('z3',()=>0);
  curse.start(0);
  const [a,b]=runes[1]!;
  expect(curse.tick(.5,a,b,0,true,true)).toBeUndefined();
  expect(curse.flash).toBe(0);
  curse.tick(curse.memoryTime,a,b,0,true,false);
  expect(curse.tick(1/60,a,b,0,true,true)).toContain('Wrong rune');
});
it.each([0,.26,.51,.76])('sweeps the whole floor from direction seed %f',seed=>{
  const fight=new ArenaFight('z2',()=>seed);
  fight.start(0);
  let hit=false;
  for(let i=0;i<280;i++){
    const outcome=fight.tick(1/60,2,1.6,0,true,false);
    if(outcome?.startsWith('Jump')){hit=true;break;}
  }
  expect(hit).toBe(true);
});
