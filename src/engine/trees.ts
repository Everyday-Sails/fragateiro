// Trees on the land near the camera, where the land cover (ESA WorldCover, see
// scripts/fetch-landcover.mjs) says there are woods: umbrella pines and rounder broadleaf
// trees (eucalyptus, cork oaks), as thin instances. Further out the woods are only the
// ground's colour.
//
// The heights are a surface model: over a wood the "ground" is already the top of the
// canopy, so each tree is sunk until its crown just shows above that surface.
//
// In a past age (Delos, 88 BC; the land cover drawn by scripts/ancient-cover.mjs) the trees
// are those of the Aegean: olives, cypresses and date palms, standing on the ground (today's
// surface has no ancient canopy in it).

import { Color3, Mesh, MeshBuilder, StandardMaterial, type Scene } from '@babylonjs/core';
import type { LandMask } from '../world/landMask';
import type { Terrain } from '../world/terrain';
import { Scatter, TILE, pushInstance, type CoverGrid, type MarkObstacle } from './scatter';

/** Spacing of the candidate spots in a full wood, m. */
const SPACING = 16;
/** Steeper than this (rise over run) is a cliff: no trees. */
const MAX_SLOPE = 0.9;

export class Trees extends Scatter {
  constructor(
    scene: Scene,
    cover: CoverGrid,
    mask: LandMask,
    terrain: Terrain | undefined,
    range: number,
    private readonly ancient = false,
  ) {
    super(ancient ? [oliveMesh(scene), cypressMesh(scene), palmMesh(scene)] : [treeMesh(scene, 'tree-pine', true), treeMesh(scene, 'tree-broad', false)], cover, mask, terrain, range);
  }

  protected build(ti: number, tj: number, rand: () => number, mark: MarkObstacle): number[][] {
    const pine: number[] = [];
    const broad: number[] = [];
    const lists: number[][] = this.ancient ? [[], [], []] : [pine, broad];
    for (let b = 0; b < TILE / SPACING; b++)
      for (let a = 0; a < TILE / SPACING; a++) {
        const x = ti * TILE + (a + rand()) * SPACING;
        const y = tj * TILE + (b + rand()) * SPACING;
        if (rand() >= this.share(this.cover.trees, x, y)) continue;
        // On dry land, a little back from the shore.
        if (this.mask.wetness(x, y) > 0.1) continue;
        const { h, slope } = this.ground(x, y);
        if (slope > MAX_SLOPE) continue;
        if (this.ancient) {
          // An olive (most), a cypress or a palm, on the ground.
          const r = rand();
          const kind = r < 0.6 ? 0 : r < 0.85 ? 1 : 2;
          const size = 0.8 + rand() * 0.5;
          const tall = [6, 14, 12][kind] * size;
          mark(x, y, [3.5, 1.5, 3][kind] * size, h + tall);
          pushInstance(lists[kind], x, h - 0.3, y, size, size, size, rand() * Math.PI * 2, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);
          continue;
        }
        const isPine = rand() < 0.55;
        const size = 0.75 + rand() * 0.6;
        const tall = (isPine ? 11 : 13) * size;
        // Sink the tree into the canopy surface, leaving its crown showing.
        const base = this.terrain ? Math.max(0, h - tall * 0.55) : 0;
        mark(x, y, (isPine ? 4.5 : 3.5) * size, base + tall);
        pushInstance(isPine ? pine : broad, x, base, y, size * (0.9 + rand() * 0.2), size, size * (0.9 + rand() * 0.2), rand() * Math.PI * 2, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);
      }
    return lists;
  }
}

/** An olive: a short twisted trunk and a wide, low, grey-green crown. */
function oliveMesh(scene: Scene): Mesh {
  const trunk = MeshBuilder.CreateCylinder('olive-trunk', { height: 2.6, diameterTop: 0.4, diameterBottom: 0.8, tessellation: 5 }, scene);
  trunk.position.y = 1.3;
  const crown = MeshBuilder.CreateSphere('olive-crown', { diameterX: 6, diameterY: 3.6, diameterZ: 5.4, segments: 3 }, scene);
  crown.position.y = 4;
  paint(trunk, new Color3(0.36, 0.31, 0.24));
  paint(crown, new Color3(0.42, 0.46, 0.33));
  return finish(scene, 'tree-olive', [trunk, crown]);
}

