import type { BoatSpec } from '../types';

// PLACEHOLDER, under development (not offered in the games yet): the Varino, a Tagus cargo
// boat of the upper estuary and the Lezíria. A long, flat-bottomed hull. The rig and every
// number here are stand-ins from our generated model (scripts/boats/varino.mjs), to be
// replaced from photos, plans and the museum's notes.

const mass = 12000; // kg
const lwl = 15.7;

export const VARINO: BoatSpec = {
  id: 'varino',
  name: 'Varino',
  description: 'A Tagus cargo boat of the upper estuary and the Lezíria (being built: a stand-in for now).',
  home: 'leziria',
  length: 17,
  beam: 4.4,
  draft: 0.49,
  mass,
  gm: 1.6,
  rollPeriod: 4,
  hull: {
    waterlineLength: lwl,
    wettedArea: 2.6 * Math.sqrt((mass / 1025) * lwl),
    cf: 0.005,
    waveCoef: 0.04,
    lateralArea: 7.7, // a flat bottom: it makes leeway
    lateralCentre: -0.6,
    liftSlope: 2.2,
    stallDeg: 22,
    windageArea: 8,
  },
  rudder: { area: 0.8, x: -8.8, liftSlope: 3.2, stallDeg: 25, maxAngleDeg: 35 },
  sails: [{ id: 'main', name: 'Mainsail', group: 'main', area: 84, pivot: [2.78, 0], ceDistance: 3.18, ceHeight: 6.67, minAngle: 15, maxAngle: 80, efficiency: 0.8 }],
  modes: [{ id: 'sailing', name: 'Sailing', description: 'Sail set.', sails: ['main'] }],
};
