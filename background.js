// Draws the live background: a map of trips to Mars, made of digits.
//
//   left to right   the day you launch
//   bottom to top   how many days the trip lasts
//   each digit      extra speed the trip needs, in km/s (bright = cheap)
//                   Dim digits cost 10 or more, and only the last digit fits.
//
// The bright patches are launch windows. Engineers call this a "porkchop plot".
// Each new column starts as noise because its answers are not solved yet. Every
// frame improves them once, so you watch the solver settle on the right numbers.

const canvas = document.querySelector(".mars");
const pen = canvas.getContext("2d");
const readout = document.querySelector(".readout");
const button = document.querySelector(".pause");

const CELL_W = 11, CELL_H = 17;           // size of one digit on screen
// On small screens the words fill the top, so show longer trips there and push the bright part down
const SMALL = innerWidth < 832;
const SHORTEST = 90, LONGEST = SMALL ? 700 : 420;     // trip lengths shown, in days
const STEPS = 26;                         // improvements before a column is done
const FIRST_DAY = (Date.now() - J2000) / DAY + (SMALL ? 490 : 300);   // start with the 2028 window in view
const LAST_DAY = (Date.UTC(2049, 0, 1) - J2000) / DAY; // the planet data is good until 2050

// Colors from expensive to cheap, and the most km/s each one covers
const LEVELS = [[6.4, "#fff1dc"], [7, "#ffc48a"], [7.8, "#f08b52"], [9, "#7fa9d6"], [11, "#47719f"], [15, "#305478"], [25, "#223c58"], [Infinity, "#182b41"]];

let columns = [];         // one per launch day on screen, oldest first
let cols, rows, daysPerCol, nextDay;
let slide = 0;            // how far the picture has moved, in pixels
let pointer = null;
let running = false, paused = false, lastTime = 0, lastDraw = 0;

function newColumn(day) {
  const earth = planet(EARTH, day);
  const trips = [];
  for (let row = 0; row < rows; row++) {
    const days = LONGEST - (LONGEST - SHORTEST) * row / (rows - 1);
    trips.push(newTrip(earth, planet(MARS, day + days), days));
  }
  return { day, trips, costs: new Float32Array(rows).fill(99), steps: 0 };
}

function solveColumn(column) {
  if (column.steps >= STEPS) return;
  column.steps++;
  column.trips.forEach((trip, row) => {
    improve(trip);
    column.costs[row] = cost(trip);
  });
}

function addColumn() {
  if (nextDay > LAST_DAY) nextDay = FIRST_DAY;
  columns.push(newColumn(nextDay));
  nextDay += daysPerCol;
}

// Drawing text is slow, so draw each character once per color and copy it after that
let stamps;
function makeStamps(scale) {
  stamps = document.createElement("canvas");
  stamps.width = 10 * CELL_W * scale;
  stamps.height = LEVELS.length * CELL_H * scale;
  const ink = stamps.getContext("2d");
  ink.scale(scale, scale);
  ink.font = '13px "Cascadia Mono", Consolas, Menlo, monospace';
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  LEVELS.forEach(([, color], level) => {
    ink.fillStyle = color;
    [..."0123456789"].forEach((mark, i) => ink.fillText(mark, (i + 0.5) * CELL_W, (level + 0.5) * CELL_H));
  });
}

function resize() {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  canvas.width = width * scale;
  canvas.height = height * scale;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  makeStamps(scale);
  cols = Math.ceil(width / CELL_W) + 1;
  rows = Math.ceil(height / CELL_H);
  daysPerCol = Math.max(4.5, 420 / cols);   // small screens squeeze more days into each column
  nextDay = FIRST_DAY;
  columns = [];
  slide = 0;
  while (columns.length < cols) addColumn();
  if (still()) finish();
  draw();
}

function finish() {
  columns.forEach((column) => { while (column.steps < STEPS) solveColumn(column); });
}

function draw() {
  pen.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  const s = stamps.height / LEVELS.length / CELL_H;
  columns.forEach((column, c) => {
    const x = c * CELL_W - slide;
    for (let row = 0; row < rows; row++) {
      const km = column.costs[row];
      const level = LEVELS.findIndex(([most]) => km <= most);
      const mark = Math.floor(Math.min(km, 99)) % 10;    // 13 km/s shows as a dim 3
      pen.drawImage(stamps, mark * CELL_W * s, level * CELL_H * s, CELL_W * s, CELL_H * s, x, row * CELL_H, CELL_W, CELL_H);
    }
  });
  describe();
}

// The line of text under the name: the trip under the cursor, or the best one on screen
function describe() {
  let best = null;
  if (pointer) {
    const c = Math.floor((pointer.x + slide) / CELL_W), row = Math.floor(pointer.y / CELL_H);
    if (columns[c] && row < rows) best = [columns[c], row];
  } else {
    for (const column of columns) {
      if (column.steps < STEPS) continue;
      for (let row = 0; row < rows; row++) {
        if (!best || column.costs[row] < best[0].costs[best[1]]) best = [column, row];
      }
    }
  }
  if (!best) return;
  const [column, row] = best;
  const date = new Date(J2000 + column.day * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  readout.textContent = `${pointer ? "This trip" : "Cheapest trip on screen"}: launch ${date}, fly ${Math.round(column.trips[row].days)} days, ${column.costs[row].toFixed(1)} km/s`;
  if (pointer) {
    pen.strokeStyle = "#fff1dc";
    pen.strokeRect(columns.indexOf(column) * CELL_W - slide + 0.5, row * CELL_H + 0.5, CELL_W, CELL_H);
  }
}

let onScreen = true;       // no need to work while the map is scrolled out of view
const still = () => paused || !onScreen || matchMedia("(prefers-reduced-motion: reduce)").matches;

function frame(now) {
  running = !still() && !document.hidden;
  if (!running) return;
  requestAnimationFrame(frame);
  if (now - lastDraw < 45) return;          // about 20 pictures a second is plenty
  lastDraw = now;
  slide += CELL_W * Math.min(0.2, (now - lastTime) / 1000);   // one column a second
  lastTime = now;
  while (slide >= CELL_W) {
    slide -= CELL_W;
    columns.shift();
    addColumn();
  }
  columns.forEach(solveColumn);
  draw();
}

function start() {
  if (running || still()) return;
  running = true;
  lastTime = performance.now();
  requestAnimationFrame(frame);
}

button.hidden = matchMedia("(prefers-reduced-motion: reduce)").matches;
button.addEventListener("click", () => {
  paused = !paused;
  button.textContent = paused ? "Play" : "Pause";
  if (paused) { finish(); draw(); } else start();
});
document.querySelector("header").addEventListener("pointermove", (event) => {
  const box = canvas.getBoundingClientRect();
  pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
  if (still()) draw();
});
document.querySelector("header").addEventListener("pointerleave", () => {
  pointer = null;
  if (still()) draw();
});
document.addEventListener("visibilitychange", start);

new IntersectionObserver(([map]) => {
  onScreen = map.isIntersecting;
  start();
}).observe(canvas);

let wait, lastWidth = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === lastWidth && canvas.clientHeight <= rows * CELL_H) return;   // phone address bars resize a lot
  lastWidth = innerWidth;
  clearTimeout(wait);
  wait = setTimeout(resize, 150);
});

resize();
start();
