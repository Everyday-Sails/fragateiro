// Houses near the camera, where the land cover (ESA WorldCover, see scripts/fetch-landcover.mjs)
// says the land is built up: a schematic town, not the real buildings. Houses stand in rows
// along streets; each neighbourhood (about 160 m) has its own street direction. Where the town
// is dense there are taller blocks of flats among the houses. Two shapes, as thin instances:
// a house with a terracotta roof and a flat-roofed block.
//
// The heights are a surface model, already lifted by the buildings, so each one is sunk a
// little into it.
//
// In a past age (Delos, 88 BC; scripts/ancient-cover.mjs) the town is Hellenistic: houses of
// one or two floors in rough stone, washed with lime, round a court open to the sky (the
// richer ones), or small with a low tiled roof; no blocks of flats. Today's surface has no
// ancient buildings in it, so they stand on the ground.

import { Color3, MeshBuilder, VertexData, Mesh, type Scene } from '@babylonjs/core';
import type { LandMask } from '../world/landMask';
import type { Terrain } from '../world/terrain';
import { Scatter, TILE, pushInstance, type CoverGrid, type MarkObstacle } from './scatter';
import { finish, paint } from './trees';

/** Spacing of the plots along a street, m. */
const PLOT = 13;
/** Size of a neighbourhood with one street direction, m. */
const QUARTER = 160;
/** Every STREET-th row of plots is a street. */
const STREET = 4;
/** Steeper than this (rise over run): no houses. */
const MAX_SLOPE = 0.6;

export class Houses extends Scatter {
  constructor(
    scene: Scene,
    cover: CoverGrid,
    mask: LandMask,
    terrain: Terrain | undefined,
    range: number,
    /** Places kept clear (landmarks), world x, y and radius. */
    private readonly clear: { x: number; y: number; r: number }[] = [],
    private readonly ancient = false,
  ) {
    super(ancient ? [ancientHouseMesh(scene), courtyardMesh(scene)] : [houseMesh(scene), blockMesh(scene)], cover, mask, terrain, range);
  }

  protected build(ti: number, tj: number, rand: () => number, mark: MarkObstacle): number[][] {
    const houses: number[] = [];
    const blocks: number[] = [];
    const x0 = ti * TILE;
    const y0 = tj * TILE;
    // The neighbourhoods in this square.
    for (let qy = y0; qy < y0 + TILE; qy += QUARTER)
      for (let qx = x0; qx < x0 + TILE; qx += QUARTER) {
        const w = Math.min(QUARTER, x0 + TILE - qx);
        const hgt = Math.min(QUARTER, y0 + TILE - qy);
        const cx = qx + w / 2;
        const cy = qy + hgt / 2;
        if (this.share(this.cover.built, cx, cy) < 0.05 && rand() < 0.9) continue; // nothing built near
        const angle = rand() * Math.PI;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const n = Math.ceil((QUARTER * 0.75) / PLOT);
        for (let v = -n; v <= n; v++) {
          if (((v % STREET) + STREET) % STREET === 0) continue; // a street
          for (let u = -n; u <= n; u++) {
            if (((u % (STREET * 2)) + STREET * 2) % (STREET * 2) === 0) continue; // a cross street
            const lx = (u + (rand() - 0.5) * 0.15) * PLOT;
            const ly = (v + (rand() - 0.5) * 0.15) * PLOT;
            const x = cx + lx * ca - ly * sa;
            const y = cy + lx * sa + ly * ca;
            // Only the plots inside this neighbourhood's own square.
            if (x < qx || x >= qx + w || y < qy || y >= qy + hgt) continue;
            const built = this.share(this.cover.built, x, y);
            if (rand() >= Math.pow(built, 0.8) * 0.9) continue;
            if (this.mask.wetness(x, y) > 0.1) continue;
            if (this.clear.some((c) => Math.hypot(c.x - x, c.y - y) < c.r)) continue;
            const { h, slope } = this.ground(x, y);
            if (slope > MAX_SLOPE) continue;
            // Faces the street: its long side along u.
            const yaw = -angle + Math.PI / 2;
            if (this.ancient) {
              const tall = rand() < 0.5 ? 3.5 : 6.5;
              const base = h - 0.3;
              if (built > 0.4 && rand() < 0.45) {
                // A house round a court, filling its plot.
                mark(x, y, PLOT * 0.6, base + tall);
                pushInstance(blocks, x, base, y, PLOT * (0.85 + rand() * 0.15), tall, PLOT * (0.85 + rand() * 0.15), yaw);
              } else {
                mark(x, y, PLOT * 0.5, base + tall * 1.08);
                pushInstance(houses, x, base, y, PLOT * (0.55 + rand() * 0.25), tall, PLOT * (0.45 + rand() * 0.2), yaw);
              }
            } else if (built > 0.7 && rand() < 0.35) {
              // A block of flats: 4 to 8 floors.
              const floors = 4 + Math.floor(rand() * 5);
              const tall = floors * 3;
              const base = this.terrain ? Math.max(0, h - tall * 0.5) : 0;
              mark(x, y, PLOT * 0.6, base + tall);
              pushInstance(blocks, x, base, y, PLOT * (0.85 + rand() * 0.15), tall, PLOT * (0.7 + rand() * 0.2), yaw);
            } else {
              // A house of one or two floors.
              const tall = rand() < 0.6 ? 3.2 : 6.2;
              const base = this.terrain ? Math.max(0, h - tall * 0.5) : 0;
              mark(x, y, PLOT * 0.5, base + tall * 1.15); // with the roof
              pushInstance(houses, x, base, y, PLOT * (0.6 + rand() * 0.25), tall, PLOT * (0.5 + rand() * 0.2), yaw);
            }
          }
        }
      }
    return [houses, blocks];
  }
}

