// Free sailing on the Tagus: switch between the Falua and the Muleta.
import { setupApp } from '../../src/ui/app';
import { BOATS, GustyWind, NO_CURRENT, SailboatSim, defaultControls, deg2rad, groupsInMode, type BoatSpec, type GridCurrent } from '../../src/physics';
import { BOAT_VISUALS, LITE_URLS } from '../../src/engine/boatVisuals';
import { TrashView } from '../../src/engine/trashView';
import { WhaleView } from '../../src/engine/whaleView';
import { WhaleHunt } from '../../src/world/whaling';
import { COLLISION_PENALTY, SupplyRun, TrashField, touching } from '../../src/world/challenges';
import { BoatView } from '../../src/engine/boatView';
import { CAMERA_VIEWS, CameraRig } from '../../src/engine/cameraRig';
import { ForceArrows } from '../../src/engine/forceArrows';
import { Input } from '../../src/engine/input';
import { TouchControls, isTouchDevice } from '../../src/engine/touchControls';
import { graphicsSettings, loadGraphicsLevel, saveGraphicsLevel, type GraphicsLevel } from '../../src/engine/graphics';
import { GamepadInput, PAD, activateFocus, moveFocus, type PadState } from '../../src/ui/gamepad';
import { createMapView, loadCurrent, loadMapMask, type MapView } from '../../src/engine/mapView';
import { getArea, toMapXY } from '../../src/world/area';
import { getEdition } from '../../src/world/edition';

const AREA = getArea();
import { NetView } from '../../src/engine/netView';
import { createSailingScene, type TimeOfDay } from '../../src/engine/scene';
import { WindView } from '../../src/engine/windView';
import { Sound } from '../../src/engine/sound';
import { Birds } from '../../src/engine/birds';
import { Wildlife } from '../../src/engine/wildlife';
import { Traffic } from '../../src/engine/traffic';
import { CourseView } from '../../src/engine/courseView';
import { MissionMenu } from '../../src/ui/missionMenu';
import { Drill, slalomBuoys } from '../../src/world/drills';
import { Narrator, type Caption } from '../../src/world/narrator';
import { MomentDetector } from '../../src/world/moments';
import { bankFor, loadNarrationMode, saveNarrationMode, type NarrationMode } from '../../src/world/narrativeBanks';
import gamesConfig from '../../content/minigames.json';
import { DRILLS, DRILL_RULES, LEVELS, checkGames, type GamesConfig, MINIGAMES, MissionRun, bestTimeKey, buildCourse, makeMission, type Level, type Mission } from '../../src/world/missions';
import { FishingGround } from '../../src/world/fishing';
import { ShoalView } from '../../src/engine/shoalView';
import { SailingHud, loadTimeOfDay, type Navigation } from '../../src/ui/hud';
import { getLang, t, tMaybe } from '../../src/i18n';
import { Matrix, Vector3 } from '@babylonjs/core';
import { Minimap } from '../../src/ui/minimap';
import { findDestinations, freeRun, sailableHeading, type Destination } from '../../src/world/destinations';
import { hullAfloat, type LandMask } from '../../src/world/landMask';
import type { Terrain } from '../../src/world/terrain';

// Installable as an app, with an offline copy (public/manifest.webmanifest, public/sw.js).
setupApp('../../');

const RUDDER_RATE = 1.6; // full travel per second
const RUDDER_RETURN = 1.2;
const SHEET_RATE = 0.35;
/** Turning rate when aground (pushing off with an oar), rad/s. */
const PUSH_OFF_RATE = 0.25;
const START_HEADING = deg2rad(90);

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
loading.textContent = t('game.loading');
document.title = t(AREA.id === 'tejo' ? 'game.pageTitle' : `game.pageTitle.${AREA.id}`);
document.documentElement.lang = getLang();
const { engine, scene, camera, water, skyColor, sunDirection, fogDensity, sky, setTimeOfDay } = createSailingScene(canvas);
const cameraRig = new CameraRig(camera);
const arrows = new ForceArrows(scene);
const netView = new NetView(scene);
const windView = new WindView(scene);
const sound = new Sound();
const pad = new GamepadInput();
const birds = new Birds(scene);
const input = new Input();

const wind = new GustyWind(0, 12 * 0.514444, 0, 0); // 12 knots
let gusty = false;
const views = new Map<string, BoatView>();
/** The boats of this area's age: today's boats, or the ships of antiquity (Delos). */
const AREA_BOATS = BOATS.filter((b) => (b.era === 'ancient') === !!AREA.ancient);
let spec: BoatSpec = AREA_BOATS.find((b) => b.id === AREA.boat) ?? AREA_BOATS[0];
let sim = new SailboatSim(spec, wind, { heading: START_HEADING });
let view: BoatView;
let mask: LandMask;
let terrain: Terrain | undefined;
let mapView: MapView;
let minimap: Minimap;
let traffic: Traffic | undefined;
let wildlife: Wildlife | undefined;
let trafficOn = true;
let start = { x: 0, y: 0 };
let aground = false;
/** The tidal stream at the height of the ebb (areas with a stream map), and how it runs now. */
let current: GridCurrent | undefined;
let tide: 'slack' | 'ebb' | 'flood' = 'slack';
/** The anchor (where it lies and the cable out), when down. */
let anchorDown: { x: number; y: number; rode: number } | null = null;
let destinations: Destination[] = [];
let nextDestination = 0;
/** Simulated seconds per real second: speeds stay realistic, the trip goes faster. */
const EDITION = getEdition();
let timeScale = EDITION.timeScale;
/** Difficulty: easy trims the sails automatically; hard turns off the balanced sails and
 * the help with tacking that comes with them. */
let level: Level = loadLevel();
let mission: Mission = makeMission('free', 'Lisboa', AREA_BOATS[0].id, AREA_BOATS);
/** The shoals of the fishing ground, during a fishing trip. */
let fishing: FishingGround | null = null;
/** Clean-up: the rubbish to pick up. */
let trash: TrashField | null = null;
/** Supply run: its phases, and the boat at anchor it goes to. */
let supply: SupplyRun | null = null;
let anchored: { sim: SailboatSim; view?: BoatView; x: number; y: number } | null = null;
/** Whaling: the hunt and its whale. */
let hunt: WhaleHunt | null = null;
/** Where the whale was last seen (its blow), shown while it is under water. */
let lastSeen: { x: number; y: number } | null = null;
/** A drill, its buoys (the slalom; the anchor spot), and whether it set the clock to real time. */
let drill: Drill | null = null;
let drillMarks: { x: number; y: number }[] = [];
let drillClock = false;
let landscapeHinted = false;
/** Narration (content/narrative): the narrator of this mini-game, and the moments it hears. */
let narrationMode: NarrationMode = loadNarrationMode();
let narrator: Narrator | null = null;
let moments: MomentDetector | null = null;
/** For moments the mission reports: the net, the catch, the goal's name, the whale. */
let lastNet = false;
let halfCatch = false;
let lastGoal = '';
let whaleUp = false;
/** A busy crossing is on (crowd, gusts and wind shifts). */
let busy = false;
/** Game time of the last collision (one penalty per contact). */
let lastHit = -Infinity;
let run: MissionRun | null = null;
let missionDone = false;
/** Boat a mission requires (others cannot be chosen meanwhile), or null in free sailing. */
let requiredBoat: string | null = null;
let target: Destination | null = null;
let targetSince = 0;
let arrivedAt: number | null = null;
const ARRIVAL_RADIUS = 150; // m
let paused = false;
let time = 0;

