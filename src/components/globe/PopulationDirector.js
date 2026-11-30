/**
 * PopulationDirector.js — decides which featured-project world every home
 * globe tile shows (docs/globe-worlds-plan.md). useGlobeScene builds it only
 * when ?popmode is on and the globe is the meridian scroll; absent, the globe
 * is exactly today's (MeridianScroll's pool cursor, the flat asset pool).
 *
 * A GROUPING is 1–3 worlds (buildWorldPools, /work World order) plus a
 * pattern (worldPatterns) over the scroll's tape: tile (lonIndex, tapeS)
 * belongs to region pattern.owner(lon, s) and takes the next asset from that
 * region's pool — never the asset already on a lon or row neighbour. The
 * initial layout paints the whole globe before the first cascade, so the very
 * first reveal is clustered worlds; after that MeridianScroll asks assignRow()
 * for every row it re-births at the top pole, so the grouping keeps pouring
 * in with the brand motion and a cluster travels pole-to-pole with its tiles.
 * One world (?popgroup=1, the default since Nathan's P1 read on 09-26: two
 * worlds sharing the globe weaken "we build whole worlds") is one region —
 * its media interleaved (?poplayout=mix) or split into regions by media kind
 * (facets).
 *
 * P2 — the world changes on its own. It holds ?pophold s (± ?popholdjit),
 * then the next one takes the globe through a transition from ?poptransset:
 *   tide   the scroll surges one full span over ?poptrans s on the house
 *          out-curve (power3.out: steep launch, smooth settle into the rest
 *          pace, no overshoot) — every row re-births once, so the new world
 *          pours in from the top pole while the old one drains out the
 *          bottom; no tile changes in place (the persistence doctrine)
 *   blink / surge   in place, staggered across ?poptrans (tileSwap)
 *   cut    at once
 * ?popchaos 0 walks the /work order and the transition set in turn; 1 draws a
 * random next world (never a recent one) and transition every change. The
 * next world is decided — and its textures warmed — as each hold begins, so a
 * change never waits on the network. The clock (update, from the scene's
 * tick) runs only while the screens are free to animate (canAnimate) and the
 * commit hasn't frozen the globe; under reduced motion the first world holds.
 * onWorld(world, { animate }) fires once the entrance has landed (greet) and
 * as each later world takes the globe — the scene tints the lattice and the
 * home chrome with its projectColor. ⏭ on the bench runs the next change now.
 * Enter World holds the clock (hold) so the world you dive into is the world
 * /work opens on. ?popworlds (a phone's 4, Nathan 11-21) stops it for good
 * once that many worlds have taken the globe, the first included: the last
 * world plans and warms no successor (lastWorld). Each change retints the
 * page, and an iPhone keeps the memory of every retint.
 *
 * Tile assets are decorated once with their world (stats/focus) and the chip
 * copy HeroLabels reads (clientName, services).
 *
 * 10-06 — client-name strips (nameTicker): a run of adjacent tiles shows the
 * world's clientName in the FP card face (?popnames, ?popnamestyle). The
 * strip belongs to the world that owns its first tile, warms with the
 * grouping, and travels pole-to-pole with its row like any tile.
 *
 * 10-07 — their PLACEMENT (Nathan: too big, long names clipped, no ticker).
 * planNames() chooses the strips ONCE PER WORLD CHANGE against the live
 * scene, panel-keyed, because all three of his asks are about where a panel
 * is RIGHT NOW relative to the camera and none can be expressed over the
 * scroll tape (a row's latitude changes all the way down its pass):
 *   mid-latitude  |centerDir.y| inside ?popnameband of pole-to-pole
 *   front-facing  every tile's camera-rotated .z clears ?popnameface
 *   alternating   the strip's quadrant of that region walks NAME_QUADS
 *                 (lower-left, upper-right, upper-left, lower-right)
 * The span comes from the MEASURED name (nameSpan), so the whole name reads
 * at rest instead of being cut; ?popnamemode=band draws it across a whole
 * latitude row instead. The ticker is gone: placeNames() only reconciles each
 * tile's resting window onto its own slice of the strip — against
 * panelMaterial's pole pinch, which centre-crops the sampling and is what
 * rendered TOBEHONEST as "TOHOST" (nameTicker.nameWindow).
 * A row re-born at the pole is outside the band by construction, so names
 * refresh at a change, not at a birth — and a `tide` (which re-births every
 * row) therefore carries no strips at all.
 */
import gsap from 'gsap';
import * as THREE from 'three';
import { assetKey } from './TextureManager.js';
import { loadTile, applyPlan, cancelSwap, sharedDelays, unitWindowOf, setWindowA, setWindowB, shownWindowA, offA, offB } from './tileSwap.js';
import { selectPool, WORLD_KINDS } from './buildWorldPools.js';
import { makePattern } from './worldPatterns.js';
import { hashSeed, mulberry32 } from '../work/world/seededLayout.js';
import { TUNING, POP_DEFAULTS, MEDIA_KINDS } from './popConfig.js';
import { SCROLL_VISIBLE_ROWS, GLOBE_T1 } from './globeConfig.js';
import { planUrl, prefetchClips, prefetchStats } from './streamPrefetch.js';
import { primedPlaylistStats } from '../work/hlsPrimed.js';
import { posePanel } from './MeridianScroll.js';
import { sequenceFrame } from '../../lib/mediaSequence.js';
import { schemeAccent } from '../../lib/colorScheme.js';
import { lattice, texSpec, stillSpec, unitAspect, thetaBound, eligibleVQ, eligibleT, unitLookFor, unitSkewBound, rendered, electQuads, quadEligible, wideClass, growTall, canForm, coverWindow, frac, UNIT_EPS, UNIT_SHAPE, UNIT_CLASSES, UNIT_FALLBACK, T_ENTRANCE, liveB, pictureAspect } from './unitSpan.js';
import {
  nameAsset,
  nameSpan,
  nameBandLimit,
  nameFaceLimit,
  namePinch,
  nameWindow,
  nameRendered,
  NAME_QUADS,
} from './nameTicker.js';

const RELAYOUT_SPREAD = 0.6; // s — bench relayout stagger window
const RELAYOUT_DUR = 0.45; // s — one tile's blink
const GRID = 64; // tape grid key stride (lon < GRID)
export const REPEAT_GAP = 2; // placements: an asset never recurs within this many along a row or a column (SQ-104)

/**
 * The spacing rule (SQ-104, Nathan 11-15: no A-B-A-B bricks). From each edge of a footprint (`cells`, [tapeS, lon]
 * pairs), the nearest `R` placements along its row (wrapping at `L`) and down its column: a run of one key is one
 * placement, and so is a run of undecided cells (no key in `grid`: a later pair or 3×2 may fill it as one). Returns the nearest of them that shows `key`
 * (1…R), or Infinity when none does.
 */
export function repeatGap(grid, cells, key, L, R = REPEAT_GAP) {
  const inside = new Set(cells.map(([s, lon]) => s * GRID + lon));
  let gap = Infinity;
  for (const [s, lon] of cells) {
    for (const [ds, dl] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
      let runs = 0;
      let prev;
      for (let n = 1; n <= L; n++) {
        const c = (s + ds * n) * GRID + (((lon + dl * n) % L) + L) % L;
        if (inside.has(c)) break; // not an edge this way, or wrapped round to the footprint
        const k = grid.get(c);
        if (n === 1 || k !== prev) runs += 1;
        if (runs > R || runs >= gap) break;
        if (k === key) {
          gap = runs;
          break;
        }
        prev = k;
      }
    }
  }
  return gap;
}
const FACING = 0.05; // prominence floor for "visible" in the stats
const RECENT = 4; // chaos never jumps back to one of the last RECENT worlds
const TIDE_EASE = gsap.parseEase('power3.out');
// The fast handoff (?pophandoff=fast): the next world's loads wait for this world's videos (the scheduler's
// handoffQuiet) at least NEXT_WARM_QUIET_S into the hold, and never past NEXT_WARM_CAP_S.
const NEXT_WARM_QUIET_S = 0.3;
const NEXT_WARM_CAP_S = 2;
// The plan ahead (planAhead) is adopted only if the change lands within this of the pose it was planned for, every
// tile's centre and the globe's rotation. A hold's prediction is off by at most one frame's travel (~0.03°).
const AHEAD_TOL_RAD = THREE.MathUtils.degToRad(0.5);
const colat = (p) => Math.acos(Math.min(Math.max(p.centerDir.y, -1), 1));

/** stats.seq (11-05): the on-screen sequence UNITS by class, and `split`, those whose cycling members show more
 *  than one picture now (every member cuts on the same beat, so 0 between frames). `front`: world → placements. */
function seqUnitStats(front) {
  const units = [...front.values()].flatMap((s) => [...s]).filter((P) => P.members);
  const byCls = {};
  for (const P of units) byCls[P.cls] = (byCls[P.cls] || 0) + 1;
  const split = units.filter((P) => new Set(P.members.filter((m) => m._seq).map((m) => m.mesh.material.uniforms.texA.value)).size > 1).length;
  return { units: byCls, split };
}

export default class PopulationDirector {
  /**
   * @param {Object} opts
   * @param {Array} opts.panels - scroll-globe panels (lonIndex, row, tapeS stamped at build)
   * @param {Array} opts.worlds - buildWorldPools output
   * @param {TextureManager} opts.textureManager
   * @param {() => (LivePanelScheduler|null)} opts.getScheduler
   * @param {() => (MeridianScroll|null)} [opts.getScroller] - the tide's travel
   * @param {() => THREE.Euler} opts.getRotation - the globe's live rotation
   * @param {() => boolean} opts.canAnimate - false → swaps land as cuts, the clock waits
   * @param {(world: Object|null, info: { animate: boolean }) => void} [opts.onWorld]
   * @param {(clips: Array<{ id: string, asset: Object }>) => Array<{ id: string, plan: Object|null }>} [opts.forecast]
   *        The fast handoff: the plans the scheduler would start clips on (LivePanelScheduler.predictStarts, or a
   *        fresh scheduler's while the intro hold defers it). Default: the live scheduler's, if any.
   * @param {(rotation: THREE.Euler) => Array<{ id: string, w: number, asset: Object }>|null} [opts.landing]
   *        The plan ahead: the clips the scheduler would start on a board landing at `rotation`, its tiles posed and
   *        dressed as they will be (LivePanelScheduler.landingClips, or a fresh scheduler's while the intro hold
   *        defers it). Default: the live scheduler's, if any.
   * @param {() => number} [opts.getSpin] - rad/s the steady yaw spin turns the globe (the plan ahead's pose)
   */
  constructor({ panels, worlds, textureManager, getScheduler, getScroller = () => null, getRotation, canAnimate, onWorld = null, getPace = () => 0, getHorizon = () => Math.PI, revealHeld = false, forecast = null, landing = null, getSpin = () => 0 }) {
    this.panels = panels;
    this.worlds = worlds;
    this.textureManager = textureManager;
    this.getScheduler = getScheduler;
    this.getScroller = getScroller;
    this.getRotation = getRotation;
    this.canAnimate = canAnimate;
    this.onWorld = onWorld;
    this.disposed = false;
    this.frozen = false;
    this.held = false; // Enter World: no new change starts (one in flight lands)
    this.busy = false;
    this.busyCall = null;
    this.layoutToken = 0;
    this.changing = null; // the timed change in flight (tide | blink | surge | cut)
    this.changedAt = null; // performance.now() of the last change's start and of its landing (sample(): the probe's
    this.landedAt = null; // video timing reads them; the 2 Hz sample alone is ±0.5 s)
    this.tide = null; // { t, T, D, done, scroller } while a tide rolls
    this.greeted = false; // the first world announced (after the entrance)
    this.seqRefs = 0; // texture refs the cycling tiles hold on frames past 0 (stepSequences)
    this.seqCuts = 0; // frame changes the cycling tiles have made (stats.seq)
    this.flips = 0; // tiles re-laid in place (monotonic; births aren't flips)
    this.flipsSampled = 0;
    this.countFlip = () => (this.flips += 1);
    this.staleLanded = 0; // swaps that landed on a re-born row (tileSwap.swapNow; gated to 0)
    this._render = { ms: new Float32Array(240), up: new Uint8Array(240), i: 0, n: 0 }; // last 240 frames
    this.names = new Map(); // nameKey → its name-strip asset (one texture per key)
    this.namePlan = new Map(); // panel → its strip, for the layout in flight (planNames)
    this.namePlaced = null; // that placement's own measurements (bench + probe)
    this.warm = new Map(); // texture key → its load promise; one director ref per key
    this.upcoming = null; // the next grouping, pre-warmed
    this.upcomingKind = null; // …and the transition that will bring it
    this.forecast = forecast;
    this.nextWarm = null; // the fast handoff: { wait } while the next world's warm waits for this world's videos
    this.landing = landing ?? ((rot) => this.getScheduler()?.landingClips?.(rot) ?? null);
    this.getSpin = getSpin;
    this.tuneSeq = 0; // bumped by every dial change (onTune): a board planned ahead on other dials is never adopted
    this.ahead = { planned: 0, adopted: 0, missed: 0, why: {}, keys: null }; // the plan ahead's ledger (sample: handoff.ahead)
    this.lon = 1 + Math.max(...panels.map((p) => p.lonIndex));
    const byRow = new Map();
    for (const p of panels) {
      if (!byRow.has(p.row)) byRow.set(p.row, []);
      byRow.get(p.row).push(p);
    }
    this.rows = [...byRow.values()];
    // Derived, never assumed: 12 lon × 6 visible rows happens to make it 1.
    this.panelAspect = panels[0]?.panelAspect || 1;
    // The span lattice, read off a live scroll panel. Null on the fixed globe, so units never run there.
    this.L = panels[0]?.bandHeight > 0 ? lattice(panels[0], this.lon, SCROLL_VISIBLE_ROWS) : null;
    this.getPace = getPace; // °/s the rows travel right now (0 = still: reduced motion)
    this.getHorizon = getHorizon; // (rotation = the live one) → rad: the horizon colatitude θh (camera in the globe frame)
    this.revealHeld = revealHeld; // the entrance waits on a held reveal (--intro=full)
    // The ε window (unitSpan.thetaBound): V/Q leads live inside [θN, θS] for their whole planned life.
    this.W = this.L
      ? { thetaN: thetaBound((1 + UNIT_EPS) ** -2, this.L.Pth), thetaS: thetaBound((1 + UNIT_EPS) ** 2, this.L.Pth), thetaH: null, Pth: this.L.Pth }
      : null;
    this.placed = { h: 0, v: 0, q: 0, w: 0, t: 0 }; // units placed, cumulative (births included)
    this.bornH = 0; // H pairs formed inside a born row
    this.initVQ = 0; // V/Q units in the initial layout (0 by construction: its plan has no horizon, M4)
    this.initThetaH = null; // the horizon the initial layout's plan saw: null while useGlobeScene's `posed` latch holds (M4)
    this.lastD = null; // the travel budget the last plan used (rad)
    this.unitSnaps = 0; this.skewBad = 0; this.skewChecks = 0;
    this.skewMax = this.L ? unitSkewBound(this.L) : 0; // the per-frame skew bound, derived from UNIT_EPS and the lattice (m7)
    this.decorSig = null;
    this.pools = this.decorate();
    this._v = new THREE.Vector3();
    this._n = new THREE.Vector3(); // planNames' own scratch (byProminence owns _v)
    this.assignRow = this.assignRow.bind(this);
    this.reseed();
    this.grouping = this.makeGrouping();
    this.beginHold();
  }

