// Run:  node --test check/mars.test.js
// Checks the background's math in ways that don't depend on the solver itself.
const test = require("node:test");
const assert = require("node:assert");
const { SUN, KM_PER_S, J2000, DAY, EARTH, MARS, planet, length, newTrip, improve, ends, cost } = require("../mars.js");

const dayOf = (text) => (Date.parse(text + "T00:00Z") - J2000) / DAY;

function solve(launchDay, days) {
  const trip = newTrip(planet(EARTH, launchDay), planet(MARS, launchDay + days), days);
  for (let i = 0; i < 40; i++) improve(trip);
  return trip;
}

test("flying the solved orbit really ends at Mars", () => {
  const pull = (at) => at.map((v) => -SUN * v / length(at) ** 3);
  for (const [launch, days] of [["2026-11-05", 300], ["2028-12-01", 200], ["2031-02-01", 330], ["2027-09-01", 150]]) {
    const trip = solve(dayOf(launch), days);
    let at = trip.earth.at, speed = ends(trip).leave;
    const step = 0.005;                      // simulate gravity in small steps
    for (let i = 0; i < Math.round(days / step); i++) {
      speed = speed.map((v, k) => v + pull(at)[k] * step / 2);
      at = at.map((v, k) => v + speed[k] * step);
      speed = speed.map((v, k) => v + pull(at)[k] * step / 2);
    }
    const miss = length(at.map((v, k) => v - trip.mars.at[k]));
    assert.ok(miss < 0.001, `${launch}: missed by ${miss} AU`);
  }
});

test("a real mission lands in the expected range (InSight, May to Nov 2018)", () => {
  const trip = solve(dayOf("2018-05-05"), 205);
  const extra = KM_PER_S * length(ends(trip).leave.map((v, i) => v - trip.earth.speed[i]));
  assert.ok(extra > 2.6 && extra < 3.2, `left Earth at ${extra} km/s`);
});

test("good launch windows come about every 26 months", () => {
  const best = [];
  for (let day = dayOf("2026-06-01"); day < dayOf("2033-12-01"); day += 5) {
    let cheapest = Infinity;
    for (let days = 120; days <= 400; days += 10) cheapest = Math.min(cheapest, cost(solve(day, days)));
    best.push([day, cheapest]);
  }
  const windows = best.filter(([, c], i) => c < 7.5 && c <= Math.min(...best.slice(Math.max(0, i - 40), i + 41).map((b) => b[1])));
  const dates = windows.map(([d, c]) => new Date(J2000 + d * DAY).toISOString().slice(0, 10) + " " + c.toFixed(2));
  console.log(dates.join(" | "));
  for (let i = 1; i < windows.length; i++) {
    const months = (windows[i][0] - windows[i - 1][0]) / 30.44;
    assert.ok(months > 23 && months < 29, dates.join());
  }
  assert.ok(windows.length >= 3);
});