/** A house 1 m wide, 1 m deep and 1 m to the eaves, with a hipped terracotta roof on top. */
function houseMesh(scene: Scene): Mesh {
  const walls = MeshBuilder.CreateBox('house-walls', { width: 1, depth: 1, height: 1 }, scene);
  walls.position.y = 0.5;
  paint(walls, new Color3(0.9, 0.87, 0.8));
  // The roof: a low pyramid, its slope kept fixed by scaling with the house's height (0.12
  // of a 3 m house: 1.2 m, a little steeper on a taller one, which reads well from afar).
  const roof = new Mesh('house-roof', scene);
  const p = [-0.55, 1, -0.55, 0.55, 1, -0.55, 0.55, 1, 0.55, -0.55, 1, 0.55, 0, 1.12, 0];
  const vd = new VertexData();
  vd.positions = p;
  vd.indices = [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0];
  const normals: number[] = [];
  VertexData.ComputeNormals(p, vd.indices, normals);
  vd.normals = normals;
  vd.applyToMesh(roof);
  paint(roof, new Color3(0.66, 0.34, 0.24));
  // Flat-shaded: split the vertices so each face has its own normal.
  roof.convertToFlatShadedMesh();
  return finish(scene, 'houses', [walls, roof]);
}

/** A block of flats: a pale box 1 m each way, with a darker flat roof. */
function blockMesh(scene: Scene): Mesh {
  const box = MeshBuilder.CreateBox('block', { width: 1, depth: 1, height: 1 }, scene);
  box.position.y = 0.5;
  paint(box, new Color3(0.86, 0.85, 0.82));
  const top = MeshBuilder.CreateBox('block-top', { width: 1.02, depth: 1.02, height: 0.02 }, scene);
  top.position.y = 1;
  paint(top, new Color3(0.55, 0.53, 0.5));
  return finish(scene, 'blocks', [box, top]);
}

/** Lime-washed stone, a little uneven from house to house in the light. */
const LIME = new Color3(0.86, 0.83, 0.75);

/** A small ancient house 1 m each way, with a low tiled roof (a gentle pyramid). */
function ancientHouseMesh(scene: Scene): Mesh {
  const walls = MeshBuilder.CreateBox('ahouse-walls', { width: 1, depth: 1, height: 1 }, scene);
  walls.position.y = 0.5;
  paint(walls, LIME);
  const roof = new Mesh('ahouse-roof', scene);
  const p = [-0.53, 1, -0.53, 0.53, 1, -0.53, 0.53, 1, 0.53, -0.53, 1, 0.53, 0, 1.08, 0];
  const vd = new VertexData();
  vd.positions = p;
  vd.indices = [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0];
  const normals: number[] = [];
  VertexData.ComputeNormals(p, vd.indices, normals);
  vd.normals = normals;
  vd.applyToMesh(roof);
  paint(roof, new Color3(0.62, 0.36, 0.25));
  roof.convertToFlatShadedMesh();
  return finish(scene, 'ahouses', [walls, roof]);
}

/** A house round an open court, 1 m each way: four wings with flat earth roofs. */
function courtyardMesh(scene: Scene): Mesh {
  const parts: Mesh[] = [];
  const wing = 0.3; // depth of a wing
  const wings: [number, number, number, number][] = [
    [0, 0.5 - wing / 2, 1, wing], // north
    [0, -0.5 + wing / 2, 1, wing], // south
    [0.5 - wing / 2, 0, wing, 1 - 2 * wing], // east
    [-0.5 + wing / 2, 0, wing, 1 - 2 * wing], // west
  ];
  wings.forEach(([x, z, w, d], k) => {
    const box = MeshBuilder.CreateBox(`court-wing-${k}`, { width: w, depth: d, height: 1 }, scene);
    box.position.set(x, 0.5, z);
    paint(box, LIME);
    const top = MeshBuilder.CreateBox(`court-top-${k}`, { width: w + 0.02, depth: d + (k < 2 ? 0.02 : 0), height: 0.03 }, scene);
    top.position.set(x, 1, z);
    paint(top, new Color3(0.6, 0.52, 0.42));
    parts.push(box, top);
  });
  // The court's paving, just above the ground.
  const court = MeshBuilder.CreateBox('court-floor', { width: 1 - 2 * wing, depth: 1 - 2 * wing, height: 0.02 }, scene);
  court.position.y = 0.3 / 6.5; // ~0.3 m above the house's foot, whatever its height
  paint(court, new Color3(0.75, 0.72, 0.66));
  parts.push(court);
  return finish(scene, 'courtyards', parts);
}
