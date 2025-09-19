/* Defaults */
const DEFAULT_TEXTAREA_FONT = 14;
let currentTextareaFont = DEFAULT_TEXTAREA_FONT;

// Undo stack
const collectorStateStack = [];

/* Init */
window.addEventListener('DOMContentLoaded', () => {
  applyTextareaFont(DEFAULT_TEXTAREA_FONT);

  // Font slider + ghost thumb
  const slider = document.getElementById('fontSlider');
  const thumb  = document.getElementById('sliderThumb');

  const positionThumb = () => {
    const min = +slider.min, max = +slider.max, val = +slider.value;
    const pct = (val - min) / (max - min);
    const x = pct * slider.clientWidth;
    thumb.style.left = `${x}px`;
    thumb.textContent = `${val}`;
  };
  const applySlider = v => {
    const size = Math.max(12, Math.min(28, +v || DEFAULT_TEXTAREA_FONT));
    currentTextareaFont = size;
    applyTextareaFont(size);
    positionThumb();
  };
  slider.addEventListener('input', e => applySlider(e.target.value));
  window.addEventListener('resize', positionThumb);
  applySlider(slider.value);

  // History toggle
  const historyPanel = document.getElementById('historyPanel');
  const toggleBtn = document.getElementById('historyToggle');
  const closeBtn  = document.getElementById('closeHistoryBtn');
  const toggleHistory = () => {
    const isOpen = historyPanel.classList.toggle('open');
    historyPanel.setAttribute('aria-hidden', String(!isOpen));
  };
  toggleBtn.addEventListener('click', toggleHistory);
  closeBtn.addEventListener('click', toggleHistory);

  // IOC toggle
  const iocPanel  = document.getElementById('iocPanel');
  const iocToggle = document.getElementById('iocToggle');
  const closeIoc  = document.getElementById('closeIocBtn');
  const toggleIOC = () => {
    const isOpen = iocPanel.classList.toggle('open');
    iocPanel.setAttribute('aria-hidden', String(!isOpen));
  };
  iocToggle.addEventListener('click', toggleIOC);
  closeIoc.addEventListener('click', toggleIOC);
});

/* ---------- Core features ---------- */
function formatText() {
  let inputText = document.getElementById('inputText').value;

  // Treat unknown/special characters � as new lines
  inputText = inputText.replace(/�/g, '\n');

  let lines = inputText
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '');

  if (lines.length % 2 !== 0) {
    alert("The input does not contain an even number of meaningful lines.");
    return;
  }

  const result = [];
  for (let i = 0; i < lines.length; i += 2) {
    result.push(`${lines[i]}: ${lines[i + 1]}`);
  }

  const output = result.join('\n');
  const outEl = document.getElementById('outputText');
  outEl.value = output;
  flashBox(outEl, 'red');                 // red flash
  appendToHistory("Sentinel/Cortex", output);
}

function clearFields() {
  const inputEl  = document.getElementById('inputText');
  const outputEl = document.getElementById('outputText');
  inputEl.value = '';
  outputEl.value = '';
  flashBox(inputEl, 'red');
  flashBox(outputEl, 'red');
}

function addToCollection() {
  const arranged  = document.getElementById('outputText').value.trim();
  const collector = document.getElementById('collectorText');

  if (!arranged) {
    alert("Nothing to add. Please click Arrange first.");
    return;
  }
  collectorStateStack.push(collector.value);
  collector.value = collector.value.trim()
    ? collector.value.trim() + "\n\n" + arranged + "\n"
    : arranged + "\n";

  flashBox(collector, 'red');
}

function undoLastAddition() {
  if (!collectorStateStack.length) {
    alert("oops");
    return;
  }
  const collector = document.getElementById('collectorText');
  collector.value = collectorStateStack.pop();
  flashBox(collector, 'red');
}

function clearBottom() {
  const collector  = document.getElementById('collectorText');
  const mergedOut  = document.getElementById('mergeOutput');
  collector.value = '';
  mergedOut.value = '';
  collectorStateStack.length = 0;
  flashBox(collector, 'red');
  flashBox(mergedOut, 'red');
}

function mergeCollected() {
  const raw = document.getElementById('collectorText').value;
  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);

  const map = new Map(); // key -> ordered unique values
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (!map.has(key)) map.set(key, []);
    const arr = map.get(key);
    if (!arr.includes(value)) arr.push(value);
  }

  const merged = [];
  for (const [k, v] of map.entries()) merged.push(`${k}: ${v.join(', ')}`);

  const mergedEl = document.getElementById('mergeOutput');
  mergedEl.value = merged.join('\n');
  flashBox(mergedEl, 'red');
}

