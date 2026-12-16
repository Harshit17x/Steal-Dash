import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ZONE_LIGHT_PROFILES } from '../src/core/GameEngine';
import { BlobShadowPool } from '../src/world/BlobShadowPool';
import { laserBatch } from '../src/world/LaserVisuals';

function readUtf8(relPath: string): string {
  return new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), relPath)));
}

describe('Phase 2 Lighting Rig, Blob Shadows & 4-Zone Palette', () => {
  it('configures unified Hemisphere + Directional lighting rig, 0.12 env intensity, and 70% fog', () => {
    const engineSrc = readUtf8('src/core/GameEngine.ts');

    expect(engineSrc).toContain('new THREE.HemisphereLight(0xcfe8ff, 0x8a7a62, 0.75)');
    expect(engineSrc).toContain('new THREE.DirectionalLight(0xfff3dc, 2.4)');
    expect(engineSrc).toContain('new THREE.Vector3(0.55, 0.7, 0.35).normalize()');
    expect(engineSrc).toContain('new THREE.Fog(0xbfe3ff, 126, 180)');

    // Quality toggle must not shift environment lighting brightness
    const envMatches = engineSrc.match(/this\.scene\.environmentIntensity\s*=\s*0\.12;/g) ?? [];
    expect(envMatches.length).toBeGreaterThanOrEqual(2);
    expect(engineSrc).not.toContain('shadowsEnabled ? 0.1 : 0.18');
  });

  it('defines distinct zone lighting profiles with dimmer dramatic sun in Deep Vault', () => {
    expect(ZONE_LIGHT_PROFILES.hub.sunIntensity).toBe(2.4);
    expect(ZONE_LIGHT_PROFILES.z1.sunIntensity).toBe(2.4);
    expect(ZONE_LIGHT_PROFILES.z2.sunIntensity).toBe(2.3);
    expect(ZONE_LIGHT_PROFILES.z3.sunIntensity).toBe(2.0);
    expect(ZONE_LIGHT_PROFILES.z3.sunIntensity).toBeLessThan(ZONE_LIGHT_PROFILES.hub.sunIntensity);
  });

  it('keeps laser signals independent of day/night lighting, fog and tone mapping', () => {
    const batch = laserBatch('test', 2);
    expect(batch.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(batch.material.toneMapped).toBe(false);
    expect(batch.material.fog).toBe(false);
    expect(batch.material.depthWrite).toBe(true);
  });

  it('uses MeshStandardMaterial with roughness 0.75 and metalness 0 across world meshes and pads', () => {
    const files = [
      'src/world/LevelLoader.ts',
      'src/world/HazardManager.ts',
      'src/systems/TycoonSystem.ts',
      'src/world/LootSpawner.ts',
      'src/entities/LobbyBotManager.ts',
      'src/world/ArenaDecor.ts',
    ];
    for (const rel of files) {
      const src = readUtf8(rel);
      expect(src).toContain('MeshStandardMaterial');
      expect(src).toContain('roughness: 0.75');
      expect(src).toContain('metalness: 0');
    }

    const hazardSrc = readUtf8('src/world/HazardManager.ts');
    expect(hazardSrc).not.toContain('MeshBasicMaterial');
  });

  it('manages low-quality instanced blob shadows in 1 draw call without allocations', () => {
    const pool = new BlobShadowPool();
    expect(pool.mesh.castShadow).toBe(false);
    expect(pool.mesh.receiveShadow).toBe(false);

    pool.update(false, [{ x: 1, y: 0, z: 2, radius: 0.55 }]);
    expect(pool.mesh.visible).toBe(false);

    pool.update(
      true,
      [
        { x: 1, y: 0, z: 2, radius: 0.55 },
        { x: -3, y: 1.5, z: 4, radius: 0.72 },
        { x: 0, y: 0, z: 0, radius: 0.42 },
      ],
      2
    );
    expect(pool.mesh.visible).toBe(true);
    expect(pool.mesh.count).toBe(2);

    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    pool.mesh.getMatrixAt(1, mat4);
    pos.setFromMatrixPosition(mat4);
    expect(pos.x).toBeCloseTo(-3, 4);
    expect(pos.y).toBeCloseTo(1.525, 4);
    expect(pos.z).toBeCloseTo(4, 4);
  });

  it('keeps 4-zone palette swatches synchronized between Blender script and CSS tokens', () => {
    const tokens = readUtf8('src/styles/tokens.css');
    const blender = readUtf8('scripts/blender/generate_palette.py');

    const expectedHexes = [
      '#5bd16a',
      '#f4efe6',
      '#e8d8b8',
      '#2fd6ff',
      '#dff1ff',
      '#9fd2ff',
      '#ff3d9a',
      '#fbe6f0',
      '#b9a2ff',
      '#ffc531',
      '#f6e7c1',
      '#2b3a67',
    ];
    for (const hex of expectedHexes) {
      expect(tokens.toLowerCase()).toContain(hex);
      expect(blender.toLowerCase()).toContain(hex);
    }
  });
});
