/* HIST 213 map quiz. Learn a set, quiz it, go on to the next one. Flow and marker layout come from the Great Lakes Map Challenge. */
(() => {
  'use strict';
  const {sets, places, borders} = MAP_DATA, State = GreatLakesState, Finale = GreatLakesFinale;
  const $ = id => document.getElementById(id), game = $('game'), panel = $('panel');
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const byId = new Map(places.map(p => [p.id, p])), ALL = sets.length;
  for (const p of places) {
    p.kind = p.category === 'cities' ? 'city' : p.geometry.type === 'Polygon' ? 'sea' : 'river';
    p.now = p.today.split(',')[0]; if (p.name.includes(p.now)) p.now = '';
  }
  const idsOf = i => i === ALL ? places.map(p => p.id) : sets[i][1];
  const nameOf = i => i === ALL ? `All ${places.length} places` : sets[i][0];
  const store = {get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } }};
  const done = new Set(store.get('hist213-map-sets', []));

  // ---------- map
  const map = L.map('map', {center: [33, 124], zoom: 5, zoomControl: false, minZoom: 3, maxZoom: 13, zoomSnap: .05, wheelPxPerZoomLevel: 90});
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const tiles = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics, GIS User Community'}).addTo(map);
  let failed = 0; tiles.on('tileerror', () => { if (++failed === 4) { $('tiles').textContent = 'Some satellite pictures did not load. The quiz still works.'; $('tiles').hidden = false; } }); tiles.on('load', () => { failed = 0; $('tiles').hidden = true; });
  L.polyline(borders.map(b => b.map(([x, y]) => [y, x])), {color: '#fff', weight: 1, opacity: .38, interactive: false}).addTo(map);
  L.control.scale({imperial: false, position: 'bottomright', maxWidth: 100}).addTo(map);
  const leads = map.createPane('leads'); leads.style.zIndex = 590; leads.style.pointerEvents = 'none';
  const color = {city: '#ffbd69', river: '#64e2d1', sea: '#74b9ff'}, marks = new Map();
  for (const p of places) {
    const pin = L.marker([p.lat, p.lon], {keyboard: false, riseOnHover: true, icon: L.divIcon({className: `pin ${p.kind}`, iconSize: [28, 28], iconAnchor: [14, 14], html: `<button type="button" class="mark ${p.kind}" data-place="${p.id}"><span class="face"></span><span class="name">${p.name}${p.now ? `<small>${p.now}</small>` : ''}</span></button>`})}).addTo(map);
    const button = pin.getElement().firstChild; L.DomEvent.disableClickPropagation(button); button.addEventListener('click', e => tap(e, p));
    const at = [p.lat, p.lon], o = {pane: 'leads', interactive: false, className: 'lead'};
    const halo = L.polyline([at, at], {...o, color: '#071c26', weight: 4, opacity: .9}), line = L.polyline([at, at], {...o, color: color[p.kind], weight: 1.5});
    const lead = L.layerGroup([halo, line, L.circleMarker(at, {...o, radius: 2.5, color: '#071c26', weight: 1, fillColor: color[p.kind], fillOpacity: 1})]);
    const shape = p.geometry && L.geoJSON(p.geometry, {interactive: false, style: p.kind === 'river' ? {color: color.river, weight: 2.6, className: 'shape-river'} : {color: color.sea, weight: 1, opacity: .55, fillColor: color.sea, fillOpacity: .1}});
    marks.set(p.id, {pin, button, halo, line, lead, shape});
  }
  const show = (layer, on) => { if (layer && map.hasLayer(layer) !== on) on ? layer.addTo(map) : map.removeLayer(layer); };
  function paintShape(id, state) {
    const {shape} = marks.get(id), k = byId.get(id).kind; if (!shape) return;
    const c = state === 'right' ? '#bdf468' : color[k]; shape.setStyle(k === 'river' ? {color: c, weight: state ? 4 : 2.6} : {color: c, fillColor: c, fillOpacity: state ? .3 : .1, opacity: state ? 1 : .55});
  }

  // Keep every number or name at its place. When two collide, one moves and a thin line points to the place.
  function layout() {
    const size = parseFloat(getComputedStyle(game).getPropertyValue('--target')), face = set === ALL ? 24 : 28, box = $('map').getBoundingClientRect(), learn = mode === 'learn';
    const walls = [...document.querySelectorAll('.controls,#panel:not(.done),#info,#legend,#whole,.leaflet-control-scale,.leaflet-control-attribution')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect());
    const bounds = {left: learn ? 6 : 0, top: 0, right: box.width - (learn ? 6 : 0), bottom: box.height - 18};
    for (const id of ids) marks.get(id).button.hidden = false;
    const points = ids.map(id => { const p = byId.get(id), b = marks.get(id).button, r = learn ? b.getBoundingClientRect() : 0; return {id, priority: p.kind === 'city' ? 0 : 1, width: r.width, height: r.height, ...map.latLngToContainerPoint([p.lat, p.lon])}; });
    const placed = learn ? State.layoutLearningLabels(points.map(q => ({...q, labelOffset: {x: 0, y: spot ? -38 : -22}})), {bounds, obstacles: walls}) : State.layoutMarkerButtons(points, {targetSize: face, collisionSize: face, gap: 4, bounds, obstacles: walls});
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
    const side = innerHeight <= 500 && innerWidth > innerHeight, phone = innerWidth <= 700, edge = phone ? 28 : 90;
    return [b, {paddingTopLeft: side ? [310, 45] : [edge, phone ? 262 : 274], paddingBottomRight: [edge, phone ? 104 : 74], maxZoom: 7}];
  }
  function go(move, animate) {
    map.stop(); flying = animate && !calm; $('map').classList.toggle('flying', flying); move(flying);
    if (!flying) soon();
  }
  function goHome(animate = true) { go(a => { const [b, o] = view(ids); a ? map.flyToBounds(b, {...o, duration: .9}) : map.fitBounds(b, {...o, animate: false}); }, animate); home = true; homeSet = set; $('whole').hidden = true; }
  function goTo(p) {
    go(a => {
      const line = p.kind === 'river' ? marks.get(p.id).shape.getBounds() : null, o = a ? {duration: 1} : {animate: false}, small = innerWidth <= 700;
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
  let set = 0, mode = 'learn', ids = [], queue = [], at = 0, points = 0, streak = 0, first = 0, missed = new Set(), tried = new Set(), solved = false, over = false, timer = 0;
  const now = () => byId.get(queue[at]);
  const say = (text, tone = '') => { $('feedback').textContent = text; $('feedback').dataset.tone = tone; };
  const button = (text, run, main) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (main) b.className = 'main'; b.addEventListener('click', run); return b; };
  const fact = p => p.category === 'cities' ? (p.now ? `${p.name} is ${p.today}${p.today.includes(',') ? ',' : ''} today.` : p.today ? `${p.today}.` : 'That’s it.') : p.aliases ? (p.aliases.startsWith('Also') ? `${p.aliases}.` : `Also called ${p.aliases}.`) : p.note;
  function clean() { for (const {button: b} of marks.values()) b.classList.remove('right', 'tried', 'shake', 'on'); for (const id of ids) paintShape(id); $('cheer').classList.remove('show'); panel.classList.remove('done'); for (const e of ['emblem', 'stats', 'close', 'reveal']) $(e).toggleAttribute('hidden', true); if (spot) { spot.remove(); spot = null; } $('actions').replaceChildren(); }
  function score() { $('points').textContent = points; $('streak').textContent = streak; const x = streak >= 15 ? 3 : streak >= 10 ? 2 : streak >= 5 ? 1.5 : 1; $('combo').hidden = x === 1; $('combo').textContent = `×${x}`; game.dataset.tier = streak >= 20 ? 5 : streak >= 15 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1; return x; }
  function setMode(next) {
    clearTimeout(timer); Finale.stop(); mode = next; over = false; game.dataset.mode = mode; clean(); say('');
    $('learn').setAttribute('aria-pressed', mode === 'learn'); $('quiz').setAttribute('aria-pressed', mode === 'quiz'); $('learn').disabled = set === ALL; $('learn').title = set === ALL ? 'Learn one set at a time' : '';
    ids.forEach((id, i) => { const p = byId.get(id), b = marks.get(id).button; b.querySelector('.face').textContent = i + 1; b.setAttribute('aria-label', mode === 'learn' ? `${p.name}${p.today ? `, ${p.today}` : ''}` : `Number ${i + 1}`); });
  }
  function choose(i, next = i === ALL ? 'quiz' : 'learn') {
    set = i; ids = idsOf(i); $('set').value = i; game.classList.toggle('dense', i === ALL);
    for (const [id, m] of marks) { const on = ids.includes(id); m.pin.getElement().hidden = !on; if (!on) show(m.lead, false); show(m.shape, on); }
    const kinds = new Set(ids.map(id => byId.get(id).kind)); $('legend').hidden = kinds.size < 2; for (const e of $('legend').children) e.hidden = !kinds.has(e.className);
    next === 'quiz' ? startQuiz() : startLearn();
  }

  // ---------- learn
  function startLearn(animate = true) {
    setMode('learn'); $('title').textContent = nameOf(set); $('sub').textContent = `${ids.length} places. Tap a name to look closer.`;
    $('actions').append(button(`Quiz me on these ${ids.length}`, () => startQuiz(), true)); goHome(animate);
  }
  function look(p) {
    clean(); marks.get(p.id).button.classList.add('on'); paintShape(p.id, 'right'); $('title').textContent = p.name; $('sub').textContent = p.category === 'cities' ? (p.now ? `${p.today}, today` : p.today) : p.aliases.startsWith('Also') || !p.aliases ? p.aliases : `Also called ${p.aliases}`; say(p.note);
    $('actions').append(button('Whole set', () => startLearn()), button('Quiz me', () => startQuiz(), true)); goTo(p); $('whole').hidden = true;
    if (p.kind === 'city') spot = L.circleMarker([p.lat, p.lon], {radius: 11, weight: 3, color: '#bdf468', fillColor: '#bdf468', fillOpacity: .2, interactive: false}).addTo(map);
  }

  // ---------- quiz
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function startQuiz(list = ids) {
    queue = shuffle(list); at = points = streak = first = 0; missed = new Set(); setMode('quiz'); score(); $('bar').max = queue.length; ask(); if (!home || homeSet !== set) goHome(); else soon();
  }
  function ask() {
    clean(); say(''); tried = new Set(); solved = false; $('title').textContent = `Find ${now().name}`; $('sub').textContent = set === ALL && !at && innerWidth <= 700 ? 'Zoom in where the numbers crowd together.' : ''; $('count').textContent = `${at + 1} / ${queue.length}`; $('bar').value = at; $('reveal').hidden = false; $('title').focus({preventScroll: true});
  }
  function solve(shown) {
    const p = now(); solved = true; clearTimeout(timer); timer = 0; $('reveal').hidden = true; marks.get(p.id).button.classList.remove('tried'); marks.get(p.id).button.classList.add('right'); paintShape(p.id, 'right'); $('bar').value = at + 1;
    say(fact(p), shown ? '' : 'right');
    if (shown) $('actions').append(button(at + 1 === queue.length ? 'See results' : 'Next place', next, true)); else timer = setTimeout(next, p.now ? 1900 : 1500);
  }
  function tap(e, p) {
    if (flying) return;
    if (mode === 'learn') return look(p);
    if (over) return;
    if (solved) return hurry();
    if (e.detail > 0) { // on a phone the tap areas overlap: the nearest number wins
      const near = [...marks].filter(([id, m]) => ids.includes(id) && !m.button.hidden).map(([id, m]) => { const r = m.button.getBoundingClientRect(); return {id, x: r.left + r.width / 2, y: r.top + r.height / 2}; });
      const id = State.resolveMarkerTarget(near, {x: e.clientX, y: e.clientY}, {faceSize: 28, targetSize: 44}); if (!id) return; p = byId.get(id);
    }
    if (tried.has(p.id)) return;
    const want = now(), b = marks.get(p.id).button;
    if (p === want) {
      const clear = !tried.size; if (clear) { first++; streak++; }
      const x = score(), won = clear ? Math.round(100 * x) : tried.size === 1 ? 50 : 0; points += won; score(); sound('right'); solve(false);
      $('cheer').textContent = `+${won}${x > 1 && clear ? ` · ×${x}` : ''}${streak > 1 ? ` · ${streak} straight!` : clear ? ' · Nice find!' : ''}`; $('cheer').classList.remove('show'); void $('cheer').offsetWidth; $('cheer').classList.toggle('show', won > 0);
    } else {
      tried.add(p.id); missed.add(want.id); streak = 0; score(); sound('wrong'); b.classList.add('tried', 'shake'); setTimeout(() => b.classList.remove('shake'), 350);
      const km = map.distance([p.lat, p.lon], [want.lat, want.lon]) / 1000, far = p.category === 'cities' && want.category === 'cities' ? `, about ${km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10} km away` : '';
      say(`That’s ${p.name}${far}. Try again.`, 'wrong');
    }
  }
  const hurry = () => { if (solved && timer && !over) next(); }; map.on('click', hurry); // tap anywhere to go on sooner
  function next() { clearTimeout(timer); timer = 0; if (over) return; at++; at === queue.length ? finish() : ask(); }
  function finish() {
    over = true; clean(); const perfect = first === queue.length, whole = queue.length === ids.length, next = set === ALL ? null : set + 1;
    if (whole || !missed.size) { done.add(set); store.set('hist213-map-sets', [...done]); names(); }
    sound('finish'); if (perfect || set === ALL) Finale.launch({perfect});
    panel.classList.add('done'); for (const e of ['emblem', 'stats', 'close']) $(e).toggleAttribute('hidden', false); panel.scrollTop = 0;
    $('title').textContent = perfect ? 'Perfect map!' : `All ${queue.length} found!`; $('sub').textContent = nameOf(set);
    $('stats').innerHTML = [[`${first}/${queue.length}`, 'first try'], [points, 'points'], [`${[...done].filter(i => i < ALL).length}/${ALL}`, 'sets done']].map(([a, b]) => `<div><strong>${a}</strong>${b}</div>`).join('');
    const again = [...missed].map(id => byId.get(id).name); say(!again.length ? '' : again.length > 6 ? `${again.length} places to look at again.` : `Look again at ${again.length > 1 ? `${again.slice(0, -1).join(', ')} and ` : ''}${again.at(-1)}.`);
    const old = [...missed]; $('actions').append(next !== null ? button(`Next: ${nameOf(next)}`, () => choose(next), true) : button('Play again', () => startQuiz(), true));
    if (old.length) $('actions').append(button(`Practice the ${old.length === 1 ? 'one' : old.length} I missed`, () => startQuiz(old))); if (next !== null) $('actions').append(button('Play again', () => startQuiz()));
    $('title').focus({preventScroll: true});
  }

  // ---------- sound: each right answer in a row starts one note higher
  let on = store.get('hist213-sound', true), audio; const paintSound = () => { $('sound').setAttribute('aria-pressed', on); $('sound').setAttribute('aria-label', on ? 'Sound on' : 'Sound off'); };
  function sound(type) {
    if (!on) return;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {});
      const step = Math.min(24, Math.max(1, streak)) - 1, root = 261.63 * 2 ** ((step + 3 * Math.floor(step / 5)) / 12), five = streak > 0 && streak % 5 === 0;
      const notes = type === 'wrong' ? [180, 125] : (type === 'finish' ? [2, 4, 5, 7, 5, 7] : five ? [0, 1, 2, 4] : [0, 1, 2]).map(n => root * 2 ** (n / 12));
      notes.forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * (type === 'finish' ? .13 : .08); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.08, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .24); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .27); });
    } catch { /* no audio: keep playing */ }
  }

  // ---------- controls
  function names() { const v = $('set').value; $('set').replaceChildren(...[...sets.keys(), ALL].map(i => new Option(`${done.has(i) ? '✓ ' : ''}${nameOf(i)}`, i))); if (v) $('set').value = v; }
  $('set').addEventListener('change', e => choose(+e.target.value)); $('learn').addEventListener('click', () => startLearn()); $('quiz').addEventListener('click', () => startQuiz());
  $('whole').addEventListener('click', () => mode === 'learn' ? startLearn() : goHome()); $('close').addEventListener('click', () => set === ALL ? choose(0) : startLearn());
  $('reveal').addEventListener('click', () => { if (solved || over) return; missed.add(now().id); streak = 0; score(); solve(true); });
  $('sound').addEventListener('click', () => { on = !on; store.set('hist213-sound', on); paintSound(); sound('right'); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && over) $('close').click(); });
  paintSound(); names(); choose(Math.max(0, [...sets.keys()].findIndex(i => !done.has(i)))); goHome(false);
})();
