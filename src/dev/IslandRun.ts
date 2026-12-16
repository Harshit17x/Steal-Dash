import { keyAvoid, patrolCrossing, SUN_KEYS } from '../data/sunKeys';
import type { NavGrid, NavPoint } from '../advanced/guide/NavGrid';
import type { InputManager, InputSnapshot } from '../core/InputManager';
import type { GameStore } from '../state/GameStore';

// Development smoke run. Only controls movement and the interact button.
// No writes to position, collision state, inventory or pickups.
export class IslandRun {
  private path: NavPoint[] = [];
  private last: string | number = -1;
  private repath = 0;
  private held = false;
  private startX = 0;
  private startZ = 0;
  private jump = 0;
  private elapsed = 0;
  private times: string[] = [];

  constructor(private nav: NavGrid, private input: InputManager, private status?: HTMLElement, private warden?: NavPoint) {}

  tick(dt: number, snap: InputSnapshot, p: NavPoint, yaw: number, save: GameStore['state'],
    heist?: { target: NavPoint | null; step: string }) {
    const index = save.sunKeys.length;
    const key = SUN_KEYS[index];
    const phase = heist?.step ?? index;
    const goal = heist ? heist.target && ['grab_gold_bar', 'return_home', 'buy_pad_2', 'egg', 'crew', 'drop', 'cache', 'donate', 'relic', 'home', 'boss', 'seal', 'event'].includes(heist.step)
      ? { ...heist.target, name: heist.step } : null : key;
    if (!goal && this.last === phase) return;
    this.elapsed += dt;
    const dist = (v: Pick<NavPoint, 'x' | 'z'>) => Math.hypot(v.x - p.x, v.z - p.z);
    if (phase !== this.last) {
      if (index && (this.last === index - 1)) this.times.push(SUN_KEYS[index - 1]!.name + ' ' + this.elapsed.toFixed(1) + 's');
      this.last = phase;
      this.path = [];
    }
    this.repath -= dt;
    this.jump -= dt;
    if (goal && (!this.path.length || this.repath <= 0 || dist(this.path[0]!) > 90)) {
      if (this.path.length && Math.hypot(p.x - this.startX, p.z - this.startZ) < 0.36 && dist(goal) > 2)
        this.jump = 0.55;
      this.startX = p.x;
      this.startZ = p.z;
      this.repath = 1.2;
      const route = this.nav.withTempAvoid(key && !heist ? keyAvoid(key.id) : [],
        () => this.nav.findPath(p.x, p.y, p.z, goal.x, 0, goal.z));
      this.path = route.points.slice(1);
      this.path.push({ ...goal, y: 0 });
    }
    while (this.path.length > 1 && dist(this.path[0]!) < 0.56) this.path.shift();
    const next = this.path[0];
    const waiting = !heist && key?.id === 'z3' && this.warden && patrolCrossing(p, this.warden);
    const hold = !!goal && dist(goal) < (heist ? 0.9 : 1.25);
    let x = 0, z = 0;
    if (waiting) {
      this.startX = p.x;
      this.startZ = p.z;
      this.jump = 0;
      this.repath = 0.65;
    } else if (next && !hold) {
      const dx = next.x - p.x, dz = next.z - p.z;
      const len = Math.max(dist(next), 0.8);
      x = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / len;
      z = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / len;
    }
    if (this.input.isTouchMode()) {
      this.input.setVirtualStick(x, z);
      this.input.setVirtualInteract(hold);
      this.input.setVirtualJump(this.jump > 0);
      Object.assign(snap, this.input.poll());
    } else {
      // Quantize to the eight keyboard directions.
      const angle = Math.round(Math.atan2(z, x) * 4 / Math.PI) * Math.PI / 4;
      const scale = x || z ? 1 : 0;
      snap.moveX = Math.round(Math.cos(angle)) * scale;
      snap.moveZ = Math.round(Math.sin(angle)) * scale;
      const len = Math.hypot(snap.moveX, snap.moveZ) || 1;
      snap.moveX /= len;
      snap.moveZ /= len;
      snap.interactHeld = hold;
      snap.interactPressed = hold && !this.held;
      snap.jumpPressed = this.jump === 0.55;
      snap.jumpHeld = this.jump > 0;
    }
    this.held = hold;
    if (this.status) {
      this.status.textContent = [this.input.isTouchMode() ? 'Touch' : 'Keyboard', index===4 ? '4/4 · Builds '+save.weekly.deposits+' · Chests '+save.weekly.caches+' · Rubies '+save.weekly.escapes+' · Diamonds '+save.diamonds : heist ? save.pedestals.length + ' deposited' : index + '/4', ...this.times,
        waiting ? 'Waiting for the patrol' : heist?.step === 'egg' && hold ? 'At the egg booth' :
          goal ? '→ ' + goal.name + '  (' + p.x.toFixed(1) + ', ' + p.z.toFixed(1) + ')' : heist ? heist.step==='idle'?'Ready':heist.step==='laser_hall_hint'?'Laser Hall hint':'Waiting for egg money' : 'Run complete'].join(' · ');
    }
  }
}