  /** The start: the first World under ?popstart=first, else the seed's draw; the change history resets. */
  reseed() {
    this.seed = TUNING.seed;
    this.lead = TUNING.start === 'first' ? 0 : Math.floor(mulberry32(hashSeed(`${this.seed}:start`))() * this.worlds.length);
    this.history = [];
    this.step = 0;
  }

  /** The pool a world places from: ?popmedia's kinds and ?popcap, and under
   *  units the ?popequiv budget. makeGrouping places from it, and decorate() elects quads
   *  over it, so a candidate the selection leaves out is never elected. A rank prefix (SQ-104): an asset the budget
   *  can no longer hold at its own weight joins `shrunk` at its smaller shape's (shrinkWeight). */
  selectFor(list, shrunk = null) {
    const budget = TUNING.units && this.L && TUNING.equiv > 0 ? TUNING.equiv : null;
    const weigh = (a) => this.weigh(a);
    return selectPool(list, { kinds: MEDIA_KINDS[TUNING.media] ?? null, cap: TUNING.cap, budget, weigh, shrink: (a) => this.shrinkWeight(a), shrunk });
  }

  /** The weight of the smaller shape a shrunk asset takes: a wide 3×2's fallback pair (2), else a single (1). */
  shrinkWeight(a) {
    const c = TUNING.shapes === 'classic' ? null : UNIT_FALLBACK[wideClass(a, GLOBE_T1, this.L)];
    return c ? UNIT_SHAPE[c].cols * UNIT_SHAPE[c].rows : 1;
  }

  /** ?popequiv (units on): an asset's weight in its world's tile-equivalent budget. It weighs the class it COULD
   *  form (pair 2, quad-eligible 4, else 1), never its election, because the election reads this selection; an
   *  eligible 'q' left un-elected still counts 4, so the budget is never exceeded. Wide: its class's tiles (3×2 6,
   *  quad 4, pair and 1×2 2), the largest it may form, never its fallback. A 1×2 a world grows to 2×3 (decorate)
   *  still weighs 2 here: the growth spends only the room the selection left. */
  weigh(a) {
    if (TUNING.shapes === 'classic') return a.u === 'h' || a.u === 'v' ? 2 : quadEligible(a, GLOBE_T1, this.L) ? 4 : 1;
    const c = wideClass(a, GLOBE_T1, this.L);
    return c ? UNIT_SHAPE[c].cols * UNIT_SHAPE[c].rows : 1;
  }

  makeGrouping({ pattern = null, step = this.step, lead = this.lead } = {}) {
    const n = this.worlds.length;
    const size = Math.min(TUNING.group, n);
    const members = Array.from({ length: size }, (_, i) => (lead + i) % n);
    const seed = hashSeed(`${this.seed}:${step}`);
    const set = TUNING.patterns.length ? TUNING.patterns : POP_DEFAULTS.patterns;
    const name =
      size === 1
        ? TUNING.layout // one world: mix | facets
        : pattern || set[Math.floor(mulberry32(seed ^ 0x9e3779b9)() * set.length)];
    let pools = members.map((w) => this.selectFor(this.pools[w]));
    let regionWorld = members;
    if (size === 1 && name === 'facets') {
      // One world read as a system: its media kinds become the regions.
      const byKind = WORLD_KINDS.map((k) => pools[0].filter((a) => a.kind === k)).filter((l) => l.length);
      if (byKind.length > 1) {
        pools = byKind;
        regionWorld = byKind.map(() => members[0]);
      }
    }
    const weights = TUNING.share === 'weighted' ? pools.map((l) => l.length) : pools.map(() => 1);
    // The name quadrant walks NAME_QUADS by step, from a seeded start — so
    // consecutive worlds land far apart (Nathan: lower-left, then upper-right)
    // and a pinned ?popseed still replays the same globe.
    const quadFrom = Math.floor(mulberry32(hashSeed(`${this.seed}:namequad`))() * NAME_QUADS.length);
    return {
      members,
      regionWorld,
      pools,
      name,
      seed,
      nameQuad: NAME_QUADS[(((step + quadFrom) % NAME_QUADS.length) + NAME_QUADS.length) % NAME_QUADS.length],
      pattern: makePattern(name, { seed, weights, lon: this.lon }),
      cursor: pools.map(() => 0),
    };
  }

  /** The pool records. Units off: exactly the old spread. Units on: each 'h'/'v'
   *  asset, and each 'q' candidate a world elected, also gets its ONE class
   *  texture (tex, pooled by id) and the unit class it may form (unitCls: a
   *  quad only in the world that elected it). ?popshapes=wide (10-24): the
   *  class is unitSpan.wideClass, in every world — no election. 10-31
   *  (?popportrait=fill): a 1×2 its world grew (unitSpan.growTall) is a 2×3
   *  there. */
  decorate() {
    const on = !!(TUNING.units && this.L);
    const wide = TUNING.shapes !== 'classic';
    this.decorSig = this.sigOf();
    // Classic: each world elects its first ?popquads 'q' candidates (editorial order) in the pool it PLACES from
    // (selectFor) whose real source short side ≥ 0.9 × the quad texture side. Keyed by world (m9).
    // SQ-104: an asset its world's selection shrank forms only its smaller shape there (its fallback pair, else
    // singles), and never stands for a quad or a 2×3. Keyed by world, as the quads are.
    const shrunk = this.worlds.map((w) => {
      const s = new Set();
      if (on) this.selectFor(w.assets, s);
      return s;
    });
    const small = new Set(this.worlds.flatMap((w, wi) => [...shrunk[wi]].map((a) => `${wi}|${a.playbackId || a.imageUrl}`)));
    const elected = new Set();
    if (on && !wide && TUNING.quads > 0) this.worlds.forEach((w, wi) => {
      const pool = this.selectFor(w.assets).filter((a) => !shrunk[wi].has(a));
      // ?popseqquad: the album-art sequence stands first for the election (11-05)
      const ranked = TUNING.seqQuad ? [...pool.filter((a) => a.frames), ...pool.filter((a) => !a.frames)] : pool;
      for (const id of electQuads(ranked, TUNING.quads, GLOBE_T1, this.L)) elected.add(`${wi}|${id}`);
    });
    // Wide, under a budget: each world grows its sharp portraits to 2×3 with the room its selection left (Nathan
    // 10-31: fewer assets, bigger portraits). Keyed by world, as the quads are.
    const tall = new Set();
    this.grown = this.worlds.map(() => 0);
    if (on && wide && TUNING.portrait === 'fill' && TUNING.equiv > 0) this.worlds.forEach((w, wi) => {
      const pool = this.selectFor(w.assets);
      const used = pool.reduce((n, a) => n + (shrunk[wi].has(a) ? this.shrinkWeight(a) : this.weigh(a)), 0);
      const ids = growTall(pool.filter((a) => !shrunk[wi].has(a)), used, TUNING.equiv, GLOBE_T1, this.L);
      for (const id of ids) tall.add(`${wi}|${id}`);
      this.grown[wi] = ids.size;
    });
    const qIds = new Set([...elected].map((k) => k.slice(k.indexOf('|') + 1)));
    const clsById = new Map(); // the texture variant, pooled by id: a 2×3's serves its 1×2 and the single too
    if (on) this.worlds.forEach((w, wi) => {
      for (const a of w.assets) {
        const id = a.playbackId || a.imageUrl;
        const c = tall.has(`${wi}|${id}`) ? 't' : wide ? wideClass(a, GLOBE_T1, this.L) : a.u === 'h' || a.u === 'v' ? a.u : a.u === 'q' && qIds.has(id) ? 'q' : null;
        if (c && (!clsById.has(id) || c === 't')) clsById.set(id, c);
      }
    });
    return this.worlds.map((w, wi) =>
      w.assets.map((a) => {
        const r = { ...a, clientName: w.clientName, services: w.services, world: wi };
        const id = a.playbackId || a.imageUrl;
        const c = on ? clsById.get(id) : null;
        if (c) {
          r.tex = texSpec(a, c, GLOBE_T1, this.L, { wide });
          // classic: a quad only where this world elected it; a 2×3 only where this world grew it (a world that
          // didn't forms the 1×2, from the same texture)
          if (small.has(`${wi}|${id}`)) {
            const f = wide ? UNIT_FALLBACK[wideClass(a, GLOBE_T1, this.L)] : null; // the shape shrinkWeight weighed
            if (f) r.unitCls = f;
          } else if (c === 't') r.unitCls = tall.has(`${wi}|${id}`) ? 't' : 'v';
          else if (wide || c !== 'q' || elected.has(`${wi}|${id}`)) r.unitCls = c;
        }
        if (a.frames) this.sequenceFrames(r, c, wide);
        return r;
      })
    );
  }

  /** A sequence record's frames (buildWorldPools; stepped by stepSequences):
   *  each frame's texture at its class's size for the shared tile ratio `ar` —
   *  every frame the same aspect, so one window serves them all — or the
   *  square single. Frame 0's spec is the record's own (tex), so the warm set,
   *  loadTile and the 4-neighbour rule see one ordinary tile. */
  sequenceFrames(r, c, wide) {
    const specs = r.frames.map((f) => {
      const fa = { imageUrl: f.imageUrl, alpha: f.alpha, ar: r.ar };
      return c ? texSpec(fa, c, GLOBE_T1, this.L, { wide }) : stillSpec(fa, GLOBE_T1);
    });
    r.tex = specs[0];
    r.frameAssets = specs.map((tex, k) => ({ kind: r.kind, imageUrl: r.frames[k].imageUrl, tex }));
    r.frameKeys = specs.map((t) => t.key);
  }

