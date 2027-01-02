/**
 * Effects laid over the finished picture in one pass: the map's colour grade, and the shimmer of heat at
 * the edges of the view just after firing a launcher. The frame is copied once and drawn back once.
 */
import * as THREE from 'three';

export interface Grade {
  /** 1 leaves colours as they are */
  saturation: number;
  contrast: number;
  /** multiplies red, green and blue */
  tint: [number, number, number];
}

export const HEAT_SEC = 0.5;

/** 0..1: how strong the heat is, `since` seconds after the shot */
export const heatAt = (since: number): number => (since < 0 || since >= HEAT_SEC ? 0 : (1 - since / HEAT_SEC) ** 2);

const vertex = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** the frame is already finished, so colours are worked on as they are */
const fragment = `uniform sampler2D map; uniform float saturation; uniform float contrast; uniform vec3 tint;
uniform float heat; uniform float time; varying vec2 at;
void main() {
  vec3 colour = texture2D(map, at).rgb;
  if (heat > 0.0) {
    // the middle of the view stays clear enough to aim; the face's edges swim and smear
    float edge = heat * smoothstep(0.1, 0.65, distance(at, vec2(0.5)));
    vec2 swim = vec2(sin(at.y * 55.0 + time * 31.0), cos(at.x * 47.0 + time * 27.0)) * 0.003 * edge;
    vec2 out_ = (at - 0.5) * 0.035 * edge;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 6; i++) sum += texture2D(map, at + swim - out_ * float(i) / 5.0).rgb;
    colour = sum / 6.0 * mix(vec3(1.0), vec3(1.08, 1.0, 0.9), edge);
  }
  colour *= tint;
  colour = mix(vec3(dot(colour, vec3(0.2126, 0.7152, 0.0722))), colour, saturation);
  gl_FragColor = vec4((colour - 0.5) * contrast + 0.5, 1.0);
}`;

export function createFrameFx(gl: THREE.WebGLRenderer, grade: Grade) {
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      map: { value: null }, saturation: { value: grade.saturation }, contrast: { value: grade.contrast },
      tint: { value: new THREE.Vector3(...grade.tint) }, heat: { value: 0 }, time: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene().add(quad);
  const camera = new THREE.OrthographicCamera();
  const size = new THREE.Vector2();
  let frame: THREE.FramebufferTexture | null = null;
  let firedAt = -HEAT_SEC;

  return {
    /** a launcher has just gone off in the viewer's hands; `now` is in seconds */
    heat(now: number): void {
      firedAt = now;
    },
    /** call last, once the whole picture is drawn */
    draw(now: number): void {
      gl.getDrawingBufferSize(size);
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
      }
      gl.copyFramebufferToTexture(frame);
      material.uniforms.map!.value = frame;
      material.uniforms.heat!.value = heatAt(now - firedAt);
      material.uniforms.time!.value = now % 100;
      gl.render(scene, camera);
    },
    dispose(): void {
      frame?.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