const hud = new SailingHud(document.getElementById('hud')!, AREA_BOATS, {
  onBoat: (id) => void switchBoat(id),
  onMode: (id) => setMode(id),
  onSheet: (g, v) => (sim.controls.sheets[g] = v),
  onWind: (fromDeg, speed, g) => {
    wind.fromDeg = fromDeg;
    wind.speed = speed;
    gusty = g;
    wind.gust = g ? 0.3 : 0;
    wind.shiftDeg = g ? 15 : 0;
  },
  onForces: (v) => (arrows.visible = v),
  onCameraView: (v) => cameraRig.setView(v),
  onCameraDistance: (d) => cameraRig.setDistance(d),
  onCameraHeight: (h) => cameraRig.setElevation(h),
  onTimeScale: (k) => (timeScale = k),
  onTimeOfDay: (id) => setTimeOfDay(id as TimeOfDay),
  onTide: (id) => {
    mask.lowTide = id === 'low';
    mapView?.setLowTide(mask.lowTide);
  },
  onCurrent: (id) => {
    tide = id as typeof tide;
    if (current) current.factor = tide === 'ebb' ? 1 : tide === 'flood' ? -1 : 0;
  },
  onAnchor: () => toggleAnchor(),
  onFish: () => {
    // Between sailing and the mode with the net out.
    const net = spec.modes.find((m) => m.net);
    if (net) setMode(sim.mode.net ? spec.modes.find((m) => !m.net)!.id : net.id);
  },
  onNarration: (mode) => {
    narrationMode = mode as NarrationMode;
    saveNarrationMode(narrationMode);
    // Applies to the mission under way at once (it starts the narration over).
    if (run && !missionDone) startNarration(mission);
    else if (narrationMode === 'off') {
      narrator = null;
      hud.caption(null);
    }
  },
  onMissions: () => {
    paused = true;
    menu.show();
  },
  onGraphics: (level) => applyGraphics(level as GraphicsLevel),
  onStop: () => {
    paused = true;
    menu.show();
  },
  onWindVisible: (on) => windView.setVisible(on),
  onSound: (on) => sound.setMuted(!on),
  onTraffic: (on) => {
    trafficOn = on;
    traffic?.setVisible(on);
  },
}, { fromDeg: wind.fromDeg, speed: wind.speed, gusty, narration: narrationMode });
// Phones and tablets: gestures on the 3D view steer and trim; the camera keeps its views
// (buttons) but does not orbit with one finger.
const touch = new TouchControls(canvas, {
  onSheets: (delta) => {
    if (level === 'easy') return;
    for (const g of groupsInMode(spec, sim.controls.mode)) {
      sim.controls.sheets[g] = Math.max(0, Math.min(1, (sim.controls.sheets[g] ?? 0.5) + delta));
    }
  },
  onZoom: (factor) => cameraRig.setDistance(cameraRig.distance * factor),
});
if (isTouchDevice()) camera.inputs.removeByType('ArcRotateCameraPointersInput');
input.bindHoldButton(hud.rudderLeft, 'KeyA');
input.bindHoldButton(hud.rudderRight, 'KeyD');

/** Boats load the first time they are picked (only the first one loads at start). */
const pending = new Map<string, Promise<BoatView>>();
function loadView(id: string): Promise<BoatView> {
  let p = pending.get(id);
  if (!p) {
    const b = BOATS.find((x) => x.id === id)!;
    p = BoatView.load(scene, b, BOAT_VISUALS[id]).then((v) => {
      v.setVisible(false);
      views.set(id, v);
      return v;
    });
    pending.set(id, p);
    p.catch(() => pending.delete(id)); // allow a retry
  }
  return p;
}

/** The boat last asked for (may still be loading). */
let wanted = AREA_BOATS[0].id;

async function switchBoat(id: string): Promise<void> {
  if (requiredBoat && id !== requiredBoat) return;
  wanted = id;
  if (id === spec.id) return;
  if (!views.has(id)) {
    hud.setBoatLoading(id, true);
    try {
      await loadView(id);
    } catch (e) {
      console.error(e);
      return;
    } finally {
      hud.setBoatLoading(id, false);
    }
    if (wanted !== id) return; // another boat was picked meanwhile
  }
  const old = sim.state;
  spec = BOATS.find((b) => b.id === id)!;
  sim = new SailboatSim(spec, wind, { x: old.x, y: old.y, heading: old.heading, u: old.u, v: old.v, r: old.r, time: old.time });
  view.setVisible(false);
  view = views.get(id)!;
  view.setVisible(true);
  arrows.reset();
  hud.setBoat(spec, sim.controls);
}

function setMode(id: string): void {
  const sheets = sim.controls.sheets;
  sim.controls = { ...defaultControls(spec, id), sheets: { ...defaultControls(spec, id).sheets, ...sheets } };
  if (id === 'fishing') for (const g of groupsInMode(spec, id)) sim.controls.sheets[g] = 0.1; // fishing starts with sheets in
  hud.setBoat(spec, sim.controls);
}

function cycleMode(): void {
  const i = spec.modes.findIndex((m) => m.id === sim.controls.mode);
  setMode(spec.modes[(i + 1) % spec.modes.length].id);
}

/** Cable let out: five times the depth of the river's usual anchorages (about 5 m), m. */
const ANCHOR_RODE = 25;

/** Drop the anchor where the bow is, or weigh it. */
/** The graphics setting: resolution, and how far out trees and houses are drawn. */
function applyGraphics(level: GraphicsLevel): void {
  saveGraphicsLevel(level);
  const g = graphicsSettings(level, window.devicePixelRatio || 1);
  scene.getEngine().setHardwareScalingLevel(g.pixelScale);
  mapView?.setDetail(g.treeRange, g.houseRange);
}

function toggleAnchor(): void {
  if (anchorDown) {
    weighAnchor();
    return;
  }
  const s = sim.state;
  const bow = spec.length / 2;
  anchorDown = { x: s.x + Math.sin(s.heading) * bow, y: s.y + Math.cos(s.heading) * bow, rode: ANCHOR_RODE };
  hud.setAnchor(true);
}

function weighAnchor(): void {
  anchorDown = null;
  hud.setAnchor(false);
}

function restart(): void {
  weighAnchor();
  sim = new SailboatSim(spec, wind, { ...start, heading: START_HEADING });
  aground = false;
  hud.setBoat(spec, sim.controls);
}

/** Move the boat (stopped) to a town's mooring, bow towards open water. */
function teleport(d: Destination): void {
  weighAnchor();
  const t = sim.state.time;
  const heading = sailableHeading(mask, d.x, d.y, d.heading, wind.at(t, d.x, d.y).from, spec.length);
  sim = new SailboatSim(spec, wind, { x: d.x, y: d.y, heading, time: t });
  sim.controls.mode = spec.modes[0].id;
  aground = false;
  camera.target.set(d.x, camera.target.y, d.y);
  targetSince = sim.state.time;
  arrivedAt = null;
  hud.setBoat(spec, sim.controls);
}

/**
 * Advance the boat, but never onto land. When a step would put the hull on land the boat
 * stays where it was, stopped; the rudder keys then turn it in place (like pushing off with
 * an oar) until the wind can carry it back into open water.
 */
function stepWithLand(dt: number): void {
  const s = sim.state;
  const before = { x: s.x, y: s.y, heading: s.heading };
  sim.step(dt);
  if (hullAfloat(mask, s.x, s.y, s.heading, spec.length)) {
    aground = false;
    return;
  }
  if (!aground) pad.rumble(); // a bump on the controller as she touches
  aground = true;
  Object.assign(s, before, { u: 0, v: 0, r: 0 });
  const turn = sim.controls.rudder * PUSH_OFF_RATE * dt;
  if (turn && hullAfloat(mask, s.x, s.y, s.heading + turn, spec.length)) s.heading += turn;
}