/** A cypress: a tall dark spindle. */
function cypressMesh(scene: Scene): Mesh {
  const crown = MeshBuilder.CreateCylinder('cypress-crown', { height: 13, diameterTop: 0.2, diameterBottom: 2.6, tessellation: 6 }, scene);
  crown.position.y = 7.5;
  const foot = MeshBuilder.CreateCylinder('cypress-foot', { height: 1.2, diameterTop: 2.6, diameterBottom: 1.2, tessellation: 6 }, scene);
  foot.position.y = 0.6;
  paint(crown, new Color3(0.16, 0.24, 0.14));
  paint(foot, new Color3(0.16, 0.24, 0.14));
  return finish(scene, 'tree-cypress', [crown, foot]);
}

/** A date palm: a thin trunk and a flat star of fronds. */
function palmMesh(scene: Scene): Mesh {
  const trunk = MeshBuilder.CreateCylinder('palm-trunk', { height: 11, diameterTop: 0.4, diameterBottom: 0.55, tessellation: 5 }, scene);
  trunk.position.y = 5.5;
  paint(trunk, new Color3(0.45, 0.37, 0.27));
  const parts = [trunk];
  for (let k = 0; k < 7; k++) {
    const frond = MeshBuilder.CreateBox(`palm-frond-${k}`, { width: 0.9, height: 0.12, depth: 3.4 }, scene);
    const a = (k / 7) * Math.PI * 2;
    frond.position.set(Math.sin(a) * 1.5, 10.8, Math.cos(a) * 1.5);
    frond.rotation.set(0.45, a, 0); // drooping outwards
    paint(frond, new Color3(0.3, 0.4, 0.2));
    parts.push(frond);
  }
  return finish(scene, 'tree-palm', parts);
}

/** A low tree: a trunk and a crown (a flat umbrella for a pine, a round head otherwise). */
function treeMesh(scene: Scene, name: string, pine: boolean): Mesh {
  const trunk = MeshBuilder.CreateCylinder(`${name}-trunk`, { height: pine ? 8 : 7, diameterTop: 0.35, diameterBottom: 0.6, tessellation: 5 }, scene);
  trunk.position.y = pine ? 4 : 3.5;
  const crown = pine
    ? MeshBuilder.CreateSphere(`${name}-crown`, { diameterX: 9, diameterY: 3.6, diameterZ: 9, segments: 3 }, scene)
    : MeshBuilder.CreateSphere(`${name}-crown`, { diameterX: 7, diameterY: 7.5, diameterZ: 7, segments: 3 }, scene);
  crown.position.y = pine ? 9.5 : 9;
  paint(trunk, new Color3(0.33, 0.25, 0.18));
  paint(crown, pine ? new Color3(0.2, 0.3, 0.17) : new Color3(0.3, 0.38, 0.22));
  return finish(scene, name, [trunk, crown]);
}

/** Give every vertex of a mesh one colour. */
export function paint(m: Mesh, c: Color3): void {
  const n = m.getTotalVertices();
  const colors = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b, 1], i * 4);
  m.setVerticesData('color', colors);
}

/** Merge painted parts into one mesh ready for thin instances. */
export function finish(scene: Scene, name: string, parts: Mesh[]): Mesh {
  // No textures: drop the texture coordinates, so parts made by hand (without them) merge.
  for (const p of parts) p.removeVerticesData('uv');
  const mesh = Mesh.MergeMeshes(parts, true, true)!;
  mesh.name = name;
  const mat = new StandardMaterial(`${name}-mat`, scene);
  mat.diffuseColor = Color3.White();
  mat.specularColor = Color3.Black();
  mesh.material = mat;
  mesh.useVertexColors = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.thinInstanceSetBuffer('matrix', new Float32Array(16), 16, false);
  mesh.setEnabled(false);
  return mesh;
}