/* ---------- IOC Extraction ---------- */
function extractIOCs() {
  const text = document.getElementById('collectorText').value;
  const iocPanelBox = document.getElementById('iocOutputPanel');

  // Helper to strip trailing punctuation commonly stuck to tokens
  const stripPunct = s => s.replace(/[),.;:"'\]\}>]+$/g, '').replace(/^[\(\[\{<]+/g, '');

  // Regexes
  // FIXED: properly consume all octets instead of only the dots
  const ipv4Re = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})\b/g;

  const ipv6Re = /\b(?:(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}|(?:[A-Fa-f0-9]{1,4}:){1,7}:|:(?::[A-Fa-f0-9]{1,4}){1,7})\b/g;
  const urlRe  = /\bhttps?:\/\/[^\s"'<>()]+/gi;
  // Also catch bare domains (avoid emails)
  const domainRe = /\b(?!@)(?:[a-z0-9-]+\.)+(?:[a-z]{2,})(?:\/[^\s]*)?/gi;

  const md5Re    = /\b[a-fA-F0-9]{32}\b/g;
  const sha1Re   = /\b[a-fA-F0-9]{40}\b/g;
  const sha256Re = /\b[a-fA-F0-9]{64}\b/g;
  const sha512Re = /\b[a-fA-F0-9]{128}\b/g;

  const grab = (re) => Array.from(text.matchAll(re), m => stripPunct(m[0]));

  // Collect
  const ipv4  = new Set(grab(ipv4Re));
  const ipv6  = new Set(grab(ipv6Re));
  const urls1 = new Set(grab(urlRe));
  const urls2 = new Set(grab(domainRe));
  // De-dup domains already included in http(s)
  const urls = new Set([...urls1, ...[...urls2].filter(u => ![...urls1].some(h => h.includes(u)))]);

  const md5    = new Set(grab(md5Re));
  const sha1   = new Set(grab(sha1Re));
  const sha256 = new Set(grab(sha256Re));
  const sha512 = new Set(grab(sha512Re));

  // Format
  const section = (title, arr) => arr.length ? `${title}\n${arr.sort().join('\n')}\n` : '';
  const out =
    section('IPv4', [...ipv4]) +
    section('IPv6', [...ipv6]) +
    section('URLs / Domains', [...urls]) +
    section('MD5', [...md5]) +
    section('SHA1', [...sha1]) +
    section('SHA256', [...sha256]) +
    section('SHA512', [...sha512]);

  // Replace previous output with the latest extraction and open the panel
  iocPanelBox.textContent = out || 'No IOCs detected.';
  flashBox(iocPanelBox, 'red');
  const iocPanel = document.getElementById('iocPanel');
  if (!iocPanel.classList.contains('open')) {
    iocPanel.classList.add('open');
    iocPanel.setAttribute('aria-hidden', 'false');
  }
}

/* ---------- Utilities ---------- */
function formatJsonResults(jsonString) {
  try {
    const arr = JSON.parse(jsonString);
    const lines = [];
    if (Array.isArray(arr)) {
      arr.forEach((obj, i) => {
        Object.entries(obj).forEach(([k, v]) => lines.push(`${k}: ${v}`));
        if (arr.length > 1 && i < arr.length - 1) lines.push("");
      });
    } else if (typeof arr === "object") {
      Object.entries(arr).forEach(([k, v]) => lines.push(`${k}: ${v}`));
    } else {
      return jsonString;
    }
    return lines.join('\n');
  } catch {
    return jsonString;
  }
}

function appendToHistory(source, output) {
  const el = document.getElementById('historyOutput');
  const sep = "\n======================\n";
  const entry = `${source} Output:\n${output}`;
  el.textContent = el.textContent.trim() ? el.textContent + sep + entry : entry;
}

/* Copy with blue flash on the source */
function copyOutput(id, sourceTextareaId) {
  const el = document.getElementById(id);
  el.focus(); el.select();
  if (document.queryCommandSupported && document.queryCommandSupported('copy')) {
    document.execCommand('copy');
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(el.value).catch(() => {});
  }
  const src = document.getElementById(sourceTextareaId);
  if (src) flashBox(src, 'blue');
}

/* Visual helpers */
function applyTextareaFont(px) {
  document.querySelectorAll('textarea.logbox').forEach(t => t.style.fontSize = `${px}px`);
}
function flashBox(el, color='red'){
  el.classList.remove('flash-red','flash-blue');
  void el.offsetWidth;
  el.classList.add(color === 'blue' ? 'flash-blue' : 'flash-red');
}
