/* Immediate-mode instancing. Every frame the factory is described from scratch — this part, here, this
   hot — and each distinct part becomes one draw call. Because nothing is retained, a box is just the
   same description under a smaller matrix, and a box that contains itself is no harder than a box. */

import * as THREE from 'three';

class Pool {
  mesh!: THREE.InstancedMesh;
  n = 0;
  cap = 0;
  col!: THREE.InstancedBufferAttribute;
  fx!: THREE.InstancedBufferAttribute;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  shadow: boolean;
  group: THREE.Object3D;
  order: number;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, group: THREE.Object3D, order: number) {
    this.geo = geo;
    this.mat = mat;
    this.shadow = shadow;
    this.group = group;
    this.order = order;
    this.grow(16);
  }
  grow(cap: number) {
    const old = this.mesh,
      g = new THREE.BufferGeometry();
    for (const k of Object.keys(this.geo.attributes)) g.setAttribute(k, this.geo.attributes[k]);
    g.setIndex(this.geo.index);
    g.boundingSphere = this.geo.boundingSphere;
    g.boundingBox = this.geo.boundingBox;
    const col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4),
      fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    col.setUsage(THREE.DynamicDrawUsage);
    fx.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iCol', col);
    g.setAttribute('iFx', fx);
    const m = new THREE.InstancedMesh(g, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = this.shadow;
    m.receiveShadow = true;
    m.renderOrder = this.order;
    if (old) {
      m.instanceMatrix.array.set(old.instanceMatrix.array);
      col.array.set(this.col.array);
      fx.array.set(this.fx.array);
      this.group.remove(old);
      old.geometry.dispose();
      old.dispose();
    }
    this.mesh = m;
    this.col = col;
    this.fx = fx;
    this.cap = cap;
    this.group.add(m);
  }
}
export interface PartDef {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  shadow?: boolean;
  order?: number;
}

export class Batch {
  group = new THREE.Group();
  private pools = new Map<string, Pool>();
  private parts: (key: string) => PartDef | null;
  /** less than one while drawing what is not there yet */
  veil = 1;
  constructor(parts: (key: string) => PartDef | null) {
    this.parts = parts;
  }
  begin() {
    for (const p of this.pools.values()) p.n = 0;
  }
  /** r g b: multiplied into the colour. heat, rim highlight, flash, spare. */
  draw(key: string, m: THREE.Matrix4, r = 1, g = 1, b = 1, a = 1, heat = 0, rim = 0, flash = 0, aux = 0) {
    let p = this.pools.get(key);
    if (!p) {
      const d = this.parts(key);
      if (!d) return;
      p = new Pool(d.geo, d.mat, d.shadow !== false, this.group, d.order || 0);
      this.pools.set(key, p);
    }
    if (p.n >= p.cap) p.grow(p.cap * 2);
    const i = p.n++;
    m.toArray(p.mesh.instanceMatrix.array as any, i * 16);
    const c = p.col.array as Float32Array,
      f = p.fx.array as Float32Array,
      k = i * 4;
    c[k] = r;
    c[k + 1] = g;
    c[k + 2] = b;
    c[k + 3] = a * this.veil;
    f[k] = heat;
    f[k + 1] = rim;
    f[k + 2] = flash;
    f[k + 3] = aux;
  }
  end() {
    for (const p of this.pools.values()) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (!p.n) continue;
      for (const a of [p.mesh.instanceMatrix, p.col, p.fx]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, p.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }
  /** forget parts whose geometry is about to be thrown away */
  drop(key: string) {
    const p = this.pools.get(key);
    if (p) {
      this.group.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.dispose();
      this.pools.delete(key);
    }
  }
  get calls() {
    let n = 0;
    for (const p of this.pools.values()) if (p.n) n++;
    return n;
  }
}

const tq = new THREE.Quaternion(),
  te = new THREE.Euler(),
  tp = new THREE.Vector3(),
  ts = new THREE.Vector3(),
  L = new THREE.Matrix4();
/** out = base · translate · rotate · scale */
export function local(
  out: THREE.Matrix4,
  base: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = sx,
  sz = sx,
) {
  tp.set(x, y, z);
  te.set(rx, ry, rz);
  tq.setFromEuler(te);
  ts.set(sx, sy, sz);
  L.compose(tp, tq, ts);
  return out.multiplyMatrices(base, L);
}