  sigOf() {
    // Constant with units off, so a knob never rebuilds today's records. The selection knobs are in it because
    // the quad election and the 2×3 growth read the selection (decorate → selectFor); ?popequiv's budget selects
    // too, and T1 sizes both.
    return TUNING.units && this.L ? `1|${TUNING.shapes}|${TUNING.portrait}|${TUNING.quads}|${TUNING.seqQuad}|${TUNING.cap}|${TUNING.media}|${TUNING.equiv}|${GLOBE_T1}` : '0';
  }

  /** A knob that changes the records (units, shapes, portrait, quads, cap, media, equiv) rebuilds them; the relayout that follows re-warms. */
  redecorate() {
    if (this.sigOf() !== this.decorSig) this.pools = this.decorate();
  }

  /* — Assignment. grid: Map (s·GRID + lon) → texture key of the tiles
     already decided, for the spacing rule. The region's cursor walks its
     pool in rank order and takes the first asset repeatGap spaces from its
     own key; when none is (a small pool), the one whose nearest repeat is
     farthest, the earliest of those. — */
  pick(panel, grid) {
    const g = this.grouping;
    const L = this.lon;
    const lon = panel.lonIndex;
    const s = panel.tapeS;
    // A strip this layout's planNames already placed on this panel. Consumed,
    // so a row re-born later (at the pole) can never inherit it.
    const strip = this.namePlan.get(panel);
    if (strip) {
      this.namePlan.delete(panel);
      return strip;
    }
    const r = g.pattern.owner(lon, s);
    const pool = g.pools[r];
    const c = g.cursor[r];
    let best = 0;
    let bestGap = -1;
    for (let t = 0; t < pool.length; t++) {
      const gap = repeatGap(grid, [[s, lon]], assetKey(pool[(c + t) % pool.length]), L);
      if (gap > bestGap) [best, bestGap] = [t, gap];
      if (gap === Infinity) break;
    }
    const asset = pool[(c + best) % pool.length];
    g.cursor[r] = (c + best + 1) % pool.length;
    grid.set(s * GRID + lon, assetKey(asset));
    return asset;
  }

  /** How a world's strip is drawn — pure in (its name, the dials, the tile
   *  aspect), so warmSet and planNames always agree on the texture. The span
   *  is the tile count the MEASURED name needs to read at rest. */
  nameLayout(w) {
    if (TUNING.nameMode === 'band') return { mode: 'band', span: this.lon, panelAspect: this.panelAspect };
    const span = nameSpan(this.worlds[w]?.clientName, TUNING.nameSize, this.panelAspect, {
      min: TUNING.nameSpanMin,
      max: Math.min(TUNING.nameSpanMax, this.lon),
    });
    return { mode: 'region', span, panelAspect: this.panelAspect };
  }

  /** A world's strip asset (one per nameKey — one texture, refcounted per
   *  tile). Null for a world without a clientName. */
  nameFor(w) {
    const world = this.worlds[w];
    if (!world?.clientName) return null;
    const asset = nameAsset(world, w, {
      style: TUNING.nameStyle,
      size: TUNING.nameSize,
      ...this.nameLayout(w),
    });
    if (!this.names.has(asset.nameKey)) this.names.set(asset.nameKey, asset);
    return this.names.get(asset.nameKey);
  }

  /** Where this world's name goes, decided once against the LIVE scene (see
   *  the header): a Map panel → its strip tile ({ ...asset, k }), plus the
   *  placement's own measurements on this.namePlaced.
   *
   *  region  every candidate is a run of `span` adjacent tiles of one
   *          band row; it must be wholly front-facing, and its quadrant OF
   *          THE FRONT-FACING REGION (split at that region's own mid-point,
   *          not the screen's — the brand tilt pushes the whole region below
   *          centre) must be the grouping's. The most frontal candidate wins.
   *          Band + facing + quadrant leaves a small admissible set, so the
   *          gates relax in order: quadrant first, then facing — never the
   *          latitude band, and the relaxation is reported.
   *  band    `names` whole latitude rows inside the band, the row walking
   *          with the step so the band moves between worlds. */
  planNames() {
    this.namePlaced = null;
    const plan = new Map();
    const count = TUNING.names;
    if (!count) return plan;
    const g = this.grouping;
    const L = this.lon;
    const rot = this.getRotation();
    const yLimit = nameBandLimit(TUNING.nameBand);
    const zLimit = nameFaceLimit(TUNING.nameFace);
    const band = TUNING.nameMode === 'band';
    // Rows whose latitude is inside the band. One row = one latitude, and
    // centerDir is unrotated, so row[0] speaks for all 12 tiles.
    // A parked row is collapsed at/beyond a pole with centerDir clamped to
    // |y| = 1, which slips through at ?popnameband=1 (yLimit = 1).
    const rows = this.rows.filter(
      (r) => r.length && !r[0].parked && Math.abs(r[0].centerDir.y) <= yLimit
    );
    if (!rows.length) return plan;
    const v = this._n;
    const rotated = (p) => v.copy(p.centerDir).applyEuler(rot);
    const draw = mulberry32(hashSeed(`${this.seed}:namerow`))();
    let relaxed = null;
    let quad = null;
    let span = 0;

    if (band) {
      const from = Math.floor(draw * rows.length) + this.step;
      for (let i = 0; i < Math.min(count, rows.length); i++) {
        const row = rows[(((from + i) % rows.length) + rows.length) % rows.length];
        const at = new Map(row.map((p) => [p.lonIndex, p]));
        const s = row[0].tapeS;
        const base = this.nameFor(g.regionWorld[g.pattern.owner(0, s)]);
        if (!base) continue;
        span = L;
        for (let k = 0; k < L; k++) {
          const p = at.get(k);
          if (p) plan.set(p, { ...base, k });
        }
      }
    } else {
      const cands = [];
      for (const row of rows) {
        const at = new Map(row.map((p) => [p.lonIndex, p]));
        const s = row[0].tapeS;
        for (let st = 0; st < L; st++) {
          const base = this.nameFor(g.regionWorld[g.pattern.owner(st, s)]);
          if (!base) continue;
          const span = Math.min(base.span, L);
          const tiles = [];
          for (let k = 0; k < span; k++) tiles.push(at.get((st + k) % L));
          if (tiles.some((p) => !p)) continue;
          let minZ = Infinity;
          let cx = 0;
          let cy = 0;
          for (const p of tiles) {
            const d = rotated(p);
            minZ = Math.min(minZ, d.z);
            cx += d.x / span;
            cy += d.y / span;
          }
          cands.push({ row, tiles, base, minZ, cx, cy });
        }
      }
      let pool = cands.filter((c) => c.minZ >= zLimit);
      if (!pool.length) {
        pool = cands;
        relaxed = 'facing';
      }
      // The quadrants partition the ADMISSIBLE region, split at its own
      // mid-point, so all four stay reachable under the brand tilt.
      const mid = (f) => {
        const xs = pool.map(f);
        return (Math.min(...xs) + Math.max(...xs)) / 2;
      };
      const xm = mid((c) => c.cx);
      const ym = mid((c) => c.cy);
      const quadOf = (c) => (c.cy >= ym ? 'U' : 'L') + (c.cx >= xm ? 'R' : 'L');
      let want = pool.filter((c) => quadOf(c) === g.nameQuad);
      if (!want.length) {
        want = pool;
        relaxed = relaxed || 'quadrant';
      }
      want.sort((a, b) => b.minZ - a.minZ); // the most frontal run wins
      const usedRows = new Set();
      for (const c of want) {
        if (usedRows.size >= count) break;
        if (usedRows.has(c.row)) continue;
        usedRows.add(c.row);
        if (quad == null) quad = quadOf(c);
        span = Math.max(span, c.tiles.length);
        c.tiles.forEach((p, k) => plan.set(p, { ...c.base, k }));
      }
    }

    let yMax = 0;
    let zMin = Infinity;
    for (const p of plan.keys()) {
      yMax = Math.max(yMax, Math.abs(p.centerDir.y));
      zMin = Math.min(zMin, rotated(p).z);
    }
    this.namePlaced = {
      step: this.step,
      mode: band ? 'band' : 'region',
      span,
      tiles: plan.size,
      want: band ? null : g.nameQuad,
      quad,
      relaxed,
      yLimit: Math.round(yLimit * 1e4) / 1e4,
      yMax: plan.size ? Math.round(yMax * 1e4) / 1e4 : null,
      zLimit: Math.round(zLimit * 1e4) / 1e4,
      zMin: plan.size ? Math.round(zMin * 1e4) / 1e4 : null,
    };
    return plan;
  }

  /** A grouping's textures: its pools + its worlds' name strips. */
  warmSet(g) {
    if (!TUNING.names) return g.pools;
    const strips = [...new Set(g.regionWorld)].map((w) => this.nameFor(w)).filter(Boolean);
    return [...g.pools, strips];
  }

  /** Each strip tile's RESTING window: tile k RENDERS the k-th slice of the
   *  strip, so the name reads across the lattice gaps as one — still.
   *  nameWindow owns the arithmetic (and why it is not just k · the slice
   *  width: panelMaterial's pole pinch centre-crops the sampling, which is
   *  what rendered TOBEHONEST as "TOHOST"). tileSwap's cover-fit centres a
   *  texture on its tile and nothing else writes uvScaleA/uvOffsetA, so the
   *  director reconciles them here. A loop rather than a bind hook because
   *  loadTile fires from three places (a row's re-birth, applyPlan,
   *  initialLayout) and layIn's kept-texture strip takes a new window with no
   *  load at all.
   *
   *  The pinch moves as the row scrolls pole-ward, so the window is
   *  recomputed every frame — but this loop already ran every frame, the
   *  writes land only on the ≤ span tiles that carry a strip, and the scroll
   *  driver writes uPolarTop for all 96 panels in the same frame anyway. The
   *  alternative (recompute at the change and let it drift) loses register at
   *  the seams: 12° of travel inside one hold is a 10% sampling error, a
   *  glyph sliver repeated across every gap. The RENDERED slice stays exactly
   *  `slice` wide and centred on (k+½)·slice at every latitude — that
   *  invariant, not a frozen uniform, is what the probe's namesSlice /
   *  namesStill gates assert. update() runs before the scroll applies, so the
   *  pinch used here is one frame stale: ~0.0006 of vK, a sub-0.1% window
   *  error the gates' tolerances carry. */
  placeNames() {
    for (const p of this.panels) {
      const a = p.shownAsset;
      if (a?.kind !== 'name') continue;
      const u = p.mesh.material.uniforms;
      const w = nameWindow(a.k, this.nameSliceOf(p), namePinch(p.centerDir.y), { band: a.mode === 'band' });
      if (Math.abs(u.uvScaleA.value.x - w.scaleX) > 1e-6) u.uvScaleA.value.x = w.scaleX;
      if (Math.abs(u.uvOffsetA.value.x - w.offsetX) > 1e-6) u.uvOffsetA.value.x = w.offsetX;
    }
  }

  /** One tile's natural share of the strip it shows = cover-fit's own x scale
   *  (TextureManager.computeCoverUv) for the strip's real aspect. Read off the
   *  bound texture, so a region strip (padded to exactly `span` tiles → 1/span)
   *  and a band strip (the natural name + gap, repeating) take one rule. */
  nameSliceOf(panel) {
    const aspect = panel.mesh.material.uniforms.texA.value?.userData?.aspect || 1;
    return Math.min(1, panel.panelAspect / aspect);
  }

  /** Every member of P shows P (from what the tiles SHOW, not what they plan). */
  wholeUnit(P) {
    return P.members.every((m) => m.shownAsset?.place === P && !m.parked);
  }

