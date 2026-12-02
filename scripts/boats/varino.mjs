// PLACEHOLDER (under development): the Varino, a Tagus cargo boat of the upper estuary and
// the Lezíria (salt, hay, grain, between Lisbon, Vila Franca and the river ports). A long,
// flat-bottomed hull. The rig here is a stand-in (one big four-sided sail): to be redrawn from
// photos and plans.
//   node scripts/generate-boat.mjs scripts/boats/varino.mjs src/assets/models/varino.glb

export default {
  name: 'varino',
  length: 17,
  beam: 4.4,
  mass: 12000,
  hull: {
    sheer: { mid: 0.9, lowAt: 0.55, bowRise: 1.0, sternRise: 0.4 },
    stemReach: 2.2,
    drag: 0.05,
    maxBeamAt: 0.5,
    planFullness: 0.7,
    bilge: 0.25, // flat bottom
    widestAt: 0.85,
    tumblehome: 0.02,
    planking: 0.05,
    floor: 0.1,
    thwarts: [4.5, 9.0, 13.5],
    keel: { from: 2.0, depth: 0.08 },
    paint: { bottomTop: 0.05, stripe: 0.04, wale: 0.22 },
    colors: { bottom: '#2b2420', topsides: '#1f2f45', stripe: '#d9b13b', wale: '#3a2a20', interior: '#8a6a48', floor: '#6d5238', spar: '#5b4128', sail: '#e4dccb' },
  },
  masts: [{ id: 'main', s: 6.0, foot: 0.2, top: 13.5, rakeDeg: 4, radius: 0.14 }],
  sails: [
    { id: 'main', mast: 'main', sailName: 'Vela', yardName: 'Verga', yardRadius: 0.12, z: 0.2, belly: 0.5, corners: { tack: [5.2, 1.4], throat: [5.0, 11.0], peak: [12.5, 13.0], clew: [13.5, 1.5] } },
  ],
  rudder: {
    pin: { s: 17.0, rake: 0.05 },
    blade: [[17.1, -0.75], [18.1, -0.65], [18.2, 0.2], [17.5, 0.8], [17.2, 1.1]],
    tiller: { from: [17.1, 1.1, 0], to: [15.2, 1.2, 0], radius: 0.05 },
  },
};
