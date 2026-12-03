// PLACEHOLDER (under development): the Barco d'água acima ("upriver boat"), which carried
// goods up the Tagus from Lisbon to Santarém and beyond. A shallow, flat-bottomed river hull
// for the sandbanks above Vila Franca. The rig here is a stand-in (a square sail, for running
// up the river with the sea breeze): to be redrawn from photos and plans.
//   node scripts/generate-boat.mjs scripts/boats/aguaacima.mjs src/assets/models/aguaacima.glb

export default {
  name: 'aguaacima',
  length: 14,
  beam: 3.6,
  mass: 7000,
  hull: {
    sheer: { mid: 0.75, lowAt: 0.55, bowRise: 0.9, sternRise: 0.35 },
    stemReach: 1.8,
    drag: 0.03,
    maxBeamAt: 0.5,
    planFullness: 0.7,
    bilge: 0.2,
    widestAt: 0.85,
    tumblehome: 0.02,
    planking: 0.045,
    floor: 0.05,
    thwarts: [3.5, 7.5, 11.0],
    keel: { from: 1.6, depth: 0.05 },
    paint: { bottomTop: 0.04, stripe: 0.035, wale: 0.2 },
    colors: { bottom: '#2b2420', topsides: '#7a2a20', stripe: '#e8e2d0', wale: '#3a2a20', interior: '#8a6a48', floor: '#6d5238', spar: '#5b4128', sail: '#e9e2d2' },
  },
  masts: [{ id: 'main', s: 5.2, foot: 0.1, top: 10.5, rakeDeg: 0, radius: 0.12 }],
  sails: [{ id: 'main', type: 'square', mast: 'main', sailName: 'Vela', yardName: 'Verga', yardRadius: 0.1, s: 5.0, head: 9.8, foot: 1.8, width: 8, footWidth: 8.4, belly: 0.45 }],
  rudder: {
    pin: { s: 14.0, rake: 0.05 },
    blade: [[14.1, -0.6], [15.0, -0.5], [15.1, 0.2], [14.5, 0.7], [14.2, 0.95]],
    tiller: { from: [14.1, 0.95, 0], to: [12.4, 1.05, 0], radius: 0.045 },
  },
};