  /** Per rendered frame, right after the scroll (useGlobeScene): every unparked
   *  unit member's texA window from its own live pose, through a 1e-9 dead-band
   *  (unitSeam is relative to a member's rendered width, which shrinks with vK).
   *  The name strips do the same (placeNames); persistence forbids changing the
   *  picture, not moving the window. A whole unit's lead also carries unitCentre
   *  for its chip, and a live or demoting member that joined as its unit gets its
   *  texB re-derived from this frame's A (P6a). A strict no-op with units off (T18). */
  place() {
    if (!TUNING.units || !this.L || globalThis.__swmNoUnitWindows === true) return;
    const W = this.W;
    for (const p of this.panels) {
      const m = p.shownAsset;
      const P = m?.place;
      if (!P || p.parked) continue;
      if (p._bound !== m) {
        this.unitSnaps += 1;
        continue;
      }
      const u = p.mesh.material.uniforms;
      const theta = Math.acos(Math.min(Math.max(p.centerDir.y, -1), 1));
      const aTex = u.texA.value?.userData?.aspect ?? m.tex?.aspect ?? 1;
      const w = unitWindowOf(p, m, aTex); // flat (P9): pose-free, so only a bind or a look change moves it
      const off = offA(u, w);
      // Skew: last frame's window may differ from this one only by the pose
      // change. skewMax is the closed-form max |d window / dθ| (unitSpan.unitSkewBound:
      // H anywhere; V/Q with the lead inside [θN, θS], where it lives by construction)
      // times SKEW_MARGIN, so a retuned UNIT_EPS raises the bound along with the slope.
      // A look change (relook) re-windows on purpose: that frame is not judged.
      const lead = Math.acos(Math.min(Math.max(P.members[0].centerDir.y, -1), 1));
      if (!p._relooked && this.wholeUnit(P) && (P.rows === 1 || (lead >= W.thetaN && lead <= W.thetaS))) {
        this.skewChecks += 1;
        if (off > this.skewMax * Math.abs(theta - (p._skewTheta ?? theta)) + 1e-6) this.skewBad += 1;
      }
      if (off > 1e-9) setWindowA(u, w);
      p._skewTheta = theta;
      p._relooked = false;
      // The lead carries the unit's centre for its chip (HeroLabels.dirOf), unless it is lit as
      // something else: a lead re-dealt to another clip may have joined that stream as a single.
      if (P.members[0] === p) {
        if (this.wholeUnit(P) && (!p.liveStream || p.liveUid === P.uid)) {
          p._uc ??= new THREE.Vector3();
          p._uc.set(0, 0, 0);
          for (const q of P.members) p._uc.add(q.centerDir);
          p.unitCentre = p._uc.normalize();
        } else p.unitCentre = null;
      }
      // texB rides texA per frame: the clip's picture (metadata ratio; decoded only as a fallback) through this frame's A (B = cover(V, aTex) ∘ A).
      // Only on a copy that joined as this unit: a tile still showing the record while its next clip loads may
      // have joined that clip's stream as a single (canJoin), and its B is attach's single cover.
      const video = p.liveStream?.video;
      if (video && p.liveUid === P.uid && (p.liveState === 'live' || p.liveState === 'demoting')) {
        const b = liveB(pictureAspect(m, video), aTex, w);
        if (offB(u, b) > 1e-9) setWindowB(u, b);
      }
    }
  }

  /** Per rendered frame, after place() (useGlobeScene): a sequence tile cuts
   *  texA to the shared clock's frame (src/lib/mediaSequence.js) — the one
   *  picture change a held tile makes (Nathan 10-31: one panel cycles a
   *  project's covers; the 07-18 persistence rule holds for every other tile).
   *  A hard cut, never a blend. Frame 0 is the record's own texture (the tile's
   *  heldThumbId, warmed with its grouping); every other frame loads ONE ahead
   *  on the tile's own refs (seqRefs, in the texStats ledger), so a cycling
   *  tile holds at most three textures however many frames it has, and a
   *  world's covers cost only the ones shown. A frame still loading holds the
   *  one showing: the cut slips, never blanks. The frames share the class
   *  texture's aspect, so the window windowA / place() wrote stays right.
   *  Frozen, not free to animate, mid-swap or under reduced motion: the frame
   *  holds. A tile re-bound to another asset gives its frame refs back here. */
  stepSequences(now = performance.now()) {
    if (this.disposed) return;
    const tm = this.textureManager;
    const live = !this.frozen && this.canAnimate();
    for (const p of this.panels) {
      const m = p.shownAsset;
      const seq = m?.frameKeys && p._bound === m ? m : null;
      if (p._seq && p._seq.rec !== seq) this.dropFrames(p);
      if (!seq || p.parked) continue;
      const st = (p._seq ??= { rec: seq, held: new Set(), shown: 0 });
      const keys = seq.frameKeys;
      const want = live && !p.swapping ? sequenceFrame(keys.length, now) : st.shown;
      const next = (want + 1) % keys.length;
      for (const j of [want, next]) {
        if (j === 0 || st.held.has(keys[j])) continue;
        st.held.add(keys[j]);
        this.seqRefs += 1;
        tm.loadAsset(seq.frameAssets[j]).catch(() => {}); // a failed frame never shows; its ref goes back below
      }
      const tex = tm.peek(keys[want]);
      if (tex) {
        const u = p.mesh.material.uniforms;
        if (u.texA.value !== tex) {
          if (u.texA.value) this.seqCuts += 1;
          u.texA.value = tex;
        }
        st.shown = want;
      }
      for (const k of st.held) {
        if (k === keys[st.shown] || k === keys[want] || k === keys[next]) continue;
        st.held.delete(k);
        this.seqRefs -= 1;
        tm.release(k);
      }
    }
  }

  /** A tile's sequence frame refs back to the manager (re-bound, or the globe going). */
  dropFrames(p) {
    for (const k of p._seq.held) this.textureManager.release(k);
    this.seqRefs -= p._seq.held.size;
    p._seq = null;
  }

  /** MeridianScroll's hook: assets for a re-born row (lon order, tapeS set). */
  assignRow(tiles) {
    if (this.disposed) return null;
    const s = tiles[0].tapeS;
    const grid = new Map();
    for (const row of this.rows) {
      const rs = row[0].tapeS;
      if (rs === s || Math.abs(rs - s) > REPEAT_GAP) continue; // the rows the spacing rule reads (repeatGap)
      for (const p of row) grid.set(rs * GRID + p.lonIndex, assetKey(p.swapAsset || p.asset));
    }
    const picks = tiles.map((p) => this.pick(p, grid));
    if (TUNING.units && this.L) this.birthPairs(tiles, picks, grid);
    return picks;
  }

  /** A fresh board, tiles decided in `order` (most prominent first, so each
   *  world's lead assets land where the eye is). */
  planAll(order, opts) {
    const { plan, kept } = this.planBoard(order, opts);
    this.refreshKept(kept);
    return plan;
  }

  /** planAll's board, with the units it keeps (planUnits' keep-first) still announcing their old world: the plan
   *  ahead is a what-if, so their refresh waits for the change that adopts it. */
  planBoard(order, { land = 0, initial = false } = {}) {
    this.namePlan = this.planNames();
    this.grouping.cursor.fill(0); // a fresh board's singles open at rank 1 too, most prominent first (SQ-104)
    const grid = new Map();
    const plan = new Map();
    const kept = [];
    if (TUNING.units && this.L) this.planUnits(order, grid, plan, this.travelBudget(land, initial), initial, kept);
    for (const p of order) if (!plan.has(p)) plan.set(p, this.pick(p, grid));
    this.namePlan = new Map(); // a strip is only ever placed by the plan that chose it
    return { plan, kept };
  }

  /** A kept unit now announces its region's world (m10). The member records are the unit's own objects
   *  (claim/birthPairs spread them), so this never touches a pool record. */
  refreshKept(kept) {
    for (const [P, rec] of kept) for (const m of P.members) Object.assign(m.asset, { world: rec.world, clientName: rec.clientName, services: rec.services });
  }

  /** How far (rad) a unit's rows may travel before the next plan replaces it:
   *  landing + the longest hold + the next change. */
  travelBudget(land, initial) {
    const pace = this.getPace();
    if (!(pace > 0)) return 0; // rows still (reduced motion)
    if (this.worlds.length < 2) return Infinity; // no clock: the layout lives forever
    if (initial && !this.revealHeld) return Infinity; // replay: the first hold's start is unbounded
    return (pace * ((initial ? T_ENTRANCE : land) + TUNING.hold * (1 + TUNING.holdJit) + TUNING.trans) * Math.PI) / 180;
  }

  /** May a `cls` unit lead at `lead` for D rad of travel: an H pair anywhere; a taller unit only under a horizon
   *  (W.thetaH), a two-row one inside the ε window [θN, θS], a 2×3 inside its band (unitSpan.eligibleT). */
  admits(lead, cls, D) {
    if (cls === 'h') return true;
    if (this.W.thetaH == null) return false;
    return (cls === 't' ? eligibleT : eligibleVQ)(colat(lead), D, this.W);
  }

