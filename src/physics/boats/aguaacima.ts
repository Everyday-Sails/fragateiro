import type { BoatSpec } from '../types';

// PLACEHOLDER, under development (not offered in the games yet): the Barco d'água acima
// ("upriver boat"), which carried goods up the Tagus from Lisbon to Santarém and beyond. A
// shallow, flat-bottomed river hull. The rig and every number here are stand-ins from our
// generated model (scripts/boats/aguaacima.mjs), to be replaced from photos and plans.

const mass = 7000; // kg
const lwl = 12.95;

export const AGUAACIMA: BoatSpec = {
  id: 'aguaacima',
  name: "Barco d'água acima",
  description: 'The upriver boat of the Tagus, to Santarém and beyond (being built: a stand-in for now).',
  home: 'ribatejo',
  length: 14,
  beam: 3.6,
  draft: 0.39,
  mass,
  gm: 1.3,
  rollPeriod: 3.5,
  hull: {
    waterlineLength: lwl,
    wettedArea: 2.6 * Math.sqrt((mass / 1025) * lwl),
    cf: 0.005,
    waveCoef: 0.04,
    lateralArea: 5,
    lateralCentre: -0.49,
    liftSlope: 2.2,
    stallDeg: 22,
    windageArea: 6,
  },
  rudder: { area: 0.58, x: -7.3, liftSlope: 3.2, stallDeg: 25, maxAngleDeg: 35 },
  // A square sail turns about the mast; its yard cannot be braced closer than about 35°.
  sails: [{ id: 'main', name: 'Square sail', group: 'main', area: 66, pivot: [2, 0], ceDistance: 0, ceHeight: 5.8, minAngle: 35, maxAngle: 90, efficiency: 0.75 }],
  modes: [{ id: 'sailing', name: 'Sailing', description: 'Square sail set.', sails: ['main'] }],
};
