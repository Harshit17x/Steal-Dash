import * as THREE from 'three';

// A single animated plane. The water stays below both the docks and vault fall triggers.
export function ocean(scene: THREE.Group) {
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: `
      varying vec2 p;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        p = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float time;
      void main() {
        float t = time * .8;
        float r = sin(p.x * .79 + t + sin(p.y * .57));
        float wave = sin(p.y * 1.37 + r + t) + sin(p.x * 1.69 - p.y + t);
        float line = abs(sin(p.y * 3.9 + wave + t) + cos(p.x * 2.1 + t - wave));
        vec3 sea = mix(vec3(.002,.36,.58), vec3(.006,.71,.86), .48 + wave * .13);
        sea += vec3(.08,.21,.20) * smoothstep(1.8, 2., line);
        float dist = length(p - cameraPosition.xz);
        gl_FragColor = vec4(mix(sea, vec3(.58,.84,1.),smoothstep(112.,180.,dist)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(540, 540), material);
  surface.rotation.x = -Math.PI / 2;
  surface.name = 'island_ocean';
  surface.position.set(-24, -1.54, 0);
  scene.add(surface);
  return (seconds: number) => { time.value = seconds; };
}