  /** Units first, then (planAll) singles. Names were placed first and are never
   *  members. Every footprint lies in ONE owner region, and its outer
   *  4-neighbours are free of its key. Records are fresh objects { ...asset, place, kx, ky }. A kept unit is
   *  refreshed to its new world at once, or pushed onto `kept` (planBoard) for the caller to refresh. */
  planUnits(order, grid, plan, D, initial, kept = null) {
    const g = this.grouping;
    const L = this.lon;
    this.W.thetaH = this.getHorizon(); // null until the tick has posed the globe: then H pairs only (M4)
    if (initial) this.initThetaH = this.W.thetaH; // the latch, judged live by the initVQ gate
    this.lastD = D;
    const cell = new Map();
    for (const p of this.panels) cell.set(p.tapeS * GRID + p.lonIndex, p);
    const ownerOf = (p) => g.pattern.owner(p.lonIndex, p.tapeS);
    const free = (p) => !!p && !p.parked && !plan.has(p) && !this.namePlan.has(p);
    const count = new Map(); // key → units in this plan
    const tall = new Set(); // keys with a 2×3 in this plan: one each (10-31)
    const admissible = (lead, cls) => this.admits(lead, cls, D);
    const outerFree = (members, key) => {
      const inside = new Set(members);
      for (const m of members) {
        for (const [dl, ds] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const q = cell.get((m.tapeS + ds) * GRID + ((m.lonIndex + dl + L) % L));
          if (q && !inside.has(q) && grid.get(q.tapeS * GRID + q.lonIndex) === key) return false;
        }
      }
      return true;
    };
    const footprint = (lead, cls) => {
      const { cols, rows } = UNIT_SHAPE[cls];
      const r = ownerOf(lead);
      const out = [];
      for (let ky = 0; ky < rows; ky++) {
        for (let kx = 0; kx < cols; kx++) {
          const m = cell.get((lead.tapeS - ky) * GRID + ((lead.lonIndex + kx) % L)); // ky 1 = one row south (tapeS − 1)
          if (!free(m) || ownerOf(m) !== r) return null;
          out.push(m); // index k → kx = k % cols, ky = floor(k / cols)
        }
      }
      return out;
    };
    const claim = (P, recs) => {
      P.members.forEach((m, k) => {
        plan.set(m, recs[k]);
        grid.set(m.tapeS * GRID + m.lonIndex, P.key);
      });
      count.set(P.key, (count.get(P.key) || 0) + 1);
      if (P.cls === 't') tall.add(P.key);
    };
    // 1 — keep first: an intact unit whose asset is still in its region's pool (and may still form that class
    // there: its own or, for a 2×1 born of a 3×2, its fallback), still admissible, keeps its records (zero flips),
    // refreshed to the region's world (m10).
    for (const p of order) {
      const P = p.shownAsset?.place;
      if (!P || P.members[0] !== p || !UNIT_CLASSES.has(P.cls)) continue;
      const intact = P.members.every((m) => free(m) && m.asset === m.shownAsset && m.asset?.place === P && !m.swapAsset);
      const r = ownerOf(p);
      const rec = g.pools[r]?.find((a) => assetKey(a) === P.key);
      if (!intact || P.members.some((m) => ownerOf(m) !== r) || !canForm(rec?.unitCls, P.cls)) continue;
      if ((count.get(P.key) || 0) >= TUNING.unitMax || !admissible(p, P.cls) || !outerFree(P.members, P.key)) continue;
      // A shared id kept across a world change now announces the new world (refreshKept).
      if (kept) kept.push([P, rec]);
      else this.refreshKept([[P, rec]]);
      claim(P, P.members.map((m) => m.asset));
    }
    // 2 — new units, seated in rank order (Nathan 11-15, SQ-104: the ranking decides what faces the viewer). Each
    // region's rank 1 is seated first, on the most prominent free panel of its region (order): its own class there,
    // else its fallback, else that panel as a single. Then the passes, tallest first (— 10-24 — wide plans the
    // two-row units before the pairs of the row below, as prominent, take the cells a 3×2 or a quad needs; — 10-31 — a
    // pass of 2×3s alone before them, a grown portrait forming its 2×3 once a plan, its other units 1×2s); classic
    // keeps one pass. Each pass walks every region's pool from rank 1, round after round, one unit per asset per round,
    // each at the free footprint nearest the front (the one holding the most prominent free panel, ties to the
    // footprint nearer the front as a whole): own class, then its fallback (a 3×2 that won't fit forms the 2×1 pair:
    // Nathan 10-24). The regions take their rounds together. Every footprint is spaced from its own key (repeatGap),
    // so no two assets alternate along a row. This replaces the lead-major walk and its unit cursor carried across
    // passes (which opened the 1-row pass mid-pool) and ?popseqquad's out-of-turn quad (11-05): a sequence takes its
    // seat at its own rank.
    const at = new Map(order.map((p, i) => [p, i]));
    const leads = new Map(); // region → its panels, most prominent first
    for (const p of order) {
      const r = ownerOf(p);
      if (!g.pools[r]?.length) continue;
      if (!leads.has(r)) leads.set(r, []);
      leads.get(r).push(p);
    }
    // The classes `a` may form in a pass of units `minRows` tall or more (0: rank 1's seat, any).
    const classesFor = (a, key, minRows) =>
      [a.unitCls, UNIT_FALLBACK[a.unitCls]].filter(
        (c) => c && UNIT_SHAPE[c].rows >= minRows && (c !== 't' || ((minRows === 0 || minRows === 3) && !tall.has(key)))
      );
    // The footprint of class c holding panel q nearest the front, spaced from its key; null if none.
    const holding = (q, c, key) => {
      const { cols, rows } = UNIT_SHAPE[c];
      let best = null;
      let score = Infinity;
      for (let ky = 0; ky < rows; ky++) for (let kx = 0; kx < cols; kx++) {
        const lead = cell.get((q.tapeS + ky) * GRID + ((q.lonIndex - kx + L) % L));
        if (!lead || !admissible(lead, c)) continue;
        const members = footprint(lead, c);
        if (!members || repeatGap(grid, members.map((m) => [m.tapeS, m.lonIndex]), key, L) !== Infinity) continue;
        const sum = members.reduce((n, m) => n + (at.get(m) ?? order.length), 0); // a member off `order` ranks last
        if (sum < score) [best, score] = [members, sum];
      }
      return best;
    };
    const form = (a, key, c, members) => {
      const { cols, rows } = UNIT_SHAPE[c];
      const P = { uid: `${c}:${members[0].lonIndex}:${members[0].tapeS}:${key}`, key, cls: c, cols, rows, n: members.length, S: unitAspect(cols, rows, this.L), L: this.L, members, born: false, look: unitLookFor(rows, TUNING.unitLook) };
      claim(P, members.map((m, k) => ({ ...a, place: P, kx: k % cols, ky: Math.floor(k / cols) })));
      this.placed[c] += 1;
      if (initial && c !== 'h') this.initVQ += 1;
    };
    const canSeat = (a, key) => UNIT_CLASSES.has(a.unitCls) && (count.get(key) || 0) < TUNING.unitMax;
    for (const [r, ps] of leads) {
      const a = g.pools[r][0];
      const key = assetKey(a);
      const q = ps.find(free);
      if (!q) continue;
      const c = canSeat(a, key) ? classesFor(a, key, 0).find((k) => holding(q, k, key)) : null;
      if (c) form(a, key, c, holding(q, c, key));
      else if (repeatGap(grid, [[q.tapeS, q.lonIndex]], key, L) === Infinity) {
        plan.set(q, a); // rank 1 as a single: the singles (planBoard) fill the rest
        grid.set(q.tapeS * GRID + q.lonIndex, key);
      }
    }
    const seat = (r, a, minRows) => {
      const key = assetKey(a);
      if (!canSeat(a, key)) return false;
      for (const c of classesFor(a, key, minRows)) {
        for (const q of leads.get(r)) {
          const members = free(q) && holding(q, c, key);
          if (!members) continue;
          form(a, key, c, members);
          return true;
        }
      }
      return false;
    };
    const depth = Math.max(0, ...[...leads.keys()].map((r) => g.pools[r].length));
    for (const minRows of TUNING.shapes !== 'classic' ? [3, 2, 1] : [1]) {
      for (let more = true; more; ) {
        more = false;
        for (let i = 0; i < depth; i++) for (const r of leads.keys()) if (g.pools[r][i] && seat(r, g.pools[r][i], minRows)) more = true;
      }
    }
  }

  /** H pairs inside a born row (MeridianScroll.recycle → assignRow): lon pairs
   *  never wrap; the pick must be an 'h' asset, or a 'w' one (its fallback pair);
   *  same owner region; either pick's asset may take the pair, if spaced from its own
   *  key (repeatGap: no recurrence within REPEAT_GAP, SQ-104); within ?popunitmax on
   *  the board. No V/Q/W: a born row sits in the north buffer (θ < 0), outside [θN, θS]. */
  birthPairs(tiles, picks, grid) {
    const g = this.grouping;
    const L = this.lon;
    const s = tiles[0].tapeS;
    const idx = new Map(tiles.map((p, i) => [p.lonIndex, i]));
    tiles.forEach((p, i) => grid.set(s * GRID + p.lonIndex, assetKey(picks[i]))); // the row as picked, for repeatGap
    const onBoard = this.unitCountByKey();
    for (let lon = 0; lon + 1 < L; lon++) {
      const i = idx.get(lon);
      const j = idx.get(lon + 1);
      if (i == null || j == null || picks[i]?.kind === 'name' || picks[j]?.kind === 'name' || g.pattern.owner(lon, s) !== g.pattern.owner(lon + 1, s)) continue;
      // Either pick's asset may take the pair (SQ-104): spaced along the row and the columns (repeatGap), the cursor's
      // diagonal (each row the last shifted by one) no longer rules out every left pick.
      const a = [picks[i], picks[j]].find((b) => canForm(b?.unitCls, 'h') && !b.place && (onBoard.get(assetKey(b)) || 0) < TUNING.unitMax && repeatGap(grid, [[s, lon], [s, lon + 1]], assetKey(b), L) === Infinity);
      if (!a) continue;
      const key = assetKey(a);
      grid.set(s * GRID + lon, key);
      grid.set(s * GRID + lon + 1, key);
      const P = { uid: `h:${lon}:${s}:${key}`, key, cls: 'h', cols: 2, rows: 1, n: 2, S: unitAspect(2, 1, this.L), L: this.L, members: [tiles[i], tiles[j]], born: true, look: TUNING.unitLook };
      picks[i] = { ...a, place: P, kx: 0, ky: 0 };
      picks[j] = { ...a, place: P, kx: 1, ky: 0 };
      onBoard.set(key, (onBoard.get(key) || 0) + 1);
      this.bornH += 1;
      this.placed.h += 1;
      lon += 1;
    }
  }

  /** Units on the board now (planned or in flight), counted by key. */
  unitCountByKey() {
    const seen = new Set();
    const n = new Map();
    for (const p of this.panels) {
      const P = (p.swapAsset || p.asset)?.place;
      if (!P || seen.has(P)) continue;
      seen.add(P);
      n.set(P.key, (n.get(P.key) || 0) + 1);
    }
    return n;
  }

  byProminence() {
    const rot = this.getRotation();
    return this.panels
      .map((p) => [p, this._v.copy(p.centerDir).applyEuler(rot).z])
      .sort((a, b) => b[1] - a[1])
      .map(([p]) => p);
  }

  /** Build time: lay the first grouping (no animation — the entrance cascade
   *  reveals it). Returns the tile loads the cascade waits on. */
  initialLayout(order) {
    const plan = this.planAll(order, { initial: true });
    this.warmGrouping();
    return [...plan].map(([p, a]) => loadTile(this, p, a));
  }

  /** Hold a ref on every asset of the current grouping, and plan + warm the
   *  next one. Resolves once the CURRENT grouping's textures have settled —
   *  including keys an earlier prefetch is still loading. */
  warmGrouping() {
    const now = this.warmPools(this.warmSet(this.grouping));
    this.planNext();
    return now;
  }

  warmPools(pools) {
    const loads = [];
    for (const pool of pools) {
      for (const a of pool) {
        const k = assetKey(a);
        if (!this.warm.has(k)) this.warm.set(k, this.textureManager.loadAsset(a));
        loads.push(this.warm.get(k));
      }
    }
    return Promise.allSettled(loads);
  }

  /** Drop the warm refs neither the current nor the next grouping needs. */
  releaseCold() {
    const keep = new Set(
      [...this.warmSet(this.grouping), ...(this.upcoming ? this.warmSet(this.upcoming) : [])].flat().map(assetKey)
    );
    for (const k of this.warm.keys()) {
      if (keep.has(k)) continue;
      this.warm.delete(k);
      this.textureManager.release(k);
    }
  }

  /* — The change clock. Every draw is seeded (seed : step : what), so a
     pinned ?popseed replays the same sequence of worlds, holds and
     transitions. — */

  /** The world after the current one: the /work order (A+B → B+C for 2–3
   *  worlds), or — with probability ?popchaos — any world not shown lately. */
  nextLead(step) {
    const n = this.worlds.length;
    if (n < 2) return this.lead;
    const rand = mulberry32(hashSeed(`${this.seed}:${step}:next`));
    if (rand() >= TUNING.chaos) return (this.lead + 1) % n;
    const recent = new Set([this.lead, ...this.history.slice(0, Math.min(RECENT, n - 2))]);
    const open = this.worlds.map((_, i) => i).filter((i) => !recent.has(i));
    return open[Math.floor(rand() * open.length)];
  }

  /** The transition that brings step's world: the set in turn, or — with
   *  probability ?popchaos — any of it. */
  nextKind(step) {
    const set = TUNING.transitions.length ? TUNING.transitions : POP_DEFAULTS.transitions;
    const rand = mulberry32(hashSeed(`${this.seed}:${step}:kind`));
    return rand() < TUNING.chaos ? set[Math.floor(rand() * set.length)] : set[step % set.length];
  }

  planNext() {
    // ?popworlds: the last world has no successor, so nothing warms for a change that never comes.
    if (this.lastWorld()) {
      this.upcoming = null;
      this.nextWarm = null;
      return;
    }
    const step = this.step + 1;
    this.upcoming = this.makeGrouping({ step, lead: this.nextLead(step) });
    this.upcomingKind = this.nextKind(step);
    // The fast handoff: the next world's loads wait until this world's videos are in (update → waitNextWarm).
    if (this.handoffFast) this.nextWarm = { wait: 0 };
    else this.warmNext();
  }

  /** ?pophandoff=fast, read live; the scheduler's own gate (shared streams) with it. */
  get handoffFast() {
    return TUNING.handoff === 'fast' && TUNING.live === 'shared';
  }

  /** Warm the next world's stills — and under the fast handoff, once they settle, plan its board ahead and fetch
   *  the clips that board will start. */
  warmNext() {
    this.nextWarm = null;
    const g = this.upcoming;
    if (!g) return;
    const warm = this.warmPools(this.warmSet(g));
    if (!this.handoffFast) return;
    warm.then(() => {
      if (this.disposed || this.upcoming !== g) return;
      const A = this.planAhead(g);
      if (A?.clips.length) this.prefetchFor(A.clips);
    });
  }

