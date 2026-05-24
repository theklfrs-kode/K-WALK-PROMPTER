const WALK_SECONDS = 23 * 60;
const STOCKWELL = { lat: 51.4725, lon: -0.1222 };
const MATHEW = { lat: 53.4061, lon: -2.9876 };

const $ = id => document.getElementById(id);
const timerEl = $("timer");
const phaseEl = $("phase");
const progressFill = $("progressFill");
const promptEl = $("prompt");
const promptMeta = $("promptMeta");
const logEl = $("log");
const lineDistanceEl = $("lineDistance");
const bearingEl = $("bearing");
const signalEl = $("signal");
const stepsEl = $("steps");
const locationStatus = $("locationStatus");

let elapsed = 0;
let interval = null;
let running = false;
let currentPromptIndex = -1;
let locationWatch = null;
let lastPosition = null;
let totalDistanceMeters = 0;
let estimatedSteps = 0;

$("startBtn").addEventListener("click", startWalk);
$("pauseBtn").addEventListener("click", pauseWalk);
$("resetBtn").addEventListener("click", resetWalk);
$("locateBtn").addEventListener("click", enableLocation);

render();

function startWalk() {
  if (running) return;
  running = true;
  phaseEl.textContent = elapsed === 0 ? "THE WALK HAS BEGUN" : "THE WALK RESUMES";
  addLog(elapsed, "K-WALK started.");
  tick();
  interval = setInterval(tick, 1000);
  pulse();
}

function pauseWalk() {
  if (!running) return;
  running = false;
  clearInterval(interval);
  phaseEl.textContent = "PAUSED BETWEEN WORLDS";
  addLog(elapsed, "Paused.");
}

function resetWalk() {
  running = false;
  clearInterval(interval);
  elapsed = 0;
  currentPromptIndex = -1;
  totalDistanceMeters = 0;
  estimatedSteps = 0;
  lastPosition = null;
  logEl.innerHTML = "";
  phaseEl.textContent = "AWAITING DEPARTURE";
  promptEl.textContent = "Stand still. Face whichever way feels least efficient.";
  promptMeta.textContent = "Prompt 0 of 23";
  render();
}

function tick() {
  if (elapsed >= WALK_SECONDS) {
    completeWalk();
    return;
  }
  const promptIndex = Math.min(22, Math.floor(elapsed / 60));
  if (promptIndex !== currentPromptIndex) {
    currentPromptIndex = promptIndex;
    promptEl.textContent = window.K_WALK_PROMPTS[promptIndex] || "Continue.";
    promptMeta.textContent = `Prompt ${promptIndex + 1} of 23`;
    addLog(elapsed, window.K_WALK_PROMPTS[promptIndex] || "Continue.");
    pulse();
  }
  elapsed += 1;
  render();
}

function completeWalk() {
  running = false;
  clearInterval(interval);
  elapsed = WALK_SECONDS;
  phaseEl.textContent = "K-WALK COMPLETE";
  promptEl.textContent = "Stop. The walk is complete. The line continues.";
  promptMeta.textContent = "Prompt 23 of 23";
  addLog(elapsed, "K-WALK complete. The line continues.");
  pulse();
  render();
}

function render() {
  const remaining = Math.max(0, WALK_SECONDS - elapsed);
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");
  timerEl.textContent = `${mm}:${ss}`;
  progressFill.style.width = `${(elapsed / WALK_SECONDS) * 100}%`;
  stepsEl.textContent = estimatedSteps ? String(estimatedSteps) : "--";
}

function enableLocation() {
  if (!navigator.geolocation) {
    locationStatus.textContent = "GPS is not available on this device.";
    return;
  }
  locationStatus.textContent = "Requesting location. On iPhone this requires the GitHub Pages HTTPS link.";
  locationWatch = navigator.geolocation.watchPosition(
    pos => updateLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
    err => {
      locationStatus.textContent = "Location refused or unavailable. Publish via GitHub Pages and allow location access.";
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
  );
}

function updateLocation(lat, lon, accuracy) {
  const here = { lat, lon };
  const nearest = nearestPointOnSegment(here, STOCKWELL, MATHEW);
  const lineMiles = haversine(here, nearest) * 0.621371;
  const bearing = bearingTo(here, nearest);
  const signal = signalLabel(lineMiles);

  if (lastPosition) {
    const moved = haversine(lastPosition, here) * 1000;
    if (moved > 1 && moved < 80) totalDistanceMeters += moved;
  }
  lastPosition = here;
  estimatedSteps = Math.round(totalDistanceMeters / 0.76);

  lineDistanceEl.textContent = formatDistanceMiles(lineMiles);
  bearingEl.textContent = lineMiles < 0.03 ? "ON LINE" : `${Math.round(bearing)}°`;
  signalEl.textContent = signal;
  locationStatus.textContent = `Location active. GPS accuracy: ±${Math.round(accuracy)}m. Distance walked: ${Math.round(totalDistanceMeters)}m.`;
  render();
}

function signalLabel(miles) {
  if (miles <= 0.023) return "DIRECT";
  if (miles <= 0.23) return "EXTREME";
  if (miles <= 2.3) return "ACTIVE";
  if (miles <= 23) return "HUM";
  return "DISTANT";
}

function addLog(seconds, text) {
  const li = document.createElement("li");
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  li.textContent = `${m}:${s} — ${text}`;
  logEl.prepend(li);
}

function pulse() {
  if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 223;
    gain.gain.value = 0.035;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 160);
  } catch(e) {}
}

function nearestPointOnSegment(p, a, b) {
  const lat0 = (a.lat + b.lat + p.lat) / 3 * Math.PI/180;
  const ax = a.lon * Math.cos(lat0), ay = a.lat;
  const bx = b.lon * Math.cos(lat0), by = b.lat;
  const px = p.lon * Math.cos(lat0), py = p.lat;
  const abx = bx - ax, aby = by - ay;
  const apx = px - ax, apy = py - ay;
  let t = (apx*abx + apy*aby) / (abx*abx + aby*aby);
  t = Math.max(0, Math.min(1, t));
  const x = ax + t*abx;
  const y = ay + t*aby;
  return { lat: y, lon: x / Math.cos(lat0), t };
}

function haversine(a, b) {
  const R = 6371;
  const dLat = deg(b.lat - a.lat);
  const dLon = deg(b.lon - a.lon);
  const lat1 = deg(a.lat), lat2 = deg(b.lat);
  const h = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function bearingTo(a, b) {
  const lat1 = deg(a.lat), lat2 = deg(b.lat), dLon = deg(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1)*Math.sin(lat2) - Math.sin(lat1)*Math.cos(lat2)*Math.cos(dLon);
  return (Math.atan2(y, x) * 180/Math.PI + 360) % 360;
}

function deg(n){ return n * Math.PI / 180; }

function formatDistanceMiles(miles) {
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft`;
  if (miles < 10) return `${miles.toFixed(2)} mi`;
  return `${Math.round(miles)} mi`;
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
