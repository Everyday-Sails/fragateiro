import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { AREAS, AREA_IDS } from '../src/world/area';
import { AREA_MISSIONS, CLEANUPS, SUPPLIES } from '../src/world/missions';
import { BOATS } from '../src/physics';

const FILES = { tejo: 'tagus', medio: 'medio', arcachon: 'arcachon', aveiro: 'aveiro', pasaia: 'pasaia', azores: 'azores', madeira: 'madeira', oeste: 'oeste', delos: 'delos', leziria: 'leziria', ribatejo: 'ribatejo' } as const;

describe('sailing areas', () => {
  for (const id of AREA_IDS) {
    const area = AREAS[id];
    const meta = JSON.parse(readFileSync(new URL(`../src/assets/map/${FILES[id]}.json`, import.meta.url), 'utf8'));
    const names = new Set<string>([...meta.places.map((p: { name: string }) => p.name), ...area.extraPlaces.map((p) => p.name)]);
    it(`${id}: every port is a place on its map`, () => {
      expect(area.ports.filter((p) => !names.has(p))).toEqual([]);
    });
    it(`${id}: its lighthouses are on the map (scripts/fetch-lighthouses.mjs)`, () => {
      expect(Array.isArray(meta.lighthouses)).toBe(true);
      // The middle Tagus has none, and Delos in 88 BC none of today's.
      // The river sections have none, and Delos in 88 BC none of today's.
      if (!['medio', 'leziria', 'ribatejo', 'delos'].includes(id)) expect(meta.lighthouses.length).toBeGreaterThan(0);
    });
    it(`${id}: missions start and end at its ports, with a boat the game has`, () => {
      const m = AREA_MISSIONS[id];
      const marks = area.extraPlaces.filter((p) => p.kind === 'mark').map((p) => p.name);
      const places = [
        ...m.courses.map((c) => c.at),
        ...m.routes.flatMap((r) => [r.from, r.to]),
        ...m.grounds.map((g) => g.at),
        ...CLEANUPS[id].map((c) => c.at),
        ...SUPPLIES[id].map((c) => c.from),
      ];
      expect(places.filter((p) => !area.ports.includes(p) && !marks.includes(p))).toEqual([]);
      expect(SUPPLIES[id].filter((c) => !BOATS.some((b) => b.id === c.boat) || !BOATS.some((b) => b.id === c.meetBoat))).toEqual([]);
      expect(m.routes.filter((r) => !BOATS.some((b) => b.id === r.boat))).toEqual([]);
      expect(BOATS.some((b) => b.id === area.boat)).toBe(true);
    });
  }
  it('the Oeste has the lighthouses of the Berlenga, Cabo Carvoeiro and Nazaré', () => {
    const meta = JSON.parse(readFileSync(new URL('../src/assets/map/oeste.json', import.meta.url), 'utf8'));
    const names = meta.lighthouses.map((l: { name: string }) => l.name);
    for (const n of ['Farol da Berlenga', 'Cabo Carvoeiro', 'Farol da Nazaré']) expect(names).toContain(n);
  });
  it('mission ids are unique across areas', () => {
    const ids = AREA_IDS.flatMap((id) => [...AREA_MISSIONS[id].courses.map((c) => c.id), ...AREA_MISSIONS[id].routes.map((r) => r.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
