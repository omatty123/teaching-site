(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GreatLakesState = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const HISTORY_KEY = 'great-lakes-map-history-v1';
  const HISTORY_VERSION = 1;
  const kinds = new Set(['area', 'water', 'cut', 'port']);
  function placeKey(item) {
    return `${item.kind}:${String(item.name).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')}`;
  }
  function countLabels(items) {
    const count = items.length;
    return {count, places: `${count} ${count === 1 ? 'place' : 'places'}`, restart: `Play all ${count}`};
  }
  function crowdedIds(points, markerSize = 28, gap = 3) {
    const crowded = new Set(), separation = markerSize + gap;
    for (let a = 0; a < points.length; a++) {
      for (let b = a + 1; b < points.length; b++) {
        if (Math.abs(points[a].x - points[b].x) < separation && Math.abs(points[a].y - points[b].y) < separation) {
          crowded.add(points[a].id); crowded.add(points[b].id);
        }
      }
    }
    return crowded;
  }
  // Pack actual text rectangles near their source, preserving coordinates and
  // using leaders for displaced names. Try both geographic orders to avoid
  // trapping the final labels in a crowded phone viewport.
  function layoutLearningLabels(points,{bounds,obstacles=[],gap=4}) {
    const active=points.filter(p=>p.x>=0&&p.x<=bounds.right+8&&p.y>=0&&p.y<=bounds.bottom+24);
    const rect=p=>({left:p.x-p.width/2,right:p.x+p.width/2,top:p.y-p.height/2,bottom:p.y+p.height/2});
    const overlap=(a,b)=>a.left<b.right+gap-1e-7&&a.right>b.left-gap+1e-7&&a.top<b.bottom+gap-1e-7&&a.bottom>b.top-gap+1e-7;
    let best=null;
    const ordered=active.slice().sort((a,b)=>a.y-b.y||a.x-b.x);
    for(const order of [ordered,ordered.slice().reverse(),active.slice().sort((a,b)=>b.width*b.height-a.width*a.height)]){
      const placed=[],blocked=obstacles.slice();let cost=0;
      for(const source of order){
        const w=source.width/2,h=source.height/2;
        const target={x:source.x+(source.labelOffset?.x||0),y:source.y+(source.labelOffset?.y||0)};
        const xs=[Math.max(bounds.left+w,Math.min(bounds.right-w,target.x)),bounds.left+w,bounds.right-w];
        const ys=[Math.max(bounds.top+h,Math.min(bounds.bottom-h,target.y)),bounds.top+h,bounds.bottom-h];
        for(const box of blocked){xs.push(box.left-gap-w,box.right+gap+w);ys.push(box.top-gap-h,box.bottom+gap+h);}
        let candidate=null,distance=Infinity;
        for(const x of new Set(xs))for(const y of new Set(ys)){
          if(x-w<bounds.left||x+w>bounds.right||y-h<bounds.top||y+h>bounds.bottom)continue;
          const d=(x-target.x)**2+(y-target.y)**2;
          if(d>=distance)continue;
          const point={...source,x,y};if(blocked.some(b=>overlap(rect(point),b)))continue;
          candidate=point;distance=d;
        }
        if(!candidate)break;
        placed.push({...candidate,dx:candidate.x-source.x,dy:candidate.y-source.y});blocked.push(rect(candidate));cost+=distance;
      }
      if(!best||placed.length>best.placed.length||placed.length===best.placed.length&&cost<best.cost)best={placed,cost};
    }
    // A narrow All places overview may need tighter gaps, never overlapping names.
    if(best&&best.placed.length<active.length&&gap>2)return layoutLearningLabels(points,{bounds,obstacles,gap:2});
    const byId=new Map(best?.placed.map(p=>[p.id,p])||[]);
    return points.map(p=>byId.get(p.id)||{...p,dx:0,dy:0});
  }
  function layoutMarkerButtons(points, {targetSize = 28, collisionSize = targetSize, gap = 4, faceSize = Math.min(targetSize, 28), bounds, obstacles = []} = {}) {
    const half = targetSize / 2, separation = collisionSize + gap, faceHalf = Math.min(faceSize, targetSize) / 2;
    const result = points.map(point => ({id: point.id, x: point.x, y: point.y, dx: 0, dy: 0}));
    if (!(targetSize > 0) || !(collisionSize > 0) || !(gap >= 0)) return result;
    const geographicOrder = (a, b) => a.x - b.x || a.y - b.y || String(a.id).localeCompare(String(b.id));
    const active = points.map((point, index) => ({...point, index, priority: Number.isFinite(point.priority) ? point.priority : 0}))
      .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y) && (!bounds || point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom))
      .sort(geographicOrder);
    const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const overlaps = (a, b) => Math.abs(a.x - b.x) < separation - 1e-7 && Math.abs(a.y - b.y) < separation - 1e-7;
    const forbidden = obstacles.map(rect => ({left: rect.left - half - gap, right: rect.right + half + gap, top: rect.top - half - gap, bottom: rect.bottom + half + gap}));
    const clear = point => (!bounds || point.x >= bounds.left + half - 1e-7 && point.x <= bounds.right - half + 1e-7 && point.y >= bounds.top + half - 1e-7 && point.y <= bounds.bottom - half + 1e-7)
      && !forbidden.some(rect => point.x > rect.left + 1e-7 && point.x < rect.right - 1e-7 && point.y > rect.top + 1e-7 && point.y < rect.bottom - 1e-7);
    const groups = [], remaining = new Set(active);
    while (remaining.size) {
      const group = [remaining.values().next().value]; remaining.delete(group[0]);
      for (let i = 0; i < group.length; i++) for (const point of remaining) if (overlaps(group[i], point)) {group.push(point); remaining.delete(point);}
      groups.push(group.sort(geographicOrder));
    }
    // Preserve the largest compatible set of actual source positions. A small
    // exact search also considers priority; large inputs have a bounded fallback.
    function chooseAnchors(eligible) {
      const neighbors = eligible.map(point => eligible.filter(other => other !== point && overlaps(point, other)));
      let best = [], bestPriority = -Infinity, visits = 0;
      function consider(selected) {
        const ordered = selected.slice().sort(geographicOrder), priority = ordered.reduce((sum, point) => sum + point.priority, 0);
        const firstDifference = ordered.findIndex((point, i) => point !== best[i]);
        if (ordered.length > best.length || ordered.length === best.length && (priority > bestPriority || priority === bestPriority && firstDifference >= 0 && geographicOrder(ordered[firstDifference], best[firstDifference]) < 0)) {
          best = ordered; bestPriority = priority;
        }
      }
      for (const order of [eligible, eligible.slice().sort((a, b) => neighbors[eligible.indexOf(a)].length - neighbors[eligible.indexOf(b)].length || b.priority - a.priority || geographicOrder(a, b)), eligible.slice().reverse()]) {
        const chosen = []; for (const point of order) if (!chosen.some(other => overlaps(point, other))) chosen.push(point); consider(chosen);
      }
      function search(candidates, selected) {
        if (++visits > 50000 || selected.length + candidates.length < best.length) return;
        if (!candidates.length) {consider(selected); return;}
        const point = candidates.reduce((bestPoint, candidate) => candidates.filter(other => overlaps(candidate, other)).length > candidates.filter(other => overlaps(bestPoint, other)).length ? candidate : bestPoint);
        const rest = candidates.filter(other => other !== point);
        search(rest.filter(other => !overlaps(point, other)), [...selected, point]);
        search(rest, selected);
      }
      if (eligible.length <= 28) search(eligible, []);
      return best;
    }
    function keepAnchors(group) {
      const eligible = group.filter(clear), requested = chooseAnchors(eligible.filter(point => point.keepAtSource === true));
      return [...requested, ...chooseAnchors(eligible.filter(point => !requested.some(other => point === other || overlaps(point, other))))];
    }
    const locked = groups.flatMap(keepAnchors), lockedSet = new Set(locked), movable = active.filter(point => !lockedSet.has(point));
    if (!movable.length) return result;
    function preferredTarget(anchor) {
      const direction = anchor.preferredDirection, length = direction && Math.hypot(direction.x, direction.y);
      return Number.isFinite(length) && length > 0 ? {x: anchor.x + direction.x / length * separation, y: anchor.y + direction.y / length * separation} : anchor;
    }
    function behindFace(a, b, center) {
      let enter = 0, leave = 1;
      for (const axis of ['x', 'y']) {
        const delta = b[axis] - a[axis];
        if (Math.abs(delta) < 1e-7) {if (Math.abs(a[axis] - center[axis]) >= faceHalf) return false;}
        else {
          const from = (center[axis] - faceHalf - a[axis]) / delta, to = (center[axis] + faceHalf - a[axis]) / delta;
          enter = Math.max(enter, Math.min(from, to)); leave = Math.min(leave, Math.max(from, to));
          if (leave <= enter) return false;
        }
      }
      // A neighboring anchored face can cover the true origin. That alone must
      // never force the anchored button away from its geographic position.
      return distanceSquared(a, b) > 1 && enter > 1e-7 && leave > enter && enter < 1;
    }
    const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < -1e-7 && side(c, d, a) * side(c, d, b) < -1e-7;
    const obstructionCount = (anchor, point, placed) => placed.reduce((count, other) => count + Number(behindFace(anchor, point, other)) + Number(behindFace(other.anchor || other, other, point)) + Number(crosses(anchor, point, other.anchor || other, other)), 0);
    function nearest(anchor, placed) {
      // The nearest point outside axis-aligned forbidden rectangles is on an
      // anchor axis or rectangle boundary; no common lattice is needed.
      // A direction preference aims one face spacing from the source, and
      // only applies to labels that could not keep an exact source position.
      const target = preferredTarget(anchor), xs = [anchor.x, target.x], ys = [anchor.y, target.y];
      if (bounds) {xs.push(bounds.left + half, bounds.right - half); ys.push(bounds.top + half, bounds.bottom - half);}
      for (const rect of forbidden) {xs.push(rect.left, rect.right); ys.push(rect.top, rect.bottom);}
      for (const point of placed) {xs.push(point.x - separation, point.x + separation); ys.push(point.y - separation, point.y + separation);}
      let best = null, bestDistance = Infinity, bestObstructions = Infinity;
      for (const x of new Set(xs)) for (const y of new Set(ys)) {
        const point = {x, y}, distance = distanceSquared(target, point);
        if (distance > bestDistance + 1e-7 || !clear(point) || placed.some(other => overlaps(point, other))) continue;
        const obstructions = obstructionCount(anchor, point, placed);
        if (distance < bestDistance - 1e-7 || obstructions < bestObstructions || obstructions === bestObstructions && (!best || geographicOrder(point, best) < 0)) {
          best = point; bestDistance = distance; bestObstructions = obstructions;
        }
      }
      return best;
    }
    const initialDistance = new Map(movable.map(anchor => {const point = nearest(anchor, locked); return [anchor, point ? distanceSquared(anchor, point) : Infinity];}));
    const constrainedFirst = movable.slice().sort((a, b) => initialDistance.get(b) - initialDistance.get(a) || geographicOrder(a, b));
    const orders = [constrainedFirst, movable, movable.slice().reverse()];
    let best = null;
    function layoutCost(placed) {
      const moved = placed.filter(point => point.anchor), distances = moved.map(point => distanceSquared(point.anchor, point));
      const preferenceCost = moved.reduce((sum, point) => {const target = preferredTarget(point.anchor); return sum + (target === point.anchor ? 0 : distanceSquared(target, point));}, 0);
      return [preferenceCost, Math.max(0, ...distances), distances.reduce((sum, distance) => sum + distance, 0), moved.reduce((sum, point) => sum + obstructionCount(point.anchor, point, placed.filter(other => other !== point)), 0)];
    }
    const better = (a, b) => !b || a.some((value, i) => Math.abs(value - b[i]) > 1e-7 && a.slice(0, i).every((previous, j) => Math.abs(previous - b[j]) <= 1e-7) && value < b[i]);
    for (const order of orders) {
      const placed = locked.slice(); let failed = false;
      for (const anchor of order) {
        const point = nearest(anchor, placed);
        if (!point) {failed = true; break;}
        placed.push({...point, anchor});
      }
      if (failed) continue;
      // Swapping only displaced labels can shorten or untangle their leaders;
      // all reserved geographic anchors and occupied target boxes stay fixed.
      let cost = layoutCost(placed);
      for (let pass = 0; pass < 2; pass++) for (let a = locked.length; a < placed.length; a++) for (let b = a + 1; b < placed.length; b++) {
        [placed[a].anchor, placed[b].anchor] = [placed[b].anchor, placed[a].anchor];
        const candidate = layoutCost(placed);
        if (better(candidate, cost)) cost = candidate;
        else [placed[a].anchor, placed[b].anchor] = [placed[b].anchor, placed[a].anchor];
      }
      if (!best || better(cost, best.cost)) best = {placed, cost};
    }
    // An impossible viewport retains the original positions, including any
    // offscreen sources, rather than inventing positions beyond the map.
    if (!best) return result;
    for (const point of best.placed) if (point.anchor) {
      const anchor = point.anchor;
      result[anchor.index] = {id: anchor.id, x: point.x, y: point.y, dx: point.x - anchor.x, dy: point.y - anchor.y};
    }
    return result;
  }
  function resolveMarkerTarget(points, pointer, {faceSize = 28, targetSize = 44} = {}) {
    if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y) || !(faceSize > 0) || !(targetSize > 0)) return null;
    const faceHalf = faceSize / 2, targetHalf = Math.max(faceSize, targetSize) / 2;
    let best = null, bestFace = false, bestDistance = Infinity;
    for (const point of points) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      const dx = Math.abs(pointer.x - point.x), dy = Math.abs(pointer.y - point.y);
      if (dx > targetHalf || dy > targetHalf) continue;
      const face = dx <= faceHalf && dy <= faceHalf, distance = dx * dx + dy * dy;
      const before = !best || point.x < best.x || point.x === best.x && (point.y < best.y || point.y === best.y && String(point.id).localeCompare(String(best.id)) < 0);
      if (!best || face && !bestFace || face === bestFace && (distance < bestDistance || distance === bestDistance && before)) {
        best = point; bestFace = face; bestDistance = distance;
      }
    }
    return best ? best.id : null;
  }
  function createQuestion() {
    return {wrongIds: new Set(), missRecorded: false, outcomeRecorded: false, resolved: false};
  }
  function registerWrong(question, id) {
    if (question.resolved || question.wrongIds.has(id)) return false;
    question.wrongIds.add(id);
    return true;
  }
  function disabledGuessIds(question, mode) { return mode === 'play' ? question.wrongIds : new Set(); }
  function scoreForWrongCount(count, policy = 'zero-after-two') {
    if (count === 0) return 100;
    return policy === 'zero-after-two' && count >= 2 ? 0 : 50;
  }
  function freshHistory() { return {version: HISTORY_VERSION, places: Object.create(null)}; }
  function parseHistory(raw) {
    if (raw === null || raw === undefined) return freshHistory();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== HISTORY_VERSION || !parsed.places || typeof parsed.places !== 'object' || Array.isArray(parsed.places)) throw new Error('Invalid history');
    const clean = freshHistory();
    for (const [key, value] of Object.entries(parsed.places)) {
      const split = key.indexOf(':');
      if (!kinds.has(key.slice(0, split)) || !key.slice(split + 1).trim()) throw new Error('Invalid place key');
      if (!value || !Number.isSafeInteger(value.misses) || value.misses < 0 || !Number.isSafeInteger(value.successes) || value.successes < 0 || !Number.isFinite(value.lastPlayed) || value.lastPlayed < 0) throw new Error('Invalid history entry');
      clean.places[key] = {misses: value.misses, successes: value.successes, lastPlayed: value.lastPlayed};
    }
    return clean;
  }
  function createHistoryStore(storage) {
    let data = freshHistory(), persistent = Boolean(storage), recovered = false, clearFailed = false;
    try {
      const raw = storage ? storage.getItem(HISTORY_KEY) : null;
      try { data = parseHistory(raw); } catch (_) { recovered = true; }
    } catch (_) { persistent = false; }
    function persist() {
      if (!persistent) return;
      try { storage.setItem(HISTORY_KEY, JSON.stringify(data)); recovered = false; }
      catch (_) { persistent = false; }
    }
    return {
      get persistent() { return persistent; },
      get recovered() { return recovered; },
      get clearFailed() { return clearFailed; },
      get entries() { return data.places; },
      record(item, outcome, now = Date.now()) {
        const key = placeKey(item), entry = data.places[key] || {misses: 0, successes: 0, lastPlayed: 0};
        if (outcome === 'miss') entry.misses++;
        else if (outcome === 'success') entry.successes++;
        else return;
        entry.lastPlayed = now;
        data.places[key] = entry;
        persist();
      },
      clear() {
        data = freshHistory(); recovered = false; clearFailed = false;
        // A quota/write failure can leave an older record behind. Deletion must
        // still be attempted, and remain retryable if the browser denies it.
        if (storage) {
          try { storage.removeItem(HISTORY_KEY); }
          catch (_) { persistent = false; clearFailed = true; }
        }
      },
      practiceIds(items) {
        return items.filter(item => (data.places[placeKey(item)]?.misses || 0) > 0)
          .sort((a, b) => data.places[placeKey(b)].misses - data.places[placeKey(a)].misses || data.places[placeKey(a)].lastPlayed - data.places[placeKey(b)].lastPlayed || placeKey(a).localeCompare(placeKey(b)))
          .map(item => item.id);
      }
    };
  }
  function recordMissOnce(question, history, item) {
    if (question.missRecorded) return false;
    question.missRecorded = true;
    history.record(item, 'miss');
    return true;
  }
  function recordSuccessOnce(question, history, item) {
    if (question.outcomeRecorded) return false;
    question.outcomeRecorded = true;
    history.record(item, 'success');
    return true;
  }
  function createTileState(isOffline = false) {
    const failed = new Set(), pending = new Set(), loaded = new Set(), active = new Set();
    let offline = isOffline, hasLoaded = false;
    return {
      failed, pending, loaded,
      event(type, key) {
        if (type === 'offline') offline = true;
        else if (type === 'online') offline = false;
        else if (type === 'start') { active.add(key); pending.add(key); }
        else if (type === 'load' && active.has(key)) { pending.delete(key); failed.delete(key); loaded.add(key); hasLoaded = true; }
        else if (type === 'error' && active.has(key)) { pending.delete(key); loaded.delete(key); failed.add(key); }
        else if (type === 'unload') { active.delete(key); pending.delete(key); loaded.delete(key); failed.delete(key); }
        else if (type === 'retry') { active.clear(); pending.clear(); failed.clear(); loaded.clear(); hasLoaded = false; }
      },
      status() {
        if (offline) return 'offline';
        if (failed.size) return 'error';
        if (!hasLoaded || (pending.size && !loaded.size)) return 'loading';
        return 'ready';
      }
    };
  }
  return {HISTORY_KEY, HISTORY_VERSION, placeKey, countLabels, crowdedIds, layoutLearningLabels, layoutMarkerButtons, resolveMarkerTarget, createQuestion, registerWrong, disabledGuessIds, scoreForWrongCount, parseHistory, createHistoryStore, recordMissOnce, recordSuccessOnce, createTileState};
});