input.onPress('KeyM', cycleMode);
input.onPress('KeyL', () => toggleAnchor());
input.onPress('KeyB', () => {
  if (requiredBoat) return;
  const i = AREA_BOATS.findIndex((b) => b.id === wanted);
  void switchBoat(AREA_BOATS[(i + 1) % AREA_BOATS.length].id);
});
input.onPress('KeyP', () => (paused = !paused));
input.onPress('KeyJ', () => hud.toggleSettings());
input.onPress('KeyN', () => {
  sound.setMuted(sound.enabled);
  hud.setSound(sound.enabled);
});
input.onPress('KeyR', () => (run ? void startMission(mission, level) : restart()));
for (const v of CAMERA_VIEWS) input.onPress(`Digit${v.key}`, () => cameraRig.setView(v.id));
input.onPress('KeyC', () => cameraRig.setView('back'));
cameraRig.onChange = () => hud.setCamera(cameraRig.view, cameraRig.distance, cameraRig.elevation);
hud.setCamera(cameraRig.view, cameraRig.distance, cameraRig.elevation);
input.onPress('KeyF', () => {
  arrows.visible = !arrows.visible;
  hud.setForces(arrows.visible);
});

/** The game controller this frame (null without one). */
let padNow: PadState | null = null;

function applyInput(dt: number): void {
  const c = sim.controls;
  const left = input.held('KeyA', 'ArrowLeft') || !!padNow?.held(PAD.Left);
  const right = input.held('KeyD', 'ArrowRight') || !!padNow?.held(PAD.Right);
  if (touch.rudder !== null) c.rudder = touch.rudder;
  else if (left !== right) c.rudder = Math.max(-1, Math.min(1, c.rudder + (right ? 1 : -1) * RUDDER_RATE * dt));
  else c.rudder -= Math.sign(c.rudder) * Math.min(Math.abs(c.rudder), RUDDER_RETURN * dt);

  if (level === 'easy') {
    // The crew trims: every sail eased to the best angle for the wind it feels.
    Object.assign(c.sheets, sim.bestSheets());
    return;
  }
  const haul = input.held('KeyW', 'ArrowUp');
  const ease = input.held('KeyS', 'ArrowDown');
  // The controller's right stick: up hauls in, down eases out, faster the further it goes.
  const stick = padNow?.ry ?? 0;
  const rate = haul !== ease ? (ease ? 1 : -1) : stick;
  if (rate) {
    for (const g of groupsInMode(spec, c.mode)) {
      c.sheets[g] = Math.max(0, Math.min(1, (c.sheets[g] ?? 0.5) + rate * SHEET_RATE * dt));
    }
  }
}

/**
 * The game controller, once a frame. In the menus and the settings panel the D-pad (or the
 * left stick) moves between the buttons, A presses, B goes back. Sailing: the D-pad steers,
 * the right stick works the sheets, the left stick zooms (up and down) and changes the view
 * (left and right); A drops or weighs the anchor, B stops the game, X changes mode (the net),
 * Y the boat, Menu pauses, View opens the settings.
 */
function readPad(dt: number): void {
  padNow = pad.poll();
  const p = padNow;
  if (!p) return;
  const ui = menu.open ? menu.element : hud.settingsOpen ? hud.settingsPanel : null;
  if (ui) {
    padNow = null; // no steering while in a menu
    const dx = (p.pressed(PAD.Right) ? 1 : 0) - (p.pressed(PAD.Left) ? 1 : 0) || p.flickX;
    const dy = (p.pressed(PAD.Down) ? 1 : 0) - (p.pressed(PAD.Up) ? 1 : 0) || p.flickY;
    if (dx || dy) moveFocus(ui, dx, dy);
    if (p.pressed(PAD.A)) activateFocus(ui);
    if (p.pressed(PAD.B)) {
      if (ui === hud.settingsPanel) hud.toggleSettings(false);
      else ui.querySelector<HTMLElement>('[data-back]')?.click();
    }
    if (p.pressed(PAD.View) && ui === hud.settingsPanel) hud.toggleSettings(false);
    return;
  }
  if (p.ly) cameraRig.setDistance(cameraRig.distance * Math.exp(p.ly * 1.5 * dt));
  if (p.flickX) {
    const views = CAMERA_VIEWS.map((v) => v.id);
    const i = views.indexOf(cameraRig.view);
    cameraRig.setView(views[(i + p.flickX + views.length) % views.length]);
  }
  if (p.pressed(PAD.A)) toggleAnchor();
  if (p.pressed(PAD.B)) {
    paused = true;
    menu.show();
  }
  if (p.pressed(PAD.X)) cycleMode();
  if (p.pressed(PAD.Y) && !requiredBoat) {
    const i = AREA_BOATS.findIndex((b) => b.id === wanted);
    void switchBoat(AREA_BOATS[(i + 1) % AREA_BOATS.length].id);
  }
  if (p.pressed(PAD.Menu)) paused = !paused;
  if (p.pressed(PAD.View)) hud.toggleSettings(true);
}

const courseView = new CourseView(scene);
const shoalView = new ShoalView(scene);
const trashView = new TrashView(scene);
const whaleView = new WhaleView(scene);

/** Where a mission place is: a port's mooring, or a mark (a named place that is not a port). */
function placeTarget(name: string): { x: number; y: number } | null {
  const d = destinations.find((x) => x.name === name);
  if (d) return d;
  const p = mask.meta.places.find((x) => x.name === name);
  return p ? mask.nearestWater(p.x, p.y, 2000, (a, b) => mask.isReachable(a, b)) : null;
}

/** Undo what the last challenge set up: rubbish, the boat at anchor, the crowd and the gusts. */
function clearChallenge(): void {
  drill = null;
  drillMarks = [];
  trash = null;
  trashView.setField(null);
  hunt = null;
  lastSeen = null;
  whaleView.update(null, 0, 0);
  supply = null;
  anchored?.view?.dispose();
  anchored = null;
  if (busy) {
    traffic?.clearCrowd();
    wind.gust = gusty ? 0.3 : 0;
    wind.shiftDeg = gusty ? 15 : 0;
    busy = false;
  }
}

/** A boat lying at anchor (for a supply run), drawn with its light model. */
function anchorBoat(id: string, x: number, y: number): void {
  const aspec = BOATS.find((b) => b.id === id);
  if (!aspec) return;
  const a = { sim: new SailboatSim(aspec, wind, { x, y, heading: wind.at(sim.state.time, x, y).from, time: sim.state.time }), x, y } as NonNullable<typeof anchored>;
  for (const g of Object.keys(a.sim.controls.sheets)) a.sim.controls.sheets[g] = 1; // sails let fly
  anchored = a;
  void BoatView.load(scene, aspec, { ...BOAT_VISUALS[id], url: LITE_URLS[id] }).then((v) => {
    if (anchored === a) a.view = v;
    else v.dispose();
  });
}
const menu = new MissionMenu(document.getElementById('hud')!, AREA_BOATS, readBest, (m, l) => void startMission(m, l), level);

function loadLevel(): Level {
  try {
    const l = localStorage.getItem('fragateiro.level');
    if (l === 'easy' || l === 'medium' || l === 'hard') return l;
  } catch {
    // storage blocked: use the default
  }
  return 'medium';
}

