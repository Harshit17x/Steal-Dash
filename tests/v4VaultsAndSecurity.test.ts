import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COURSES } from '../src/data/courseConfig';

interface GltfJson {
  extensionsUsed?: string[];
  materials?: Array<{ name?: string }>;
  nodes?: Array<{ name?: string; mesh?: number; extras?: Record<string, unknown> }>;
  meshes?: Array<{ primitives: Array<{ material?: number }> }>;
}

function parseGlbJson(relPath: string): GltfJson {
  const bytes = readFileSync(resolve(process.cwd(), relPath));
  const decoder = new TextDecoder('utf-8');
  expect(decoder.decode(bytes.subarray(0, 4))).toBe('glTF');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  return JSON.parse(decoder.decode(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
}

describe('V4 AG-4/AG-5/AG-6 Vaults, Landmarks & Security Props GLB Contracts (K1/K2/K5)', () => {
  it('exports all 6 courses, shells, landmarks, checkpoints, voids & K5 security props in vaults_v4.glb', () => {
    const gltf = parseGlbJson('public/assets/models/vaults_v4.glb');
    expect(gltf.extensionsUsed).toContain('KHR_draco_mesh_compression');

    const matNames = (gltf.materials ?? []).map((m) => m.name ?? '');
    for (const slot of ['calm', 'suspicious', 'alarm', 'lockdown']) {
      expect(matNames).toContain(slot);
    }

    const byName = new Map((gltf.nodes ?? []).map((n) => [n.name ?? '', n]));
    for (const c of COURSES) {
      expect(byName.has(`v4_course_${c.id}_shell_walls`)).toBe(true);
      expect(byName.has(`v4_course_${c.id}_shell_walls_col`)).toBe(true);
      expect(byName.has(`v4_course_${c.id}_shell_roof`)).toBe(true);
      expect(byName.has(`v4_course_${c.id}_shell_roof_col`)).toBe(true);
      expect(byName.has(`v4_course_${c.id}_void`)).toBe(true);
      expect(byName.has(`v4_course_${c.id}_void_trg`)).toBe(true);
      expect(byName.has(`v4_landmark_${c.id}`)).toBe(true);

      c.pieces.forEach((p, idx) => {
        expect(byName.has(`v4_course_${c.id}_p${idx}`)).toBe(true);
        expect(byName.has(`v4_course_${c.id}_p${idx}_col`)).toBe(true);
        if (p.checkpoint) {
          expect(byName.has(`v4_course_${c.id}_cp${idx}`)).toBe(true);
          expect(byName.has(`v4_course_${c.id}_cp${idx}_trg`)).toBe(true);
          expect(byName.has(`v4_sec_${c.id}_plate_${idx}`)).toBe(true);
          expect(byName.has(`v4_sec_${c.id}_plate_${idx}_trg`)).toBe(true);
        }
      });

      // K5 Security props
      expect(byName.has(`v4_sec_${c.id}_cage`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_cage_col`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_cage_trg`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_laser_0`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_laser_0_trg`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_cam_0`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_cam_0_trg`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_spot_0`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_spot_0_trg`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_shutter`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_shutter_col`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_vent`)).toBe(true);
      expect(byName.has(`v4_sec_${c.id}_vent_trg`)).toBe(true);

      const alarmNode = byName.get(`v4_sec_${c.id}_alarm_0`);
      expect(alarmNode).toBeDefined();
      const alarmMesh = gltf.meshes?.[alarmNode!.mesh!];
      expect(alarmMesh?.primitives.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('exports AG-4 zone street props in arena.glb without adding draw-call bloat', () => {
    const gltf = parseGlbJson('public/assets/models/arena.glb');
    const names = new Set((gltf.nodes ?? []).map((n) => n.name ?? ''));
    for (const n of ['deco_v4_street_hub', 'deco_v4_street_z1', 'deco_v4_street_z2', 'deco_v4_street_z3']) {
      expect(names.has(n)).toBe(true);
    }
  });
});