  /** The fast handoff's plan ahead (Nathan 10-27, with drag off on every screen so the pose is known): grouping
   *  `g`'s board, planned during the hold for the pose the globe will hold as it lands (the rows `holdLeft` on at
   *  the current pace, MeridianScroll.predict, and the spin likewise), and the clips the scheduler would start on
   *  it (landing), so what is fetched ahead is what lands, at the size it lands. The change adopts it when it lands
   *  where predicted (adoptAhead), else plans late as before. A what-if: the poses, births, cursors and counters
   *  it borrows are all put back. A tide re-births every row, so it plans nothing ahead. */
  planAhead(g) {
    if (this.disposed || this.busy || this.held || this.frozen || g !== this.upcoming) return null;
    const scroller = this.getScroller();
    if (scroller && this.upcomingKind === 'tide') return null;
    const T = Math.max(this.holdLeft, 0);
    const rows = scroller ? scroller.predict(T) : null;
    if (scroller && !rows) return null;
    const live = this.getRotation();
    const rot = new THREE.Euler(live.x, live.y + this.getSpin() * T, live.z, live.order);
    const { spread, dur } = this.changeSpan();
    const land = TUNING.units && this.L ? spread + dur : 0;
    const was = { grouping: this.grouping, step: this.step, getRotation: this.getRotation, getHorizon: this.getHorizon, placed: { ...this.placed }, lastD: this.lastD, thetaH: this.W?.thetaH ?? null, namePlaced: this.namePlaced, namePlan: this.namePlan, cursor: [...g.cursor] };
    const tiles = this.panels.map((p) => ({ p, dir: p.centerDir.clone(), parked: p.parked, s: p.tapeS, asset: p.asset, shown: p.shownAsset, swap: p.swapAsset }));
    let A;
    try {
      if (rows) for (const r of rows) for (const p of r.tiles) {
        posePanel(p, r.theta);
        p.tapeS = r.s;
      }
      this.grouping = g;
      this.step = was.step + 1; // advance() steps before it lays the world in
      this.getRotation = () => rot;
      this.getHorizon = () => was.getHorizon(rot);
      const { plan, kept } = this.planBoard(this.byProminence(), { land });
      A = {
        plan,
        kept,
        land,
        step: this.step,
        tune: this.tuneSeq,
        rot: { x: rot.x, y: rot.y, z: rot.z, order: rot.order },
        lastD: this.lastD,
        namePlaced: this.namePlaced,
        placed: Object.fromEntries(Object.keys(was.placed).map((k) => [k, this.placed[k] - was.placed[k]])),
        cursor: [...g.cursor],
        poses: this.panels.map((p) => [p.centerDir.clone(), p.parked, p.tapeS]),
        tiles: tiles.map((t) => [t.asset, t.shown, t.swap]),
      };
      for (const [p, a] of plan) p.swapAsset = a; // what the scheduler sees as the change lands
      A.clips = this.landing(rot) ?? [];
      this.ahead.keys = this.keysOf(g, plan, rot);
    } finally {
      for (const t of tiles) {
        t.p.centerDir.copy(t.dir);
        t.p.parked = t.parked;
        t.p.tapeS = t.s;
        t.p.swapAsset = t.swap;
      }
      Object.assign(this, { grouping: was.grouping, step: was.step, getRotation: was.getRotation, getHorizon: was.getHorizon, lastD: was.lastD, namePlaced: was.namePlaced, namePlan: was.namePlan });
      Object.assign(this.placed, was.placed);
      if (this.W) this.W.thetaH = was.thetaH;
      g.cursor = was.cursor;
    }
    this.ahead.planned += 1;
    g.ahead = A;
    return A;
  }

  /** The distinct textures (keys) world `g` needs at `rot`: its pool (what the hold warms), its planned board, the
   *  board's front-facing tiles, and the tiles on screen (the scheduler's viewport test; null without one). The
   *  measure behind "load only the visible panels" (10-27). */
  keysOf(g, plan, rot) {
    const sched = this.getScheduler();
    const shown = sched?.scoreAll ? new Set(sched.scoreAll(rot).filter((s) => s.visible).map((s) => s.panel)) : null;
    const board = new Set();
    const front = new Set();
    const screen = new Set();
    for (const [p, a] of plan) {
      const k = assetKey(a);
      board.add(k);
      if (p.parked) continue;
      if (this._v.copy(p.centerDir).applyEuler(rot).z > FACING) front.add(k);
      if (shown?.has(p)) screen.add(k);
    }
    return { pool: new Set(this.warmSet(g).flat().map(assetKey)).size, board: board.size, front: front.size, onScreen: shown ? screen.size : null };
  }

  /** The change takes the board planned ahead for it if it is landing where that board was planned: the same dials
   *  and step, every tile within AHEAD_TOL_RAD of its predicted centre and born as predicted, the tiles showing what
   *  they showed, and every unit still admissible at the live horizon. Else null (the miss counted by reason), and
   *  the change plans late. */
  adoptAhead(land) {
    const g = this.grouping;
    const A = g.ahead;
    if (!A) return null;
    g.ahead = null;
    if (this.W) this.W.thetaH = this.getHorizon(); // the live horizon, as the late plan would read it
    const why = this.aheadMiss(A, land);
    if (why) {
      this.ahead.missed += 1;
      this.ahead.why[why] = (this.ahead.why[why] || 0) + 1;
      return null;
    }
    g.cursor = A.cursor;
    this.refreshKept(A.kept);
    for (const k of Object.keys(A.placed)) this.placed[k] += A.placed[k];
    this.lastD = A.lastD;
    this.namePlaced = A.namePlaced;
    this.ahead.adopted += 1;
    return A.plan;
  }

  aheadMiss(A, land) {
    const D = TUNING.units && this.L ? this.travelBudget(land, false) : null;
    if (A.tune !== this.tuneSeq || A.land !== land || A.step !== this.step || (D != null && D !== A.lastD)) return 'dials';
    const rot = this.getRotation();
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    if (rot.order !== A.rot.order || Math.max(off(rot.x, A.rot.x), off(rot.y, A.rot.y), off(rot.z, A.rot.z)) > AHEAD_TOL_RAD) return 'pose';
    const n = this.panels.length;
    for (let i = 0; i < n; i++) if (this.panels[i].centerDir.angleTo(A.poses[i][0]) > AHEAD_TOL_RAD) return 'pose';
    for (let i = 0; i < n; i++) if (this.panels[i].parked !== A.poses[i][1] || this.panels[i].tapeS !== A.poses[i][2]) return 'births';
    for (let i = 0; i < n; i++) {
      const p = this.panels[i];
      const [asset, shown, swap] = A.tiles[i];
      if (!p.parked && (p.asset !== asset || p.shownAsset !== shown || p.swapAsset !== swap)) return 'tiles'; // keep-first read them
    }
    if (D != null) for (const P of new Set([...A.plan.values()].map((a) => a.place).filter(Boolean))) if (!this.admits(P.members[0], P.cls, D)) return 'admission';
    return null;
  }

  /** The fast handoff's deferred warm: once the scheduler is quiet (this world's streams are in), or at the cap —
   *  at once if the dial went back to today meanwhile. */
  waitNextWarm(dt) {
    const w = this.nextWarm;
    w.wait += dt;
    if (!this.handoffFast || (w.wait >= NEXT_WARM_QUIET_S && this.getScheduler()?.handoffQuiet?.()) || w.wait >= NEXT_WARM_CAP_S) this.warmNext();
  }

  /** The first world, already laid (useGlobeScene, once its stills settle under the intro hold): a clip weighs its
   *  front tiles' summed prominence, as the scheduler ranks it, and plans from its biggest unit anywhere (planOf). */
  prefetchLaid() {
    const rot = this.getRotation();
    const by = new Map();
    for (const p of this.panels) {
      const a = p.asset;
      if (p.parked || !a?.playbackId) continue;
      const e = by.get(a.playbackId) ?? { id: a.playbackId, asset: a, w: 0 };
      if ((a.place?.n ?? 0) > (e.asset.place?.n ?? 0)) e.asset = a;
      e.w += Math.max(0, this._v.copy(p.centerDir).applyEuler(rot).z);
      by.set(a.playbackId, e);
    }
    this.prefetchFor([...by.values()].filter((e) => e.w > 0).sort((x, y) => y.w - x.w));
  }

  /** Fetch ahead the clips (most wanted first) the scheduler would start (its own admission, forecast). */
  prefetchFor(clips) {
    const plans = this.forecast ? this.forecast(clips) : this.getScheduler()?.predictStarts(clips);
    if (plans?.length) prefetchClips(plans.map(({ id, plan }) => planUrl(id, plan)));
  }

  /** The worlds a change in flight is landing: the fast handoff's scheduler starts their clips mid-change. */
  incomingWorlds() {
    return (this.grouping.incoming ??= new Set(this.grouping.members));
  }

  /** ?popworlds: this many worlds have taken the globe (the first is step 0), so the clock has stopped for good. */
  lastWorld() {
    return TUNING.worlds > 0 && this.step + 1 >= TUNING.worlds;
  }

  beginHold() {
    const r = mulberry32(hashSeed(`${this.seed}:${this.step}:hold`))();
    this.holdLeft = TUNING.hold * (1 + TUNING.holdJit * (2 * r - 1));
  }

  /** Per rendered frame, from the scene's tick (before the scroll update, so
   *  a tide's travel lands the same frame). */
  update(dt) {
    if (this.disposed) return;
    this.placeNames();
    if (this.frozen || !this.canAnimate()) return;
    if (!this.greeted) this.greet(true);
    if (this.tide) {
      this.rollTide(dt);
      return;
    }
    if (this.nextWarm && !this.busy && !this.held) this.waitNextWarm(dt);
    if (this.held || this.busy || this.worlds.length < 2 || this.lastWorld()) return;
    this.holdLeft -= dt;
    if (this.holdLeft <= 0) this.advance();
  }

  /** The first world takes its colour — after the entrance has landed (the
   *  intro is the brand's own blue), or at once (reduced motion). */
  greet(animate) {
    if (this.greeted || this.disposed) return;
    this.greeted = true;
    this.emitWorld(animate);
  }

  emitWorld(animate) {
    if (!this.greeted || !this.onWorld) return;
    this.onWorld(this.worlds[this.lead] ?? null, { animate });
  }

  /** The next world takes the globe (the hold ran out, or ⏭). */
  advance() {
    if (this.disposed || this.busy) return;
    const animate = !this.frozen && this.canAnimate();
    const kind = animate ? this.upcomingKind : 'cut';
    this.step += 1;
    this.history = [this.lead, ...this.history].slice(0, RECENT);
    this.grouping = this.upcoming ?? this.makeGrouping({ lead: this.nextLead(this.step) });
    this.lead = this.grouping.members[0];
    this.changing = kind;
    this.changedAt = performance.now();
    this.emitWorld(animate);
    if (kind === 'tide' && this.startTide()) return;
    // No scroll to surge (the scene is still held) → the tide lands as a blink.
    this.layIn({ style: kind === 'tide' ? 'blink' : kind, ...this.changeSpan() });
  }

  /** An in-place change's stagger: one tile's swap (dur) inside ?poptrans, the rest of it the spread. */
  changeSpan() {
    const dur = Math.min(Math.max(TUNING.trans * 0.3, 0.3), 0.9);
    return { spread: Math.max(TUNING.trans - dur, 0), dur };
  }

  startTide() {
    const scroller = this.getScroller();
    if (!scroller) return false;
    this.busy = true;
    this.tide = { t: 0, T: TUNING.trans, D: scroller.span, done: 0, scroller };
    return true;
  }

  rollTide(dt) {
    const td = this.tide;
    td.t = Math.min(td.t + dt, td.T);
    const to = TIDE_EASE(td.t / td.T) * td.D;
    td.scroller.advance(to - td.done);
    td.done = to;
    if (td.t >= td.T) {
      this.tide = null;
      this.settle();
    }
  }

  /** A change (or a bench relayout) has landed: the next world is planned and
   *  warmed, its hold starts, the textures nobody needs go cold. */
  settle() {
    this.busy = false;
    this.changing = null;
    this.landedAt = performance.now();
    this.planNext();
    this.beginHold();
    this.releaseCold();
  }

  /** Re-lay the whole globe onto the current grouping, in place: a staggered
   *  `style` swap per tile (a cut when the screens aren't free to animate). */
  layIn({ style = 'blink', spread = RELAYOUT_SPREAD, dur = RELAYOUT_DUR } = {}) {
    const units = !!(TUNING.units && this.L);
    // Units off: planned now, as always. Units on: planned once the textures are
    // warm, against the poses the change lands on (travelBudget counts the landing).
    // Either way a board planned ahead for this change (the fast handoff) stands in, if it still fits.
    let plan = units ? null : (this.adoptAhead(0) ?? this.planAll(this.byProminence()));
    const bornAt = plan ? new Map([...plan.keys()].map((p) => [p, p.tapeS])) : null;
    const token = ++this.layoutToken;
    this.busy = true;
    this.warmGrouping().then(() => {
      if (this.disposed || token !== this.layoutToken) return;
      if (units) plan = this.adoptAhead(spread + dur) ?? this.planAll(this.byProminence(), { land: spread + dur });
      // A row re-born while the textures warmed already took the new
      // grouping from assignRow — its planned picks belong to its old place.
      else for (const [p, s] of bornAt) if (p.tapeS !== s) plan.delete(p);
      // A strip tile already showing its world's strip keeps the texture
      // (applyPlan skips a same-key tile) — but takes its new window.
      for (const [p, a] of plan) {
        if (a.kind === 'name' && !p.swapAsset && assetKey(p.shownAsset) === assetKey(a)) {
          p.asset = a;
          p.shownAsset = a;
        }
      }
      const animate = !this.frozen && this.canAnimate();
      const { span } = applyPlan(this, plan, {
        animate,
        style,
        spread,
        dur,
        onBound: this.countFlip,
        delays: units && animate && style !== 'cut' ? sharedDelays(plan, spread) : null,
      });
      if (this.busyCall) this.busyCall.kill();
      this.busyCall = gsap.delayedCall(span, () => this.settle());
    });
  }

