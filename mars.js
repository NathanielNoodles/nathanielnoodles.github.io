// The math behind the background: how much speed does a trip to Mars take?
//
// This is Lambert's problem. We know where Earth is on launch day, where Mars
// is on arrival day, and how many days the trip lasts. Exactly one simple orbit
// around the Sun connects them. Find it, and you know how fast to go.
//
// Units: distance in AU (Earth to Sun = 1), time in days.

const SUN = 2.9591220828559e-4;     // strength of the Sun's gravity
const KM_PER_S = 1731.4568;         // turns AU per day into km per second
const RAD = Math.PI / 180;
const DAY = 86400000;               // milliseconds
const J2000 = Date.UTC(2000, 0, 1, 12);

// Orbit shapes from NASA JPL's "Approximate Positions of the Planets".
// Each pair is the value in the year 2000 and how much it changes per century.
const EARTH = {
  size: [1.00000261, 0.00000562], stretch: [0.01671123, -0.00004392], tilt: [-0.00001531, -0.01294668],
  angle: [100.46457166, 35999.37244981], closest: [102.93768193, 0.32327364], node: [0, 0],
};
const MARS = {
  size: [1.52371034, 0.00001847], stretch: [0.09339410, 0.00007882], tilt: [1.84969142, -0.00813131],
  angle: [-4.55343205, 19140.30268499], closest: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343],
};

// Where a planet is, as [x, y, z], some days after the year 2000
function position(planet, day) {
  const now = ([start, change]) => start + change * day / 36525;
  const a = now(planet.size), e = now(planet.stretch), tilt = now(planet.tilt) * RAD;
  const node = now(planet.node) * RAD, w = now(planet.closest) * RAD - node;
  const M = (now(planet.angle) - now(planet.closest)) * RAD;

  let E = M;                        // Kepler's equation has no direct answer,
  for (let i = 0; i < 6; i++) {     // so improve a guess with Newton's method
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  return [
    (cw * cn - sw * sn * ct) * x + (-sw * cn - cw * sn * ct) * y,
    (cw * sn + sw * cn * ct) * x + (-sw * sn + cw * cn * ct) * y,
    sw * st * x + cw * st * y,
  ];
}

// Speed is how far it moves in one day
function velocity(planet, day) {
  const before = position(planet, day - 0.5), after = position(planet, day + 0.5);
  return after.map((value, i) => value - before[i]);
}

const planet = (which, day) => ({ at: position(which, day), speed: velocity(which, day) });
const length = (v) => Math.hypot(v[0], v[1], v[2]);

// Set up one trip. Nothing is solved yet: the answer z is somewhere from low to high.
function newTrip(earth, mars, days) {
  const p = earth.at, q = mars.at, r1 = length(p), r2 = length(q);
  const cos = (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / (r1 * r2);
  let turn = Math.acos(Math.max(-1, Math.min(1, cos)));
  if (p[0] * q[1] - p[1] * q[0] < 0) turn = 2 * Math.PI - turn;   // always go the way the planets go
  const A = Math.sin(turn) * Math.sqrt(r1 * r2 / (1 - cos));
  return { earth, mars, days, r1, r2, A, low: -30, high: 4 * Math.PI ** 2, y: 0 };
}

// Cut the range in half once. After about 25 cuts the answer is exact enough.
function improve(trip) {
  const z = (trip.low + trip.high) / 2, root = Math.sqrt(Math.abs(z));
  let C = 1 / 2, S = 1 / 6;                      // Stumpff functions
  if (z > 1e-6) { C = (1 - Math.cos(root)) / z; S = (root - Math.sin(root)) / root ** 3; }
  if (z < -1e-6) { C = (Math.cosh(root) - 1) / -z; S = (Math.sinh(root) - root) / root ** 3; }

  trip.y = trip.r1 + trip.r2 + trip.A * (z * S - 1) / Math.sqrt(C);
  if (trip.y < 0) { trip.low = z; return; }
  const time = ((trip.y / C) ** 1.5 * S + trip.A * Math.sqrt(trip.y)) / Math.sqrt(SUN);
  if (time < trip.days) trip.low = z; else trip.high = z;
}

// The speeds at both ends of the orbit found so far
function ends(trip) {
  const p = trip.earth.at, q = trip.mars.at;
  const f = 1 - trip.y / trip.r1, g = trip.A * Math.sqrt(trip.y / SUN), h = 1 - trip.y / trip.r2;
  return {
    leave: p.map((value, i) => (q[i] - f * value) / g),
    arrive: q.map((value, i) => (h * value - p[i]) / g),
  };
}

// Extra speed needed to leave Earth plus extra speed to match Mars, in km/s
function cost(trip) {
  if (!(trip.y > 0)) return Infinity;
  const { leave, arrive } = ends(trip);
  return KM_PER_S * (length(leave.map((v, i) => v - trip.earth.speed[i])) +
                     length(arrive.map((v, i) => v - trip.mars.speed[i])));
}

if (typeof module !== "undefined") {
  module.exports = { SUN, KM_PER_S, J2000, DAY, EARTH, MARS, planet, length, newTrip, improve, ends, cost };
}