function readBest(id: string, l: Level): number | null {
  try {
    const v = localStorage.getItem(bestTimeKey(id, l));
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

/** Start a mission at a level: boat, start position, course or destination, clock. */
async function startMission(m: Mission, l: Level): Promise<void> {
  menu.hide();
  level = l;
  // Each mission starts with the anchor up.
  weighAnchor();
  try {
    localStorage.setItem('fragateiro.level', l);
  } catch {
    // storage blocked: the level is just not remembered
  }
  mission = m;
  missionDone = false;
  run = null;
  fishing = null;
  shoalView.clear();
  clearChallenge();
  courseView.setCourse(null);
  target = null;
  mapView.setTarget(null);
  // Free sailing starts in the chosen boat but lets you change; missions keep their boat.
  requiredBoat = null;
  if (m.boat !== spec.id) await switchBoat(m.boat);
  requiredBoat = m.kind === 'free' ? null : m.boat;
  const levelName = LEVELS.find((x) => x.id === l)!.name;
  // Drills run in real time; mini-games start at the edition's clock (3×; the player can change
  // it in the settings); other missions keep the clock chosen.
  if (m.kind === 'drill' || drillClock || m.id.startsWith('mini-')) {
    drillClock = m.kind === 'drill';
    timeScale = drillClock ? 1 : EDITION.timeScale;
    hud.setTimeScale(timeScale);
  }
  if (m.kind === 'free') {
    const from = destinations.find((d) => d.name === m.from);
    if (from) teleport(from);
  } else if (m.kind === 'fishing') {
    const at = destinations.find((d) => d.name === m.at);
    if (at) {
      teleport(at);
      // The ground: open water about a kilometre off the port.
      let centre = { x: at.x + Math.sin(at.heading) * 1000, y: at.y + Math.cos(at.heading) * 1000 };
      if (!mask.isReachable(centre.x, centre.y)) centre = { x: at.x, y: at.y };
      fishing = new FishingGround(mask, centre, 6, Math.random, { x: sim.state.x, y: sim.state.y });
      run = new MissionRun(m, sim.state.time, null, null);
    }
  } else if (m.kind === 'transport') {
    const from = destinations.find((d) => d.name === m.from);
    const to = placeTarget(m.to);
    if (from && to) {
      teleport(from);
      // A start out on the water (a little before the destination), pointing towards it.
      if (m.start) startOnWater(toMapXY(mask.meta.origin, m.start), to);
      run = new MissionRun(m, sim.state.time, null, { x: to.x, y: to.y });
      if (m.busy && traffic) {
        // Busy waters: a crowd of the river's boats, strong gusts and the wind swinging.
        busy = true;
        // The area's own boats (or, where it has none, the one being sailed).
        const local = BOATS.filter((b) => (b.home ?? 'tejo') === AREA.id);
        const crowd = local.length ? local : [spec];
        traffic.addCrowd(Array.from({ length: 12 }, (_, i) => crowd[i % crowd.length]), sim.state);
        wind.gust = 0.45;
        wind.shiftDeg = 35;
        hud.toast(t('busy.toast'));
      }
    }
  } else if (m.kind === 'whaling') {
    const from = destinations.find((d) => d.name === m.from);
    if (from) {
      teleport(from);
      hunt = new WhaleHunt(mask, { x: from.x, y: from.y }, sim.state.time, Math.random, EDITION.whaleDistance);
      lastSeen = { x: hunt.whale.x, y: hunt.whale.y };
      run = new MissionRun(m, sim.state.time, null, null);
      hud.toast(t('whale.spotted'));
    }
  } else if (m.kind === 'run') {
    // Downwind or upwind to a mark: the wind is set along the longest open stretch of water
    // from the start, so the run is clear of the shore.
    const from = destinations.find((d) => d.name === m.from);
    const to = m.to ? placeTarget(m.to) : null;
    if (from && to) {
      // From a port (or a point on the water) to another port: the wind blows along the way,
      // from the start (downwind) or from the destination (upwind).
      teleport(from);
      const s0 = m.start ? toMapXY(mask.meta.origin, m.start) : { x: from.x, y: from.y };
      const dir = Math.atan2(to.x - s0.x, to.y - s0.y);
      const windFrom = m.dir === 'downwind' ? dir + Math.PI : dir;
      wind.fromDeg = ((((windFrom * 180) / Math.PI) % 360) + 360) % 360;
      hud.setWindFrom(wind.fromDeg);
      startOnWater(s0, to);
      run = new MissionRun(m, sim.state.time, null, { x: to.x, y: to.y });
    } else if (from) {
      const { s0, dir, length } = openStretch(from, m.distance);
      const d = Math.min(m.distance, length);
      const mark = { x: s0.x + Math.sin(dir) * d, y: s0.y + Math.cos(dir) * d };
      // Downwind: the wind blows towards the mark; upwind: from it. Start pointing across the
      // wind, ready to bear away or to beat.
      setOff(s0, m.dir === 'downwind' ? dir + Math.PI : dir, m.dir === 'downwind' ? dir : dir + Math.PI / 2.4, 1);
      run = new MissionRun(m, sim.state.time, null, mark);
    }
  } else if (m.kind === 'drill') {
    // In open water off the port, the wind set to the drill along the longest clear stretch.
    const from = destinations.find((d) => d.name === m.from);
    if (from) {
      const { s0, dir, length } = openStretch(from, 600);
      const deg = Math.PI / 180;
      if (m.drill === 'hold') setOff(s0, dir - 90 * deg, dir, 1.5); // wind on the beam
      else if (m.drill === 'gybe') setOff(s0, dir + Math.PI, dir + 25 * deg, 1.5); // a broad reach, down the stretch
      else if (m.drill === 'tack') setOff(s0, dir, dir + 50 * deg, 1.5); // close-hauled, up the stretch
      else if (m.drill === 'slalom') {
        drillMarks = slalomBuoys(s0, dir, m.goals?.turns ?? 4);
        setOff(s0, dir, dir + 50 * deg, 1.5);
      } else if (m.spot) {
        // A fixed anchorage (off the Cais das Colunas): sail there from the port and drop the
        // anchor on the spot, in the wind of the day.
        teleport(from);
        drillMarks = [toMapXY(mask.meta.origin, m.spot)];
      } else {
        // The anchor spot ahead on a beam reach: luff up into the wind to stop on it.
        const d = Math.min(m.distance ?? 250, length);
        drillMarks = [{ x: s0.x + Math.sin(dir) * d, y: s0.y + Math.cos(dir) * d }];
        setOff(s0, dir - 90 * deg, dir, 1.5);
      }
      if (drillMarks.length) courseView.setCourse({ start: s0, buoys: drillMarks }, false);
      drill = new Drill(m.drill, m.drill === 'anchor' ? drillMarks[0] : null, spec.length, m.goals, DRILL_RULES, !!m.dropAnchor);
      run = new MissionRun(m, sim.state.time, null, null);
      hud.toast(m.dropAnchor ? t('anchorage.toast') : t(`drill.${m.drill}.desc`));
    }
  } else if (m.kind === 'seaweed') {
    const at = destinations.find((d) => d.name === m.at);
    if (at) {
      teleport(at);
      let centre = { x: at.x + Math.sin(at.heading) * 600, y: at.y + Math.cos(at.heading) * 600 };
      if (!mask.isReachable(centre.x, centre.y)) centre = { x: at.x, y: at.y };
      trash = new TrashField(mask, centre, m.count, Math.random, { x: sim.state.x, y: sim.state.y }, EDITION.trashRadius * 0.6, 100, 150, ['seaweed']);
      trashView.setField(trash);
      run = new MissionRun(m, sim.state.time, null, null);
    }
  } else if (m.kind === 'cleanup') {
    const at = destinations.find((d) => d.name === m.at);
    if (at) {
      teleport(at);
      // The rubbish drifts about a kilometre off the port.
      let centre = { x: at.x + Math.sin(at.heading) * 900, y: at.y + Math.cos(at.heading) * 900 };
      if (!mask.isReachable(centre.x, centre.y)) centre = { x: at.x, y: at.y };
      trash = new TrashField(mask, centre, m.count, Math.random, { x: sim.state.x, y: sim.state.y }, EDITION.trashRadius);
      trashView.setField(trash);
      run = new MissionRun(m, sim.state.time, null, null);
    }
  } else if (m.kind === 'supply') {
    const from = destinations.find((d) => d.name === m.from);
    if (from) {
      teleport(from);
      const p = toMapXY(mask.meta.origin, m.meet);
      const meet = mask.nearestWater(p.x, p.y, 2000, (a, b) => mask.isReachable(a, b));
      supply = new SupplyRun(meet, { x: from.x, y: from.y }, ARRIVAL_RADIUS, EDITION.transferTime);
      // Museum edition: start part of the way out, and come home to that spot.
      const d = Math.hypot(from.x - meet.x, from.y - meet.y);
      if (EDITION.supplyStart !== null && d > EDITION.supplyStart) {
        const k = EDITION.supplyStart / d;
        const p0 = mask.nearestWater(meet.x + (from.x - meet.x) * k, meet.y + (from.y - meet.y) * k, 1000, (a, b) => mask.isReachable(a, b));
        teleport({ ...from, x: p0.x, y: p0.y, heading: Math.atan2(meet.x - p0.x, meet.y - p0.y) });
        supply = new SupplyRun(meet, p0, ARRIVAL_RADIUS, EDITION.transferTime);
      }
      anchorBoat(m.meetBoat, meet.x, meet.y);
      run = new MissionRun(m, sim.state.time, null, null);
    }
  } else if (m.kind === 'regatta') {
    const at = destinations.find((d) => d.name === m.at);
    if (at) {
      // The course is laid in open water about 700 m off the port, to the wind of the day.
      let centre = { x: at.x + Math.sin(at.heading) * 700, y: at.y + Math.cos(at.heading) * 700 };
      if (!mask.isReachable(centre.x, centre.y)) centre = { x: at.x, y: at.y };
      const windFrom = wind.at(sim.state.time, centre.x, centre.y).from;
      const course = buildCourse(mask, centre, windFrom, m.buoys, EDITION.regattaLength);
      if (course) {
        // Start just to leeward of the line, sailing across the wind.
        const sx = course.start.x - Math.sin(windFrom) * 80;
        const sy = course.start.y - Math.cos(windFrom) * 80;
        const heading = sailableHeading(mask, sx, sy, windFrom + Math.PI / 2, windFrom, spec.length);
        sim = new SailboatSim(spec, wind, { x: sx, y: sy, heading, u: 1.5, time: sim.state.time });
        aground = false;
        camera.target.set(sx, camera.target.y, sy);
        courseView.setCourse(course);
        run = new MissionRun(m, sim.state.time, course, null);
      }
    }
  }
  startNarration(m);
  // Phones held upright: the game is better sideways (said once, when the first mission starts).
  if (!landscapeHinted && matchMedia('(pointer: coarse) and (orientation: portrait) and (max-width: 900px)').matches) {
    landscapeHinted = true;
    hud.toast(t('hud.landscape'), 6);
  }
  hud.setMission(m.title, levelName, m.kind === 'free', requiredBoat, l === 'easy');
  if (m.kind === 'free') run = null;
  hud.setBoat(spec, sim.controls);
  paused = false;
}

/**
 * Open water off a port for a run or a drill: a start about 300 m out, the direction of the
 * longest clear stretch from there, and how far it is clear (less a margin), m.
 */
function openStretch(from: Destination, want: number): { s0: { x: number; y: number }; dir: number; length: number } {
  teleport(from);
  let s0 = { x: from.x + Math.sin(from.heading) * 300, y: from.y + Math.cos(from.heading) * 300 };
  if (!mask.isReachable(s0.x, s0.y)) s0 = { x: from.x, y: from.y };
  let best = 0;
  let dir = 0;
  for (let k = 0; k < 72; k++) {
    const h = (k / 72) * Math.PI * 2;
    const r = freeRun(mask, s0.x, s0.y, h, want + 400);
    if (r > best) {
      best = r;
      dir = h;
    }
  }
  return { s0, dir, length: Math.max(200, best - 250) };
}

/** Set the wind (from, rad) and put the boat at `p` with a heading and some way on. */
function setOff(p: { x: number; y: number }, windFrom: number, heading: number, u: number): void {
  wind.fromDeg = ((((windFrom * 180) / Math.PI) % 360) + 360) % 360;
  hud.setWindFrom(wind.fromDeg);
  weighAnchor();
  sim = new SailboatSim(spec, wind, { x: p.x, y: p.y, heading, u, time: sim.state.time });
  sim.controls.mode = spec.modes[0].id;
  aground = false;
  camera.target.set(p.x, camera.target.y, p.y);
}

/**
 * Put the boat (with some way on) at a point on the water, pointing towards `toward` or, if
 * that is too close to the wind or the shore, the nearest heading that is sailable.
 */
function startOnWater(p: { x: number; y: number }, toward: { x: number; y: number }): void {
  weighAnchor();
  const t0 = sim.state.time;
  const windFrom = wind.at(t0, p.x, p.y).from;
  const heading = sailableHeading(mask, p.x, p.y, Math.atan2(toward.x - p.x, toward.y - p.y), windFrom, spec.length);
  sim = new SailboatSim(spec, wind, { x: p.x, y: p.y, heading, u: 1.2, time: t0 });
  sim.controls.mode = spec.modes[0].id;
  aground = false;
  camera.target.set(p.x, camera.target.y, p.y);
}

/** A drill went wrong (capsized, out of time): say why and offer another go. */
function failDrill(why: string): void {
  missionDone = true;
  paused = true;
  menu.showFailed(mission, level, why, () => void startMission(mission, level));
}

/**
 * The narrator for a mini-game that has a line bank (content/narrative/from-tool/lines), unless
 * narration is off. Places named in its lines are watched for `near_place`.
 */
function startNarration(m: Mission): void {
  narrator = null;
  moments = null;
  hud.caption(null);
  lastNet = false;
  halfCatch = false;
  lastGoal = '';
  whaleUp = false;
  const game = /^mini-([a-z0-9]+)/.exec(m.id)?.[1];
  const bank = game && narrationMode !== 'off' ? bankFor(game) : null;
  if (!bank) return;
  const places = [('from' in m && m.from) || '', ('to' in m && m.to) || '', ('at' in m && m.at) || ''].filter(Boolean);
  narrator = new Narrator(bank, { lang: getLang(), playtest: narrationMode === 'test', boat: m.boat, area: AREA.id, places });
  if (!narrator.count) {
    narrator = null;
    return;
  }
  const watch = narrator.placesToWatch.map((n) => mask.meta.places.find((p) => p.name === n)).filter((p): p is NonNullable<typeof p> => !!p);
  moments = new MomentDetector(watch.map((p) => ({ name: p.name, x: p.x, y: p.y })));
  narrator.report('start', time);
}

/** Last time (real s) the trim error was worked out, and its value (for trim_good). */
let lastTrimAt = -Infinity;
let trimError: number | undefined;

/** A moment the mission itself reports (catch, pickup, alongside, the whale…). */
function moment(id: string): void {
  narrator?.report(id, time);
}

function finishMission(): void {
  if (!run) return;
  missionDone = true;
  // The narrator's last words and the logbook go on the result panel.
  moment('arrive');
  moment('mission_end');
  const closing: Caption[] = narrator?.flush() ?? [];
  const logbook = narrator ? { closing, curiosities: narrator.logbook, credits: narrator.credits } : undefined;
  hud.caption(null);
  const t = run.elapsed(sim.state.time);
  const before = readBest(mission.id, level);
  const record = before === null || t < before;
  if (record) {
    try {
      localStorage.setItem(bestTimeKey(mission.id, level), String(t));
    } catch {
      // storage blocked: the best time is just not kept
    }
  }
  paused = true;
  menu.showResult(mission, level, t, before, record, () => void startMission(mission, level), logbook);
}

/**
 * The net's top rope in the world while fishing, on the windward side (as NetView draws it),
 * or null when the net is not out.
 */
function netSweep() {
  const net = spec.net;
  if (!net || !sim.mode.net) return null;
  const s = sim.state;
  const side = sim.report.trueWindAngleDeg >= 0 ? 1 : -1;
  const [bow, stern] = net.points;
  const span = (bow[0] - stern[0]) * 0.75;
  const mid = (bow[0] + stern[0]) / 2;
  const sh = Math.sin(s.heading);
  const ch = Math.cos(s.heading);
  const world = (fwd: number, stbd: number) => ({ x: s.x + fwd * sh + stbd * ch, y: s.y + fwd * ch - stbd * sh });
  return { a: world(mid + span / 2, side * 13), b: world(mid - span / 2, side * 13), sway: s.v, surge: s.u };
}

/**
 * Keep the view clear: the camera never ends up inside the land, and when a hill, a tree or a
 * house stands between it and the boat, it rises (looking down more steeply) until the boat
 * is in view again. When nothing is in the way the rig brings it back to the chosen height.
 */
function keepCameraClear(): void {
  camera.getViewMatrix(true); // refresh the camera position after the rig moved it
  const t = camera.target;
  const r = camera.radius;
  const sa = Math.sin(camera.alpha);
  const ca = Math.cos(camera.alpha);
  /** The tallest thing at a point: the land (over the water: nothing) or a tree or a house. */
  const solid = (x: number, z: number) => {
    const ground = terrain && !mask.isWater(x, z) ? Math.max(0, terrain.heightAt(x, z)) : 0;
    return Math.max(ground, mapView?.obstacleTop(x, z) ?? 0);
  };
  /** Is the line from the boat to the camera at this beta clear (a margin over everything)? */
  const clear = (beta: number) => {
    const ex = r * ca * Math.sin(beta);
    const ey = r * Math.cos(beta);
    const ez = r * sa * Math.sin(beta);
    // The camera itself 3 m above whatever is under it; the line from 10 m out, every 4 m.
    if (t.y + ey < solid(t.x + ex, t.z + ez) + 3) return false;
    for (let d = 10; d < r; d += 4) {
      const f = d / r;
      if (t.y + ey * f < solid(t.x + ex * f, t.z + ez * f) + 1) return false;
    }
    return true;
  };
  if (clear(camera.beta)) return;
  // Rise in steps until clear (or nearly overhead).
  let beta = camera.beta;
  while (beta > MIN_CLEAR_BETA && !clear(beta)) beta -= 0.04;
  camera.beta = Math.max(MIN_CLEAR_BETA, beta);
}

/** The highest the camera rises to see over things (beta from the vertical, rad: about 75°). */
const MIN_CLEAR_BETA = 0.25;

/**
 * Collisions with the other boats: both are pushed apart and slowed; during a mission each
 * contact costs COLLISION_PENALTY seconds.
 */
function collide(): void {
  if (!traffic) return;
  const s = sim.state;
  for (const h of traffic.hulls) {
    const me = { x: s.x, y: s.y, length: spec.length };
    if (!touching(me, h)) continue;
    const dx = s.x - h.x;
    const dy = s.y - h.y;
    const d = Math.hypot(dx, dy) || 1;
    const gap = 0.4 * (spec.length + h.length) * 0.5 + 2 - d;
    s.x += (dx / d) * gap * 0.5;
    s.y += (dy / d) * gap * 0.5;
    h.push((-dx / d) * gap * 0.5, (-dy / d) * gap * 0.5);
    s.u *= 0.3;
    s.v = 0;
    if (run && !missionDone && s.time - lastHit > 4) {
      run.penalty += COLLISION_PENALTY;
      moment('collision');
      moments?.trouble();
      hud.toast(t('collision.toast', { s: COLLISION_PENALTY }), 3);
    }
    lastHit = s.time;
  }
}

async function main(): Promise<void> {
  const [first, map, stream] = await Promise.all([loadView(spec.id), loadMapMask(), loadCurrent()]);
  mask = map.mask;
  current = stream;
  if (current) current.factor = 0; // slack water until chosen
  hud.setCurrentAvailable(!!current);
  hud.setTideAvailable(mask.hasFlats);
  terrain = map.terrain;
  await document.fonts.ready; // labels and minimap are drawn once, with the period font
  mapView = createMapView(scene, mask, skyColor, sunDirection, fogDensity, AREA.ports, map.terrain);
  applyGraphics(loadGraphicsLevel());
  const s0 = AREA.start ? toMapXY(mask.meta.origin, AREA.start) : { x: 0, y: 0 };
  start = mask.nearestWater(s0.x, s0.y);
  mask.markReachableFrom(start.x, start.y);
  destinations = findDestinations(mask, 16, AREA.ports);
  // In free sailing, click a town on the minimap to sail from there.
  minimap = new Minimap(hud.mapSlot, mask, destinations, (d) => {
    if (!run) teleport(d);
  });
  menu.setPorts(destinations.map((d) => d.name));
  // The museum edition offers only the shorter routes.
  menu.setRouteFilter((r) => {
    const a = placeTarget(r.from);
    const b = placeTarget(r.to);
    return !a || !b || Math.hypot(a.x - b.x, a.y - b.y) <= EDITION.maxRoute;
  });
  hud.setTargets(destinations.map((d) => d.name), (name) => {
    target = destinations.find((d) => d.name === name) ?? null;
    targetSince = sim.state.time;
    arrivedAt = null;
    mapView.setTarget(target);
  });
  input.onPress('KeyT', () => {
    if (!destinations.length || run) return;
    teleport(destinations[nextDestination % destinations.length]);
    nextDestination++;
  });
  const credit = document.createElement('div');
  credit.className = 'credit';
  credit.textContent = t('map.credit');
  // The chart alone in its panel; its legend and credit go in the settings panel.
  const legend = hud.mapSlot.querySelector('.map-legend');
  if (legend) hud.settingsSlot.append(legend);
  hud.settingsSlot.append(credit);
  setTimeOfDay(loadTimeOfDay() as TimeOfDay);
  restart();
  view = first;
  view.setVisible(true);
  hud.setBoat(spec, sim.controls);
  loading.classList.add('done');
  // Other boats on the river (light models, loaded in the background): one of each, and a
  // second Falua.
  // Only boats of these waters sail around the player (the pinasse stays in Arcachon); where
  // no boat of ours is at home, a few of the player's kind.
  const local = BOATS.filter((b) => (b.home ?? 'tejo') === AREA.id);
  traffic = new Traffic(scene, local.length ? [...local, local[0]] : [spec, spec], wind, mask, sim.state);
  traffic.setVisible(trafficOn);
  // Dolphins (up to Lisbon) and orcas (open Atlantic), now and then.
  if (AREA.tagusExtras) wildlife = new Wildlife(scene, mask);
  if (wildlife) wildlife.onSighting = (species, side) => {
    const name = t(species === 'orca' ? 'wild.orcas' : 'wild.dolphins');
    hud.toast(side === 'ahead' || side === 'astern' ? t(`wild.${side}`, { name }) : t('wild.side', { name, side: t(`nav.${side}`) }));
  };
  // Mistakes in content/minigames.json: in the console, and briefly on screen.
  const problems = checkGames(gamesConfig as GamesConfig, BOATS.map((b) => b.id), (k) => tMaybe(k) !== undefined);
  if (problems.length) {
    console.error('content/minigames.json:\n' + problems.join('\n'));
    hud.toast(`content/minigames.json: ${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1})` : ''}`, 20);
  }
  // Start with the mission menu, or straight into a mini-game chosen in another area's menu.
  paused = true;
  const params = new URLSearchParams(location.search);
  const play = params.get('play');
  const game = [...DRILLS, ...MINIGAMES].find((g) => g.id === play);
  // The boat and the place picked in the menu (else, opened by its address: one at random here).
  const here = game ? game.places.map((p, i) => (p.area === AREA.id ? i : -1)).filter((i) => i >= 0) : [];
  const asked = Number(params.get('place'));
  const place = game && game.places[asked]?.area === AREA.id ? asked : here[Math.floor(Math.random() * here.length)];
  const boatAsked = params.get('boat');
  const boat = game && boatAsked && game.boats.includes(boatAsked) ? boatAsked : game?.boats[Math.floor(Math.random() * game.boats.length)];
  if (play) {
    for (const k of ['play', 'boat', 'place']) params.delete(k);
    history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : ''));
  }
  if (play === 'free') menu.showFree();
  else if (game && place !== undefined) void startMission(game.mission(BOATS, boat, place), level);
  else menu.show();
  // Handy in the browser console and for automated checks.
  Object.assign(window, { game: { get wildlife() { return wildlife; }, netSweep, get fishing() { return fishing; }, get trash() { return trash; }, get hunt() { return hunt; }, get supply() { return supply; }, get anchored() { return anchored; }, get run() { return run; }, get drill() { return drill; }, get sim() { return sim; }, camera, scene, cameraRig, mask, destinations, teleport, views, switchBoat, get traffic() { return traffic; }, get mapView() { return mapView; } } });

  engine.runRenderLoop(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    readPad(dt);
    if (!paused) {
      applyInput(dt);
      sim.controls.balanced = level !== 'hard';
      sim.controls.noDrift = level === 'easy';
      // Moved far from the anchor (a new start): it cannot still be down.
      if (anchorDown && Math.hypot(sim.state.x - anchorDown.x, sim.state.y - anchorDown.y) > anchorDown.rode + 200) weighAnchor();
      sim.controls.anchor = anchorDown;
      sim.current = current ?? NO_CURRENT;
      const before = sim.state.time;
      stepWithLand(dt * timeScale);
      /** Game seconds this frame actually advanced (slow frames are capped). */
      const gameDt = sim.state.time - before;
      time += dt;
      if (drill && run && !missionDone) {
        const st = sim.state;
        const ev = drill.update({
          twaDeg: sim.report.trueWindAngleDeg,
          heel: st.heel,
          sheet: Math.max(0, ...groupsInMode(spec, sim.controls.mode).map((g) => sim.controls.sheets[g] ?? 0)),
          autoTrim: level === 'easy',
          speed: Math.hypot(st.u, st.v),
          x: st.x,
          y: st.y,
          elapsed: st.time - run.startedAt,
          dt: gameDt,
          anchorAt: anchorDown,
        });
        if (ev === 'tack' || ev === 'gybe') hud.toast(t(`drill.${ev}.ok`, { n: drill.turns }), 3);
        else if (ev === 'wildGybe') hud.toast(t('drill.wildGybe'));
        else if (ev === 'wrongTurn') hud.toast(t(drill.id === 'gybe' ? 'drill.wrong.gybe' : 'drill.wrong.tack'));
        if (drill.status === 'done') {
          run.finishedAt = st.time;
          finishMission();
        } else if (drill.status === 'failed') failDrill(t(`drill.fail.${drill.failure}`));
      } else if (fishing && run && !missionDone) {
        fishing.update(netSweep(), dt * timeScale);
        // The net filling: over half the catch.
        if (mission.kind === 'fishing' && !halfCatch && fishing.caught >= mission.targetKg / 2) {
          halfCatch = true;
          moment('catch');
        }
        if (mission.kind === 'fishing' && fishing.caught >= mission.targetKg) {
          run.finishedAt = sim.state.time;
          finishMission();
        }
      } else if (hunt && run && !missionDone) {
        const ev = hunt.update(sim.state, sim.state.time, gameDt);
        if (hunt.visible) lastSeen = { x: hunt.whale.x, y: hunt.whale.y };
        if (ev === 'fright') {
          hud.toast(t('whale.fright'));
          moment('whale_sounds');
        }
        if (hunt.visible && !whaleUp) moment('whale_surface');
        if (!hunt.visible && whaleUp) moment('whale_leaves');
        whaleUp = hunt.visible;
        if (ev === 'struck') moment('whale_close');
        if (ev === 'struck') {
          run.finishedAt = sim.state.time;
          hud.toast(t(mission.kind === 'whaling' && mission.watch ? 'whale.watched' : 'whale.struck'));
          finishMission();
        }
      } else if (trash && run && !missionDone) {
        const got = trash.update(sim.state.x, sim.state.y, sim.state.time);
        if (got.length) moment('pickup');
        if (got.length) hud.toast(t(mission.kind === 'seaweed' ? 'seaweed.got' : 'trash.got', { n: trash.picked, total: trash.items.length }), 3);
        if (trash.left === 0) {
          run.finishedAt = sim.state.time;
          finishMission();
        }
      } else if (supply && run && !missionDone) {
        const was = supply.phase;
        const st = sim.state;
        if (supply.update(st.x, st.y, Math.hypot(st.u, st.v), gameDt)) {
          run.finishedAt = st.time;
          finishMission();
        } else if (was !== 'home' && supply.phase === 'home' && mission.kind === 'supply') hud.toast(t('supply.loaded', { port: mission.from }));
        if (was !== 'alongside' && supply.phase === 'alongside') moment('alongside');
      } else if (run && !missionDone && run.update(sim.state.x, sim.state.y, sim.state.time)) finishMission();
      collide();
    }
    const s = sim.state;
    const w = wind.at(s.time, s.x, s.y);
    view.setAnchor(anchorDown);
    view.update(s, sim.report, sim.controls.rudder, time, dt);
    arrows.update(view.root, sim.report, w, s.heading, 12);
    netView.update(view.root, spec.net, !!sim.mode.net, s, sim.report.trueWindAngleDeg >= 0, time);
    mapView.update(time, camera);
    traffic?.update(s, paused ? 0 : dt * timeScale, time, dt);
    if (anchored) {
      // At anchor: the bow swings into the wind, the sails let fly.
      const a = anchored.sim;
      a.state.heading = wind.at(a.state.time, anchored.x, anchored.y).from;
      a.step(paused ? 0 : Math.min(0.25, dt * timeScale));
      Object.assign(a.state, { x: anchored.x, y: anchored.y, u: 0, v: 0, r: 0 });
      anchored.view?.update(a.state, a.report, 0, time, dt);
    }
    trashView.update(time, s.time);
    whaleView.update(hunt?.whale ?? null, time, s.time);
    courseView.update(drill ? Math.min(drill.turns, drillMarks.length - 1) : (run?.next ?? -1), time);
    if (fishing) shoalView.update(fishing.shoals, sim.state.time, dt);
    const shoal = fishing ? fishing.nearest(s.x, s.y) : null;
    const piece = trash ? trash.nearest(s.x, s.y) : null;
    const goal = fishing ? shoal : hunt ? (hunt.visible ? hunt.whale : lastSeen) : trash ? piece : supply ? supply.goal : run ? run.goal : target;
    const others = [...(traffic?.positions ?? []), ...(anchored ? [anchored] : [])];
    if (hunt) minimap.draw(s.x, s.y, s.heading, (hunt.visible ? hunt.whale : lastSeen) ?? undefined, others, hunt.visible ? [hunt.whale] : [], 'shoals');
    else if (trash) minimap.draw(s.x, s.y, s.heading, goal ?? undefined, others, trash.items.filter((x) => x.pickedAt === null), 'trash');
    else minimap.draw(s.x, s.y, s.heading, goal ?? undefined, others, (drillMarks.length ? drillMarks : null) ?? run?.course?.buoys ?? fishing?.shoals.filter((x) => x.kg >= 5), fishing ? 'shoals' : 'buoys');
    let nav: Navigation | null = null;
    const toward = (g: { x: number; y: number }) => {
      const dx = g.x - s.x;
      const dy = g.y - s.y;
      return { distance: Math.hypot(dx, dy), bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 };
    };
    if (drill && run) {
      const elapsed = run.elapsed(s.time);
      const mark = drill.id === 'anchor' ? drillMarks[0] : drill.id === 'slalom' ? drillMarks[Math.min(drill.turns, drillMarks.length - 1)] : null;
      mapView.setTarget(mark);
      const title =
        drill.id === 'hold'
          ? t('drill.hold.title', { s: Math.floor(drill.held), total: drill.holdTime })
          : drill.id === 'slalom'
            ? t('drill.slalom.title', { n: drill.turns, total: drill.turnsNeeded, left: Math.max(0, Math.ceil(drill.limit - (s.time - run.startedAt))) })
            : drill.id === 'anchor'
              ? t('drill.anchor.title', { m: Math.round(spec.length) })
              : t(`drill.${drill.id}.title`, { n: drill.turns, total: drill.turnsNeeded });
      nav = mark
        ? { title, name: drill.id === 'anchor' ? t('drill.anchor.name') : t('drill.slalom.buoy', { n: Math.min(drill.turns, drillMarks.length - 1) + 1 }), ...toward(mark), elapsed, arrived: missionDone }
        : { title, name: t(`drill.${drill.id}.hint`), distance: 0, bearing: 0, elapsed, arrived: missionDone, noTarget: true };
    } else if (fishing && run && mission.kind === 'fishing') {
      const dx = (shoal?.x ?? s.x) - s.x;
      const dy = (shoal?.y ?? s.y) - s.y;
      // The arrow marks the nearest shoal, except on the hard level.
      mapView.setTarget(level === 'hard' ? null : shoal);
      nav = {
        title: t('fish.catch', { kg: Math.floor(fishing.caught), target: mission.targetKg }),
        name: t(sim.mode.net ? 'fish.nearest' : 'fish.nearestM'),
        distance: Math.hypot(dx, dy),
        bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360,
        elapsed: run.elapsed(s.time),
        arrived: missionDone,
      };
    } else if (hunt && run) {
      // The arrow marks the whale while it is up (not on the hard level); under water, where it
      // was last seen.
      const g = hunt.visible ? hunt.whale : lastSeen;
      mapView.setTarget(level === 'hard' || !g ? null : g);
      nav = {
        title: t(hunt.visible ? (hunt.whale.phase === 'fluke' ? 'whale.fluke' : 'whale.up') : 'whale.down'),
        name: t('whale.name'),
        ...toward(g ?? s),
        elapsed: run.elapsed(s.time),
        arrived: missionDone,
      };
    } else if (trash && run) {
      // The arrow marks the nearest piece (not on the hard level).
      const to = toward(piece ?? s);
      mapView.setTarget(level === 'hard' ? null : piece);
      nav = {
        title: t(mission.kind === 'seaweed' ? 'seaweed.title' : 'trash.title', { n: trash.picked, total: trash.items.length }),
        name: t(mission.kind === 'seaweed' ? 'seaweed.nearest' : 'trash.nearest'),
        ...to,
        elapsed: run.elapsed(s.time),
        arrived: missionDone,
      };
    } else if (supply && run && mission.kind === 'supply') {
      mapView.setTarget(supply.goal);
      const m = mission;
      const boatName = BOATS.find((b) => b.id === m.meetBoat)?.name ?? '';
      const close = Math.hypot(supply.meet.x - s.x, supply.meet.y - s.y) < 35;
      nav = {
        title:
          supply.phase === 'alongside'
            ? t('supply.alongside', { pct: Math.round(supply.progress * 100) })
            : supply.phase === 'out' && close
              ? t('supply.slow')
              : supply.phase === 'out'
                ? t('supply.out', { boat: boatName })
                : t('supply.home'),
        name: supply.phase === 'home' || supply.phase === 'done' ? m.from : boatName,
        ...toward(supply.goal),
        elapsed: run.elapsed(s.time),
        arrived: missionDone,
      };
    } else if (run && run.goal) {
      const g = run.goal;
      const dx = g.x - s.x;
      const dy = g.y - s.y;
      mapView.setTarget(g);
      nav = {
        name: run.goalName,
        distance: Math.hypot(dx, dy),
        bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360,
        elapsed: run.elapsed(s.time),
        arrived: missionDone,
      };
    } else if (target) {
      const dx = target.x - s.x;
      const dy = target.y - s.y;
      const distance = Math.hypot(dx, dy);
      if (arrivedAt === null && distance < ARRIVAL_RADIUS) arrivedAt = s.time;
      nav = {
        name: target.name,
        distance,
        bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360,
        elapsed: (arrivedAt ?? s.time) - targetSince,
        arrived: arrivedAt !== null,
      };
    }
    // Where the destination is on the screen, for its tag.
    if (nav && !nav.noTarget) {
      const b = (nav.bearing * Math.PI) / 180;
      const world = new Vector3(s.x + Math.sin(b) * nav.distance, 8, s.y + Math.cos(b) * nav.distance);
      const v = Vector3.TransformCoordinates(world, camera.getViewMatrix());
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (v.z > 1) {
        const p = Vector3.Project(world, Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
        nav.screen = { x: p.x, y: p.y, front: true };
      } else {
        // Behind the camera: a point far off in its direction (right and up on the screen).
        const len = Math.hypot(v.x, v.y) || 1;
        nav.screen = { x: w / 2 + (v.x / len) * w * 4, y: h / 2 - (v.y / len) * h * 4, front: false };
      }
    }
    cameraRig.update(s.x, s.y, s.heading, dt);
    keepCameraClear();
    windView.update(camera.target, w, timeScale, paused ? 0 : dt);
    const still = paused ? 0 : dt;
    sky.update(still * timeScale, w.from, w.speed);
    birds.update(camera.target, -Math.sin(w.from) * w.speed, -Math.cos(w.from) * w.speed, still);
    wildlife?.update(s, time, still);
    const set = sim.report.sails.filter((x) => x.active);
    sound.update(
      {
        apparentWind: paused ? 0 : sim.report.apparentWindSpeed,
        boatSpeed: paused ? 0 : Math.hypot(s.u, s.v),
        flapping: paused || !set.length ? 0 : set.filter((x) => x.luffing).length / set.length,
      },
      dt,
    );
    water.update(time, camera.target, camera.position);
    // Keep the water out of the hull, so open holds stay dry.
    water.setHull({ ...view.hullProfile, x: s.x, y: s.y, heading: s.heading, heave: view.waterlineHeight });
    // Narration: the sailing moments, and the caption to show.
    if (narrator && moments && run && !missionDone && !paused) {
      if (!!sim.mode.net !== lastNet) {
        lastNet = !!sim.mode.net;
        if (lastNet) moment('net_out');
      }
      if (nav && nav.name !== lastGoal) {
        lastGoal = nav.name;
        moments.newTarget();
      }
      // Sheets and trim, for the moments that answer an instruction ("haul in the sheet").
      const sheetVals = Object.values(sim.controls.sheets);
      const sheetsMean = sheetVals.length ? sheetVals.reduce((x, y) => x + y, 0) / sheetVals.length : undefined;
      if (time - lastTrimAt > 0.5) {
        lastTrimAt = time;
        const best = sim.bestSheets();
        const keys = Object.keys(best).filter((k) => k in sim.controls.sheets);
        trimError = keys.length ? keys.reduce((x, k) => x + Math.abs((sim.controls.sheets[k] ?? 0) - (best[k] ?? 0)), 0) / keys.length : undefined;
      }
      const found = moments.update({
        sheets: sheetsMean,
        trimError,
        twaDeg: sim.report.trueWindAngleDeg,
        speed: Math.hypot(s.u, s.v),
        luffing: set.length ? set.filter((x) => x.luffing).length / set.length : 0,
        heel: s.heel,
        heading: s.heading,
        aground,
        distanceToTarget: nav && !nav.noTarget ? nav.distance : null,
        x: s.x,
        y: s.y,
        dt,
      });
      for (const id of found) narrator.report(id, time);
    }
    hud.caption(narrator && !paused && !missionDone ? narrator.update(time, moments?.calm() ?? true) : null);
    hud.update(s, sim.controls, sim.report, w, paused, aground, nav, sim.current.at(s.x, s.y));
    scene.render();
  });
}

main().catch((e) => {
  loading.textContent = t('game.error', { msg: e?.message ?? e });
  console.error(e);
});