  /** Re-lay the whole globe with a fresh grouping (bench actions). */
  relayout({ reseed = false, pattern = null } = {}) {
    if (this.disposed) return;
    this.tide = null; // a bench action takes over from a rolling tide
    this.changing = null;
    if (reseed) this.reseed();
    this.grouping = this.makeGrouping({ pattern });
    this.emitWorld(true); // a reseed can change the world — and a reset the colour knob
    this.layIn();
  }

  next() {
    if (!this.busy) this.advance();
  }

  show(pattern) {
    this.relayout({ pattern });
  }

  /** P9 — ?popunitlook: every unit on the board (shown, loading or planned) takes the dial's look, a 2×3 the flat
   *  one always (unitLookFor); place() re-windows it next frame, and that frame skips the skew check (the knob moved
   *  the window, not the pose). */
  relook() {
    for (const p of this.panels) {
      for (const a of [p.shownAsset, p.asset, p.swapAsset]) if (a?.place) a.place.look = unitLookFor(a.place.rows, TUNING.unitLook);
      p._relooked = true;
    }
  }

  /** A popConfig change (useGlobeScene forwards the key). */
  onTune(key) {
    this.tuneSeq += 1;
    if (key === '*' || key === 'unitLook') this.relook();
    if (key === '*' || key === 'units' || key === 'shapes' || key === 'portrait' || key === 'quads' || key === 'cap' || key === 'media' || key === 'equiv') {
      this.redecorate();
      this.relayout();
      return;
    }
    if (key === 'seed' || key === 'start') this.relayout({ reseed: true });
    else if (key === 'patterns') {
      if (this.grouping.members.length > 1 && !TUNING.patterns.includes(this.grouping.name)) this.relayout();
      else if (!this.busy) this.planNext();
    } else if (key === 'layout') {
      if (this.grouping.members.length === 1) this.relayout();
      else if (!this.busy) this.planNext();
    } else if (key === 'worlds') {
      if (!this.busy) this.planNext(); // a raised cap plans the next world again and the clock runs on; a lower one stops it
    } else if (key === 'hold' || key === 'holdJit') {
      if (!this.busy) this.beginHold(); // a new hold starts now, on the new dial
    } else if (key === 'transitions' || key === 'chaos') {
      if (!this.busy) this.planNext(); // re-draw the next world + transition
    } else if (key === 'color') this.emitWorld(true);
    else if (key === 'trans' || key === 'live' || key === 'enter' || key === 'tier' || key === 'handoff' || key === 'unitLook') {
      // read at the next change / the scene swaps the live tier / Hero reads it at Enter World / the scheduler reads the tier at each stream start /
      // the scheduler and the scene read the handoff every beat (a warm it deferred runs on the next frame, from update) / relook, above
    } else this.relayout(); // share, group, unitMax, the name knobs (media, cap and a reset's '*' re-decorate first, above)
  }

  /** The commit engaged its blue fill: land every in-flight swap now and
   *  hold still (later relayouts cut under the blue) until unfreeze. A tide
   *  stops where it is; the stragglers scroll out at the rest pace. */
  freeze() {
    if (this.frozen) return;
    this.frozen = true;
    for (const p of this.panels) cancelSwap(p, this, { complete: true });
    if (this.tide) {
      this.tide = null;
      this.settle();
    }
  }

  unfreeze() {
    this.frozen = false;
  }

  /** Enter World (the CTA's dive): the clock stops, so no new world starts
   *  under the passage — the one you clicked is the one /work opens on. Unlike
   *  freeze, a change already rolling lands on its own curve. Never released:
   *  the navigation follows and the scene unmounts with the page. */
  hold() {
    this.held = true;
  }

  dropLive(panel) {
    this.getScheduler()?.dropLive(panel);
  }

  /** The world the viewer is looking at: the largest visible share, else the
   *  grouping lead. → its /work slug. */
  focusProject() {
    const w = this.focusWorld ?? this.grouping.members[0];
    return this.worlds[w]?.slug ?? null;
  }

  /** Per rendered frame (useGlobeScene): the render call's ms, and whether it
   *  uploaded a new GPU texture (renderer.info.memory.textures grew). */
  noteRender(ms, uploaded) {
    const r = this._render;
    r.ms[r.i] = ms;
    r.up[r.i] = uploaded > 0 ? 1 : 0;
    r.i = (r.i + 1) % r.ms.length;
    r.n = Math.min(r.n + 1, r.ms.length);
  }

  uploadStats() {
    const r = this._render;
    const up = [];
    const idle = [];
    for (let k = 0; k < r.n; k++) (r.up[k] ? up : idle).push(r.ms[k]);
    idle.sort((a, b) => a - b);
    const r2 = (x) => Math.round(x * 100) / 100;
    return {
      n: up.length,
      msMax: up.length ? r2(Math.max(...up)) : 0,
      idleP95: idle.length ? r2(idle[Math.floor(0.95 * (idle.length - 1))]) : 0,
    };
  }

  /** Residency, plus the ref ledger: at rest every ref is a tile's (heldThumbId),
   *  the warm set's or a cycling tile's frames (seqRefs), so refs − tiles − warm
   *  − seqRefs must be 0. Null mid-change. A FAILED load is not in flight, so it
   *  never holds the ledger open. */
  texStats() {
    const t = this.textureManager.stats();
    const quiet = !this.busy && !this.tide && t.pending === 0 && !this.panels.some((p) => p.swapping);
    const held = this.panels.reduce((n, p) => n + (p.heldThumbId ? 1 : 0), 0);
    return { ...t, refDrift: quiet ? t.refs - held - this.warm.size - this.seqRefs : null };
  }

  /** Same-texture neighbours: right and up pairs among unparked, non-name tiles.
   *  Two members of ONE unit share a key by design and are skipped. unitAdj =
   *  the pairs touching a member; minPool = the grouping's smallest pool. */
  layoutStats() {
    const at = new Map();
    for (const p of this.panels) {
      if (!p.parked && p.shownAsset && p.shownAsset.kind !== 'name') at.set(p.tapeS * GRID + p.lonIndex, p);
    }
    let adj = 0;
    let unitAdj = 0;
    for (const p of at.values()) {
      const right = at.get(p.tapeS * GRID + ((p.lonIndex + 1) % this.lon));
      const up = at.get((p.tapeS + 1) * GRID + p.lonIndex);
      for (const q of [right, up]) {
        if (!q || assetKey(q.shownAsset) !== assetKey(p.shownAsset)) continue;
        const uid = p.shownAsset.place?.uid;
        if (uid && uid === q.shownAsset.place?.uid) continue;
        adj += 1;
        if (p.shownAsset.place || q.shownAsset.place) unitAdj += 1;
      }
    }
    return { adj, unitAdj, minPool: Math.min(...this.grouping.pools.map((pool) => pool.length)) };
  }

  /** Span telemetry (docs/globe-worlds-plan.md § Media spans). Plain
   *  numbers only: never a panel, never a Place (it is cyclic). */
  unitStats(r1) {
    const r9 = (x) => Math.round(x * 1e9) / 1e9;
    const isLive = (p) => p.liveState === 'live' || p.liveState === 'demoting';
    const aTexOf = (p) => p.mesh.material.uniforms.texA.value?.userData?.aspect ?? p.shownAsset?.tex?.aspect ?? 1;
    const out = {};

    // — P3 — which texture each cached key is; texB's register on live class textures.
    const clsOf = new Map();
    for (const pool of this.pools) for (const a of pool) clsOf.set(assetKey(a), a.tex?.cls ?? 'legacy');
    out.texClass = { h: 0, v: 0, q: 0, w: 0, t: 0, legacy: 0 };
    for (const k of this.textureManager.cache.keys()) if (clsOf.has(k)) out.texClass[clsOf.get(k)] += 1;
    const sched = this.getScheduler();
    const liveReg = { n: 0, worst: 0 };
    for (const p of this.panels) {
      const video = p.liveStream?.video ?? p.liveVideo;
      if (!p.asset?.tex || p.shownAsset !== p.asset || !isLive(p) || !(video?.videoWidth > 0) || !sched?.liveWindow) continue;
      const u = p.mesh.material.uniforms;
      liveReg.n += 1;
      liveReg.worst = Math.max(liveReg.worst, offB(u, sched.liveWindow(p, video)));
    }
    out.liveReg = { n: liveReg.n, worst: r9(liveReg.worst) };

    // — P4a — the units the tiles show.
    const places = new Map(); // Place → its unparked showing tiles
    let members = 0;
    let liveMembers = 0;
    for (const p of this.panels) {
      const P = p.shownAsset?.place;
      if (!P || p.parked) continue;
      members += 1;
      if (isLive(p)) liveMembers += 1;
      if (!places.has(P)) places.set(P, []);
      places.get(P).push(p);
    }
    const rot = this.getRotation();
    const perKey = new Map();
    let torn = 0;
    let orphans = 0;
    let orphansFront = 0;
    for (const [P, tiles] of places) {
      if (P.members.every((m) => m.shownAsset?.place === P)) {
        perKey.set(P.key, (perKey.get(P.key) || 0) + 1);
        continue;
      }
      if (P.members.some((m) => m.swapAsset || m.swapping)) continue; // mid-change: not torn yet
      torn += 1;
      orphans += tiles.length;
      for (const t of tiles) if (this._v.copy(t.centerDir).applyEuler(rot).z > FACING) orphansFront += 1;
    }
    const deg = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(((x * 180) / Math.PI) * 100) / 100);
    const pace = this.getPace();
    Object.assign(out, {
      placed: { ...this.placed },
      grown: Object.fromEntries(this.worlds.map((w, i) => [w.slug, this.grown[i]]).filter(([, n]) => n > 0)), // 2×3s each world grew (decorate)
      bornH: this.bornH,
      members,
      liveMembers,
      whole: { n: places.size, torn },
      orphans,
      orphansFront,
      repeats: Math.max(0, ...perKey.values()),
      clock: !(pace > 0) ? 'static' : this.frozen || this.held || this.worlds.length < 2 || this.lastWorld() || !this.canAnimate() ? 'stopped' : 'running',
      D: deg(this.lastD),
      thetaH: deg(this.W.thetaH),
      initVQ: this.initVQ,
      initThetaH: deg(this.initThetaH),
    });

    // — P4b — what whole units RENDER: the shader's mUv, re-derived from the uniforms and the pose. A flat member
    // (P9) is pinched per fragment: what is read here is its row-centre cross-section, at namePinch.
    const spanOf = (u) => (u.uSpanA.value.x > 0.5 ? u.uSpanA.value.y : 0);
    const seam = { n: 0, worst: 0 };
    const register = { n: 0, worst: 0 };
    for (const [P] of places) {
      if (!this.wholeUnit(P)) continue;
      for (const m of P.members) {
        register.n += 1;
        register.worst = Math.max(register.worst, offA(m.mesh.material.uniforms, unitWindowOf(m, m.shownAsset, aTexOf(m))));
      }
      // every column seam: kx | kx + 1 in each row (a 3×2 has two per row)
      for (let k = 0; k < P.members.length; k++) {
        if (k % P.cols === P.cols - 1) continue;
        const left = P.members[k];
        const right = P.members[k + 1];
        const uL = left.mesh.material.uniforms;
        const uR = right.mesh.material.uniforms;
        const [l0, r0] = rendered(uL.uvScaleA.value.x, uL.uvOffsetA.value.x, namePinch(left.centerDir.y), spanOf(uL));
        const [l1, r1x] = rendered(uR.uvScaleA.value.x, uR.uvOffsetA.value.x, namePinch(right.centerDir.y), spanOf(uR));
        const wL = r0 - l0;
        seam.n += 1;
        seam.worst = Math.max(seam.worst, Math.max(Math.abs(l1 - r0 - (wL * P.L.Gphi) / P.L.phiLen), Math.abs(r1x - l1 - wL)) / wL);
      }
    }
    Object.assign(out, {
      look: TUNING.unitLook,
      seam: { n: seam.n, worst: r9(seam.worst) },
      register: { n: register.n, worst: r9(register.worst) },
      snaps: this.unitSnaps,
      skewBad: this.skewBad,
      skewChecks: this.skewChecks,
    });

