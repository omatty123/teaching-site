/* HIST 213 map quiz. Opens in One Big Quiz; the smaller groups are there to practice. Flow and marker layout come from the Great Lakes Map Challenge. */
(() => {
  'use strict';
  const {sets, places, borders} = MAP_DATA, State = GreatLakesState, Finale = GreatLakesFinale;
  const $ = id => document.getElementById(id), game = $('game'), panel = $('panel');
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // one silhouette for each kind of place; the number sits on it
  const ICON = {
    country: '<path d="M3 0v33" stroke-width="3.5"/><path class="fill" d="M3 1h31l-6 10 6 10H3z"/>',
    city: '<rect class="fill" x="2" y="2" width="28" height="28" rx="7"/>',
    sea: '<circle class="fill" cx="16" cy="16" r="15"/><path class="wave" d="M5 23c2.5-2.5 5-2.5 7.3 0s5 2.5 7.4 0 5-2.5 7.3 0"/>'
  };
  ICON.river = ICON.sea; // rivers and seas are one kind to the eye: bodies of water
  const icon = kind => `<svg viewBox="0 0 32 32" aria-hidden="true">${ICON[kind]}</svg>`;
  for (const e of document.querySelectorAll('#legend i')) e.outerHTML = icon(e.parentNode.className);
  const byId = new Map(places.map(p => [p.id, p])), ALL = sets.length;
  for (const p of places) {
    p.kind = p.category === 'country' ? 'country' : p.category === 'cities' ? 'city' : p.geometry.type === 'Polygon' ? 'sea' : 'river';
    p.now = p.today.split(',')[0]; if (p.name.includes(p.now)) p.now = '';
  }
  const idsOf = i => i === ALL ? places.map(p => p.id) : sets[i][1];
  const nameOf = i => i === ALL ? 'One Big Quiz' : sets[i][0];
  const store = {get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } }};

  // ---------- map
  const map = L.map('map', {center: [33, 124], zoom: 5, zoomControl: false, minZoom: 3, maxZoom: 13, zoomSnap: .05, wheelPxPerZoomLevel: 90});
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const tiles = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics, GIS User Community'}).addTo(map);
  let failed = 0; tiles.on('tileerror', () => { if (++failed === 4) { $('tiles').textContent = 'Some satellite pictures did not load. The quiz still works.'; $('tiles').hidden = false; } }); tiles.on('load', () => { failed = 0; $('tiles').hidden = true; });
  L.polyline(borders.map(b => b.map(([x, y]) => [y, x])), {color: '#fff', weight: 1, opacity: .38, interactive: false}).addTo(map);
  L.control.scale({imperial: false, position: 'bottomright', maxWidth: 100}).addTo(map);
  const leads = map.createPane('leads'); leads.style.zIndex = 590; leads.style.pointerEvents = 'none';
  const color = {country: '#ff6b6b', city: '#ffbd69', river: '#5aa2ff', sea: '#5aa2ff'}, marks = new Map();
  for (const p of places) {
    const pin = L.marker([p.lat, p.lon], {keyboard: false, riseOnHover: true, icon: L.divIcon({className: `pin ${p.kind}`, iconSize: [32, 32], iconAnchor: [16, 16], html: `<button type="button" class="mark ${p.kind}" data-place="${p.id}"><span class="face">${icon(p.kind)}<b></b></span><span class="name">${p.name}${p.now ? `<small>${p.now}</small>` : ''}</span></button>`})}).addTo(map);
    const button = pin.getElement().firstChild; L.DomEvent.disableClickPropagation(button); button.addEventListener('click', e => tap(e, p));
    const at = [p.lat, p.lon], o = {pane: 'leads', interactive: false, className: 'lead'};
    const halo = L.polyline([at, at], {...o, color: '#071c26', weight: 4, opacity: .9}), line = L.polyline([at, at], {...o, color: color[p.kind], weight: 1.5});
    const lead = L.layerGroup([halo, line, L.circleMarker(at, {...o, radius: 2.5, color: '#071c26', weight: 1, fillColor: color[p.kind], fillOpacity: 1})]);
    const shape = p.geometry && L.geoJSON(p.geometry, {interactive: false, style: p.kind === 'country' ? {stroke: false, fill: false} : p.kind === 'river' ? {color: color.river, weight: 2.6, className: 'shape-river'} : {color: color.sea, weight: 1, opacity: .55, fillColor: color.sea, fillOpacity: .1}});
    marks.set(p.id, {pin, button, halo, line, lead, shape});
  }
  const show = (layer, on) => { if (layer && map.hasLayer(layer) !== on) on ? layer.addTo(map) : map.removeLayer(layer); };
  function paintShape(id, state) {
    const {shape} = marks.get(id), k = byId.get(id).kind; if (!shape) return;
    const c = state === 'right' ? '#bdf468' : color[k]; shape.setStyle(k === 'country' ? {stroke: !!state, fill: !!state, color: c, weight: 2, fillColor: c, fillOpacity: .22} : k === 'river' ? {color: c, weight: state ? 4 : 2.6} : {color: c, fillColor: c, fillOpacity: state ? .3 : .1, opacity: state ? 1 : .55});
  }

  // Keep every number or name at its place. When two collide, one moves and a thin line points to the place.
  function layout() {
    const size = parseFloat(getComputedStyle(game).getPropertyValue('--target')), small = Math.min(innerWidth, innerHeight) <= 500 && ids.length > 12, face = small ? 25 : 32, box = $('map').getBoundingClientRect(), learn = mode === 'learn';
    const walls = [...document.querySelectorAll('.controls,#panel:not(.done),#info,#legend,#whole,.leaflet-control-scale,.leaflet-control-attribution')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect());
    const bounds = {left: learn ? 6 : 0, top: 0, right: box.width - (learn ? 6 : 0), bottom: box.height - 18};
    game.classList.toggle('dense', small);
    for (const id of ids) { const b = marks.get(id).button; b.hidden = false; b.classList.remove('mini'); }
    const points = ids.map(id => { const p = byId.get(id), b = marks.get(id).button, r = learn ? b.getBoundingClientRect() : 0; return {id, keepAtSource: !!p.pin, push: p.push, preferredDirection: p.lean && {x: p.lean[0], y: p.lean[1]}, priority: p.kind === 'city' ? 1 : 0, width: r.width, height: r.height, ...map.latLngToContainerPoint([p.lat, p.lon])}; });
    const rect = q => ({left: q.x + q.dx - q.width / 2, right: q.x + q.dx + q.width / 2, top: q.y + q.dy - q.height / 2, bottom: q.y + q.dy + q.height / 2});
    // a name that would land far from its place shrinks to its number, which stays at the place
    const write = () => {
      const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, free = q => { const r = rect(q); return r.left >= bounds.left && r.right <= bounds.right && r.top >= bounds.top && r.bottom <= bounds.bottom && !walls.some(w => hits(r, w)); };
      const held = points.filter(q => q.keepAtSource).map(q => ({...q, dx: 0, dy: spot ? -38 : 0})).filter(free), s = held[0];
      for (const q of points.filter(q => q.push && s && !spot)) if (hits(rect({...q, dx: 0, dy: -22}), rect(s))) { const at = {...q, dx: s.x - s.width / 2 - 5 - q.width / 2 - q.x, dy: s.y + 4 - q.y}; if (free(at)) held.push(at); }
      return [...held, ...State.layoutLearningLabels(points.filter(q => !held.some(h => h.id === q.id)).map(q => ({...q, labelOffset: q.mini ? null : {x: 0, y: spot ? -38 : -22}})), {bounds, obstacles: [...walls, ...held.map(rect)]})];
    };
    let named = learn ? write() : null;
    for (let round = 0; learn && round < 8; round++) {
      const lost = named.filter(q => !points.find(x => x.id === q.id).mini && Math.hypot(q.dx, q.dy) > (innerWidth <= 700 ? 62 : 110)).sort((a, b) => Math.hypot(b.dx, b.dy) - Math.hypot(a.dx, a.dy)); if (!lost.length) break;
      for (const q of lost.slice(0, Math.ceil(lost.length / 2))) { const s = points.find(x => x.id === q.id); s.mini = true; s.width = s.height = 22; marks.get(q.id).button.classList.add('mini'); }
      named = write();
    }
    const placed = learn ? named : State.layoutMarkerButtons(points, {targetSize: face, collisionSize: face, gap: 1, bounds, obstacles: walls});
    for (const q of placed) {
      const m = marks.get(q.id), s = points.find(x => x.id === q.id), out = s.x < 0 || s.x > box.width || s.y < 0 || s.y > box.height, far = Math.hypot(q.dx, q.dy);
      m.button.hidden = out; m.button.style.setProperty('--dx', `${q.dx}px`); m.button.style.setProperty('--dy', `${q.dy}px`);
      if (far > 2 && !out) {
        const hw = learn ? s.width / 2 : face / 2, hh = learn ? s.height / 2 : face / 2, cut = Math.min(far, hw * far / (Math.abs(q.dx) || 1e-9), hh * far / (Math.abs(q.dy) || 1e-9));
        const end = map.containerPointToLatLng([s.x + q.dx * (1 - cut / far), s.y + q.dy * (1 - cut / far)]);
        for (const l of [m.halo, m.line]) l.setLatLngs([m.pin.getLatLng(), end]);
      }
      show(m.lead, far > 2 && !out);
    }
  }
  let frame = 0; const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; layout(); }); };

  // ---------- view
  let spot = null, home = true, homeSet = -1, flying = false;
  function view(list) {
    const b = L.latLngBounds(list.every(id => byId.get(id).kind !== 'city') ? [[24, 100], [44.5, 142]] : list.map(id => [byId.get(id).lat, byId.get(id).lon])).pad(.06);
    const side = innerHeight <= 500 && innerWidth > innerHeight, phone = innerWidth <= 700, edge = phone ? 20 : 90;
    return [b, {paddingTopLeft: side ? [310, 45] : [edge, phone ? 262 : 274], paddingBottomRight: [edge, phone ? 104 : 74], maxZoom: 7}];
  }
  function go(move, animate) {
    map.stop(); flying = animate && !calm; $('map').classList.toggle('flying', flying); move(flying);
    if (!flying) soon();
  }
  function goHome(animate = true) { go(a => { const [b, o] = view(ids); a ? map.flyToBounds(b, {...o, duration: .9}) : map.fitBounds(b, {...o, animate: false}); }, animate); home = true; homeSet = set; $('whole').hidden = true; }
  function goTo(p) {
    go(a => {
      const line = p.kind === 'river' || p.kind === 'country' ? marks.get(p.id).shape.getBounds() : null, o = a ? {duration: 1} : {animate: false}, small = innerWidth <= 700;
      if (line) map[a ? 'flyToBounds' : 'fitBounds'](line, {...o, paddingTopLeft: [30, 250], paddingBottomRight: [30, 90]});
      else {
        // put the place in the open part of the map, below the panel
        const z = p.kind === 'sea' ? 5.5 : 9.5, c = map.unproject(map.project([p.lat, p.lon], z).subtract([0, small ? 70 : 60]), z); map[a ? 'flyTo' : 'setView'](c, z, o);
      }
    }, true);
    home = false; $('whole').hidden = false;
  }
  map.on('moveend zoomend', () => { if (flying) { flying = false; $('map').classList.remove('flying'); } soon(); });
  map.on('dragstart', () => { home = false; $('whole').hidden = false; });
  $('map').addEventListener('wheel', () => { home = false; $('whole').hidden = false; }, {passive: true});
  addEventListener('resize', () => { map.invalidateSize({pan: false}); if (home) goHome(false); soon(); });
  const watch = new ResizeObserver(soon); for (const e of [panel, $('info'), $('legend')]) watch.observe(e);

  // ---------- state
  let set = 0, mode = 'learn', ids = [], queue = [], at = 0, best = 0, points = 0, streak = 0, first = 0, missed = new Set(), tried = new Set(), solved = false, over = false, timer = 0;
  const now = () => byId.get(queue[at]);
  const say = (text, tone = '') => { $('feedback').textContent = text; $('feedback').dataset.tone = tone; };
  const button = (text, run, main) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (main) b.className = 'main'; b.addEventListener('click', run); return b; };
  const the = p => p.category === 'water' || p.category === 'country' && p.aliases ? `the ${p.name}` : p.name;
  const fact = p => p.category === 'country' ? (p.aliases ? `${p.name}: ${p.aliases}${p.aliases.includes(p.today) ? '' : ` (${p.today})`}.` : `That’s ${p.name}.`) : p.category === 'cities' ? `${p.today || p.name}.${p.old ? ` ${p.old} in our readings.` : ''}` : p.aliases ? (p.aliases.startsWith('Also') ? `${p.aliases}.` : `Also called ${p.aliases}.`) : p.note;
  function clean() { for (const {button: b} of marks.values()) b.classList.remove('right', 'tried', 'shake', 'on'); for (const id of ids) paintShape(id); $('cheer').classList.remove('show'); panel.classList.remove('done'); for (const e of ['emblem', 'stats', 'close', 'reveal']) $(e).toggleAttribute('hidden', true); if (spot) { spot.remove(); spot = null; } $('actions').replaceChildren(); }
  function score() { $('points').textContent = points; $('streak').textContent = streak; const x = streak >= 15 ? 3 : streak >= 10 ? 2 : streak >= 5 ? 1.5 : 1; $('combo').hidden = x === 1; $('combo').textContent = `×${x}`; game.dataset.tier = streak >= 20 ? 5 : streak >= 15 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1; return x; }
  function setMode(next) {
    clearTimeout(timer); Finale.stop(); mode = next; over = false; game.dataset.mode = mode; clean(); say('');
    $('learn').setAttribute('aria-pressed', mode === 'learn'); $('quiz').setAttribute('aria-pressed', mode === 'quiz');
    ids.forEach((id, i) => { const p = byId.get(id), b = marks.get(id).button; b.querySelector('.face b').textContent = i + 1; b.setAttribute('aria-label', mode === 'learn' ? `${p.name}${p.today ? `, ${p.today}` : ''}` : `Number ${i + 1}, ${{country: 'country', city: 'city'}[p.kind] || 'body of water'}`); });
  }
  function choose(i, next = mode) {
    set = i; ids = idsOf(i); $('set').value = i;
    for (const [id, m] of marks) { const on = ids.includes(id); m.pin.getElement().hidden = !on; if (!on) show(m.lead, false); show(m.shape, on); }
    const kinds = new Set(ids.map(id => byId.get(id).kind)); $('legend').hidden = kinds.size < 2; for (const e of $('legend').children) e.hidden = !kinds.has(e.className);
    next === 'quiz' ? startQuiz() : startLearn();
  }

  // ---------- learn
  function startLearn(animate = true) {
    setMode('learn'); $('title').textContent = set === ALL ? 'All the places' : nameOf(set); $('sub').textContent = `${ids.length} places. ${innerWidth <= 700 && ids.length > 12 ? 'Zoom in to see every name.' : 'Tap a name to look closer.'}`;
    $('actions').append(button(`Quiz me on these ${ids.length}`, () => startQuiz(), true)); goHome(animate);
  }
  function look(p) {
    clean(); marks.get(p.id).button.classList.add('on'); paintShape(p.id, 'right'); $('title').textContent = p.name; $('sub').textContent = p.category === 'country' ? p.aliases : p.category === 'cities' ? p.today : p.aliases.startsWith('Also') || !p.aliases ? p.aliases : `Also called ${p.aliases}`; say(p.category === 'country' ? p.today : p.old ? `${p.old} in our readings.` : p.note);
    $('actions').append(button('Whole map', () => startLearn()), button('Quiz me', () => startQuiz(), true)); goTo(p); $('whole').hidden = true;
    if (p.kind === 'city') spot = L.circleMarker([p.lat, p.lon], {radius: 11, weight: 3, color: '#bdf468', fillColor: '#bdf468', fillOpacity: .2, interactive: false}).addTo(map);
  }

  // ---------- quiz
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function startQuiz(list = ids) {
    queue = shuffle(list); at = best = points = streak = first = 0; missed = new Set(); setMode('quiz'); score(); $('bar').max = queue.length; ask(); if (!home || homeSet !== set) goHome(); else soon();
  }
  function ask() {
    clean(); say(''); tried = new Set(); solved = false; $('title').textContent = `Find ${the(now())}`; $('sub').textContent = ''; $('count').textContent = `${at + 1} / ${queue.length}`; $('bar').value = at; $('reveal').hidden = false; $('title').focus({preventScroll: true});
  }
  function solve(shown) {
    const p = now(); solved = true; clearTimeout(timer); timer = 0; $('reveal').hidden = true; marks.get(p.id).button.classList.remove('tried'); marks.get(p.id).button.classList.add('right'); paintShape(p.id, 'right'); $('bar').value = at + 1;
    say(fact(p), shown ? '' : 'right');
    if (shown) $('actions').append(button(at + 1 === queue.length ? 'See results' : 'Next place', next, true)); else timer = setTimeout(next, p.now || p.old ? 1900 : 1500);
  }
  function tap(e, p) {
    if (flying) return;
    if (mode === 'learn') return look(p);
    if (over) return;
    if (solved) return hurry();
    if (e.detail > 0) { // on a phone the tap areas overlap: the nearest number wins
      const near = [...marks].filter(([id, m]) => ids.includes(id) && !m.button.hidden).map(([id, m]) => { const r = m.button.getBoundingClientRect(); return {id, x: r.left + r.width / 2, y: r.top + r.height / 2}; });
      const id = State.resolveMarkerTarget(near, {x: e.clientX, y: e.clientY}, {faceSize: game.classList.contains('dense') ? 25 : 32, targetSize: 44}); if (!id) return; p = byId.get(id);
    }
    if (tried.has(p.id)) return;
    const want = now(), b = marks.get(p.id).button;
    if (p === want) {
      const clear = !tried.size; if (clear) { first++; streak++; best = Math.max(best, streak); }
      const x = score(), won = clear ? Math.round(100 * x) : tried.size === 1 ? 50 : 0; points += won; score(); sound('right'); solve(false);
      $('cheer').textContent = `+${won}${x > 1 && clear ? ` · ×${x}` : ''}${streak > 1 ? ` · ${streak} straight!` : clear ? ' · Nice find!' : ''}`; $('cheer').classList.remove('show'); void $('cheer').offsetWidth; $('cheer').classList.toggle('show', won > 0);
    } else {
      tried.add(p.id); missed.add(want.id); streak = 0; score(); sound('wrong'); b.classList.add('tried', 'shake'); setTimeout(() => b.classList.remove('shake'), 350);
      const km = map.distance([p.lat, p.lon], [want.lat, want.lon]) / 1000, far = p.category === 'cities' && want.category === 'cities' ? `, about ${km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10} km away` : '';
      say(`That’s ${the(p)}${far}. Try again.`, 'wrong');
    }
  }
  const hurry = () => { if (solved && timer && !over) next(); }; map.on('click', hurry); // tap anywhere to go on sooner
  function next() { clearTimeout(timer); timer = 0; if (over) return; at++; at === queue.length ? finish() : ask(); }
  function finish() {
    over = true; clean(); const perfect = first === queue.length, next = set === ALL ? null : set + 1;
    sound(perfect ? 'perfect' : 'finish'); if (perfect || set === ALL) Finale.launch({perfect});
    panel.classList.add('done'); for (const e of ['emblem', 'stats', 'close']) $(e).toggleAttribute('hidden', false); panel.scrollTop = 0;
    $('title').textContent = perfect ? 'Perfect map!' : `All ${queue.length} found!`; $('sub').textContent = nameOf(set);
    $('stats').innerHTML = [[`${first}/${queue.length}`, 'first try'], [points, 'points'], [best, 'best streak']].map(([a, b]) => `<div><strong>${a}</strong>${b}</div>`).join('');
    const again = [...missed].map(id => the(byId.get(id))); say(!again.length ? '' : again.length > 6 ? `${again.length} places to look at again.` : `Look again at ${again.length > 1 ? `${again.slice(0, -1).join(', ')} and ` : ''}${again.at(-1)}.`);
    const old = [...missed], fix = main => button(`Practice the ${old.length === 1 ? 'one' : old.length} I missed`, () => startQuiz(old), main), again2 = main => button('Play again', () => startQuiz(), main);
    if (next !== null) $('actions').append(button(`Next: ${nameOf(next)}`, () => choose(next, 'quiz'), true)); if (old.length) $('actions').append(fix(next === null)); $('actions').append(again2(next === null && !old.length));
    $('title').focus({preventScroll: true});
  }

  // ---------- sound: every right answer in a row is higher and fuller than the last, up to the whole map
  let on = store.get('hist213-sound', true), audio, out; const paintSound = () => { $('sound').setAttribute('aria-pressed', on); $('sound').setAttribute('aria-label', on ? 'Sound on' : 'Sound off'); };
  function sound(type) {
    if (!on) return;
    try {
      if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); out = audio.createDynamicsCompressor(); out.connect(audio.destination); } audio.resume().catch(() => {});
      const now = audio.currentTime + .01, hz = n => 261.63 * 2 ** (n / 12);
      const note = (f, at, long, loud) => { const o = audio.createOscillator(), g = audio.createGain(), t = now + at; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .012); g.gain.exponentialRampToValueAtTime(.0005, t + long); o.connect(g).connect(out); o.start(t); o.stop(t + long + .03); };
      if (type === 'wrong') return [180, 125].forEach((f, i) => note(f, i * .08, .24, .08));
      if (type === 'finish') return [2, 4, 5, 7, 5, 7].forEach((n, i) => note(hz(n), i * .13, .24, .08));
      const run = Math.max(1, streak), fives = Math.floor(run / 5), full = Math.min(1, (run - 1) / (places.length - 1));
      if (type === 'perfect') { // a climb as long as the run, then one big chord
        const climb = [0, 4, 7, 12, 16, 19, 24, 28, 31, 36].slice(0, 5 + fives), end = climb.length * .1;
        climb.forEach((n, i) => note(hz(n - 12), i * .1, .4, .07 + .05 * full)); [-24, -12, 0, 4, 7, 12, 16, 24].slice(0, 3 + fives).forEach(n => note(hz(n), end, 1.4 + 1.2 * full, .07 + .03 * full)); [24, 28, 31, 36].slice(0, fives).forEach((n, i) => note(hz(n), end + .35 + i * .14, .7, .04)); return;
      }
      const root = run - 1 + 2 * Math.floor((run - 1) / 5), steps = run % 5 ? [0, 1, 2] : [0, 1, 2, 4], top = root + steps.at(-1), end = (steps.length - 1) * .08, loud = .07 + .05 * full, long = .24 + .5 * full;
      steps.forEach((n, i) => note(hz(root + n), i * .08, i === steps.length - 1 ? long : .24, loud));
      [-12, -5, -8, -24, -17].slice(0, fives).forEach(n => note(hz(top + n), end, long * 1.2, loud * .7)); // one more voice for every five in a row
      for (let i = 1; i <= fives - 2; i++) note(hz(top), end + i * .13, .2, loud * .5 / i); // and an echo from fifteen on
    } catch { /* no audio: keep playing */ }
  }

  // ---------- controls
  $('set').replaceChildren(...[ALL, ...sets.keys()].map(i => new Option(nameOf(i), i)));
  $('set').addEventListener('change', e => choose(+e.target.value)); $('learn').addEventListener('click', () => startLearn()); $('quiz').addEventListener('click', () => startQuiz());
  $('whole').addEventListener('click', () => mode === 'learn' ? startLearn() : goHome()); $('close').addEventListener('click', () => startLearn());
  $('reveal').addEventListener('click', () => { if (solved || over) return; missed.add(now().id); streak = 0; score(); solve(true); });
  $('sound').addEventListener('click', () => { on = !on; store.set('hist213-sound', on); paintSound(); sound('right'); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && over) $('close').click(); });
  paintSound(); choose(ALL, 'quiz'); goHome(false);
})();