    // — P5 — units two rows tall or more: columns align across every row seam, rows keep the mullion, warp stays
    // inside ε. A flat unit (P9) maps every latitude alike, so its columns are read at ONE pinch (the upper
    // member's), and it has no row warp to bound: warp counts the rows look's units only.
    const cols = { n: 0, worst: 0 };
    const rows = { n: 0, worst: 0 };
    const warp = { n: 0, worst: 0 };
    for (const [P] of places) {
      if (P.rows < 2 || !this.wholeUnit(P)) continue;
      const flat = P.look === 'flat';
      for (let k = 0; k + P.cols < P.members.length; k++) {
        const top = P.members[k];
        const bot = P.members[k + P.cols];
        const uT = top.mesh.material.uniforms;
        const uB = bot.mesh.material.uniforms;
        const kT = namePinch(top.centerDir.y);
        const [lt, rt] = rendered(uT.uvScaleA.value.x, uT.uvOffsetA.value.x, kT, spanOf(uT));
        const [lb, rb] = rendered(uB.uvScaleA.value.x, uB.uvOffsetA.value.x, flat ? kT : namePinch(bot.centerDir.y), spanOf(uB));
        cols.n += 1;
        cols.worst = Math.max(cols.worst, Math.max(Math.abs(lt - lb), Math.abs(rt - rb)) / (rt - lt));
        const hT = uT.uvScaleA.value.y;
        const hB = uB.uvScaleA.value.y;
        const gap = uT.uvOffsetA.value.y - (uB.uvOffsetA.value.y + hB); // Yt0 − Yb1
        rows.n += 1;
        rows.worst = Math.max(rows.worst, Math.abs(gap - (hB * P.L.Gth) / P.L.bandH), Math.abs(hT - hB));
      }
      if (flat) continue;
      for (const m of P.members) {
        const vK = namePinch(m.centerDir.y);
        const C = coverWindow(aTexOf(m), P.S);
        const [a, b] = frac(m.shownAsset.kx, P.cols, P.L.Pphi, P.L.Gphi, P.L.phiLen);
        const qMeas = (vK * m.mesh.material.uniforms.uvScaleA.value.x) / (C.s[0] * (b - a));
        warp.n += 1;
        warp.worst = Math.max(warp.worst, Math.abs(Math.log(vK / qMeas)));
      }
    }
    Object.assign(out, {
      cols: { n: cols.n, worst: r9(cols.worst) },
      rows: { n: rows.n, worst: r9(rows.worst) },
      warp: { n: warp.n, worst: r9(warp.worst) },
    });

    // — P6a — a unit's stream and chip; texB's register on whole live units.
    const liveSplit = { n: 0, split: 0 };
    const registerB = { n: 0, worst: 0 };
    let chipsPerUnit = 0;
    for (const [P] of places) {
      if (!this.wholeUnit(P)) continue;
      chipsPerUnit = Math.max(chipsPerUnit, P.members.filter((m) => m.liveAnnounced).length);
      const lit = P.members.filter((m) => m.liveStream);
      if (!lit.length) continue;
      const s = P.members[0].liveStream;
      liveSplit.n += 1;
      if (!s || !P.members.every((m) => m.liveStream === s && m.liveUid === P.uid)) liveSplit.split += 1;
      for (const m of lit) {
        if (m.liveUid !== P.uid) continue; // joined as something else (counted split above): not this unit's B
        const video = m.liveStream.video;
        if (!(video?.videoWidth > 0)) continue;
        const u = m.mesh.material.uniforms;
        const V = pictureAspect(m.shownAsset, video); // Mux's exact ratio; the decoded frame only as a fallback (m6)
        registerB.n += 1;
        registerB.worst = Math.max(registerB.worst, offB(u, liveB(V, aTexOf(m), shownWindowA(u))));
      }
    }
    Object.assign(out, { liveSplit, chipsPerUnit, registerB: { n: registerB.n, worst: r9(registerB.worst) } });

    // — P6b — texB texels per device px (vertical), against the front row's R1 (R1 is report-only).
    const density = { n: 0, worst: 0 };
    if (r1 > 0) {
      for (const p of this.panels) {
        const video = p.liveStream?.video;
        if (!p.shownAsset?.place || p.parked || !(video?.videoHeight > 0)) continue;
        if (p.liveUid !== p.shownAsset.place.uid) continue; // lit as something else: not this unit's B (A7)
        density.n += 1;
        density.worst = Math.max(density.worst, (video.videoHeight * p.mesh.material.uniforms.uvScaleB.value.y) / r1);
      }
    }
    out.density = { n: density.n, worst: Math.round(density.worst * 1000) / 1000 };

    return out;
  }

  /** ~2 Hz from the scene's stat clock: visible shares, integrity (visible
   *  tiles showing a world of the current grouping), black tiles, live
   *  videos per world, the change clock — published as window.__swmPopStats
   *  (bench + probe). */
  sample(rotation, { fps = null, gpuTextures = null, dt = 0.5, r1 = null } = {}) {
    const g = this.grouping;
    const shares = new Map();
    const live = new Map();
    let visible = 0;
    let black = 0;
    let inGroup = 0;
    let liveTiles = 0;
    let nameTiles = 0;
    let nameMaxY = 0;
    const seqFront = new Map(); // world → its on-screen sequence placements (a span unit counts once)
    // Strip slice k → { lo, hi } of the strip the tile actually RENDERS (so
    // after panelMaterial's pole-pinch crop — the uniforms alone cannot show
    // it, which is how "TOHOST" passed every gate), and `w`, the slice it
    // should be. The probe's namesSlice (full width, in register) and
    // namesStill (unmoving between two holds) gates both read this.
    const nameSlices = {};
    const r6 = (n) => Math.round(n * 1e6) / 1e6;
    for (const p of this.panels) {
      if (p.liveState === 'live') liveTiles += 1;
      if (p.parked) continue;
      if (this._v.copy(p.centerDir).applyEuler(rotation).z <= FACING) continue;
      visible += 1;
      if (!p.mesh.material.uniforms.uHasTexA.value) black += 1;
      if (p.shownAsset?.kind === 'name') {
        nameTiles += 1;
        nameMaxY = Math.max(nameMaxY, Math.abs(p.centerDir.y));
        const u = p.mesh.material.uniforms;
        const vk = namePinch(p.centerDir.y);
        const [lo, hi] = nameRendered(u.uvScaleA.value.x, u.uvOffsetA.value.x, vk);
        // vk rides along so the gate can tell a readable tile from a sliver a
        // strip has since scrolled to the pole, where the pinch itself is
        // changing faster than one frame of measurement can follow.
        nameSlices[p.shownAsset.k] = { lo: r6(lo), hi: r6(hi), w: r6(this.nameSliceOf(p)), vk: r6(vk) };
      }
      const w = p.shownAsset?.world; // what texA shows, not the load in flight
      if (w == null) continue;
      shares.set(w, (shares.get(w) || 0) + 1);
      if (p._seq) (seqFront.get(w) ?? seqFront.set(w, new Set()).get(w)).add(p.shownAsset.place ?? p);
      if (g.members.includes(w)) inGroup += 1;
      if (p.liveState === 'live') live.set(w, (live.get(w) || 0) + 1);
    }
    let best = null;
    for (const [w, c] of shares) if (best == null || c > shares.get(best)) best = w;
    this.focusWorld = best;
    const label = (w) => {
      const x = this.worlds[w];
      return x.title ? `${x.clientName} · ${x.title}` : x.clientName;
    };
    const stats = {
      mode: TUNING.mode,
      phase: this.frozen ? 'frozen' : this.changing ? 'transition' : this.busy ? 'relayout' : 'hold',
      grouping: g.members.map(label),
      world: label(this.lead),
      slug: this.worlds[this.lead]?.slug ?? null, // what Enter World hands /work
      held: this.held,
      lastWorld: this.lastWorld(), // ?popworlds reached: the clock has stopped for the visit
      next: this.upcoming ? label(this.upcoming.members[0]) : null,
      transition: this.changing ?? this.upcomingKind,
      holdLeft: this.busy ? null : Math.max(0, Math.round(this.holdLeft * 10) / 10),
      changedAt: this.changedAt == null ? null : Math.round(this.changedAt),
      landedAt: this.landedAt == null ? null : Math.round(this.landedAt),
      color: TUNING.color ? (schemeAccent({ projectColor: this.worlds[this.lead]?.projectColor }) ?? null) : null, // the accent the globe paints: the world's own colour under project, the one palette blue under spectrum (keyless)
      pattern: g.name,
      seed: this.seed,
      step: this.step,
      focus: this.focusProject(),
      integrity: visible ? inGroup / visible : 1,
      visible,
      black,
      flips: this.flips,
      flipsPerSec: (this.flips - this.flipsSampled) / dt,
      warm: this.warm.size,
      textures: this.textureManager.cache.size,
      gpuTextures,
      streams: this.getScheduler()?.getStats().live ?? 0, // decodes
      liveTiles,
      nameTiles, // visible tiles showing a name strip
      nameStrips: TUNING.names, // strips a world places (0 = names off)
      nameMode: TUNING.nameMode,
      // Where this world's strips were PLACED, measured off the live scene at
      // the moment of the change (the probe's band / facing / quadrant gates).
      namePlaced: this.namePlaced,
      // Live, as the strips travel: a placed strip drifts out of the band with
      // its row, so this is a diagnostic, not a gate.
      nameMaxY: nameTiles ? Math.round(nameMaxY * 1e4) / 1e4 : null,
      nameSlices,
      live: [...live].map(([w, c]) => `${this.worlds[w].clientName} ${c}`),
      fps,
      // Span telemetry (docs/globe-worlds-plan.md § Media spans). Plain data: no panels, no cycles.
      tex: this.texStats(),
      // Sequence tiles (stepSequences): panels bound now · placements on screen, in all and by world · frame refs held · cuts since load.
      seq: {
        tiles: this.panels.filter((p) => p._seq).length,
        front: [...seqFront.values()].reduce((a, s) => a + s.size, 0),
        byWorld: Object.fromEntries([...seqFront].map(([w, s]) => [this.worlds[w].slug, s.size])),
        refs: this.seqRefs,
        cuts: this.seqCuts,
        ...seqUnitStats(seqFront),
      },
      upload: this.uploadStats(),
      r1,
      decode: this.getScheduler()?.decodeStats?.() ?? null,
      layout: this.layoutStats(),
      staleLanded: this.staleLanded,
      bornCancelled: this.getScroller()?.bornCancelled ?? 0,
      units: TUNING.units && this.L ? this.unitStats(r1) : null,
      // The fast handoff: the next world's warm still deferred, the clips fetched ahead, the playlists players took
      // from memory, the scheduler's starts (all · mid-change · onto a primed clip), and the boards planned ahead
      // (planned · adopted · missed by reason, and the last one's texture keys: pool, board, front, on screen).
      handoff: {
        mode: TUNING.handoff,
        waiting: !!this.nextWarm,
        fetch: prefetchStats(),
        primed: primedPlaylistStats(),
        starts: this.getScheduler()?.handoffStats?.() ?? null,
        ahead: { ...this.ahead, why: { ...this.ahead.why } },
      },
    };
    this.flipsSampled = this.flips;
    if (typeof window !== 'undefined') window.__swmPopStats = stats;    return stats;
  }

  dispose() {
    this.disposed = true;
    this.tide = null;
    if (this.busyCall) this.busyCall.kill();
    for (const p of this.panels) {
      cancelSwap(p);
      if (p._seq) this.dropFrames(p);
    }
    for (const k of this.warm.keys()) this.textureManager.release(k);
    this.warm.clear();
    prefetchClips([]); // the clips not yet fetched ahead go with the globe (one in flight finishes)
    if (typeof window !== 'undefined') delete window.__swmPopStats;
  }
}
