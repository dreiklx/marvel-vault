/* ============================================================================
   app.js — Lógica de Marvel Vault
   Estado + persistencia (localStorage) + render + interacciones en tiempo real.
   Sin dependencias externas. Módulos por responsabilidad.
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'marvel-vault-v1';
  const ICON = {
    check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#08080b" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    checkOk: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    info: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="7.5" r="0.6" fill="currentColor"/></svg>',
    undo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>'
  };

  /* --------------------------------------------------------------------- */
  /* Estado                                                                */
  /* --------------------------------------------------------------------- */
  const state = {
    progress: {},          // { [itemId]: { done:bool, eps:{ [n]:bool } } }
    badges: {},            // { [universeId]: true }
    universe: 'mcu',
    filter: 'all',
    query: '',
    expanded: new Set(),
    lastAction: null       // { itemId, prev, label }
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        state.progress = d.progress || {};
        state.badges = d.badges || {};
        if (d.universe) state.universe = d.universe;
      }
    } catch (e) { /* almacenamiento no disponible: seguimos en memoria */ }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        progress: state.progress,
        badges: state.badges,
        universe: state.universe
      }));
    } catch (e) { /* ignorar cuota/errores */ }
  }

  /* --------------------------------------------------------------------- */
  /* Helpers de datos                                                      */
  /* --------------------------------------------------------------------- */
  const p = (id) => (state.progress[id] || (state.progress[id] = { done: false, eps: {} }));
  const isMovie = (it) => it.type === 'movie' || it.type === 'special';

  function totalMinutes(it) {
    if (isMovie(it)) return it.runtime || 0;
    return (it.episodes || []).reduce((s, e) => s + (e.runtime || 0), 0);
  }
  function watchedMinutes(it) {
    if (isMovie(it)) return p(it.id).done ? (it.runtime || 0) : 0;
    return (it.episodes || []).reduce((s, e) => s + (p(it.id).eps[e.n] ? (e.runtime || 0) : 0), 0);
  }
  function isDone(it) {
    if (isMovie(it)) return !!p(it.id).done;
    return (it.episodes || []).length > 0 && it.episodes.every((e) => p(it.id).eps[e.n]);
  }
  function isStarted(it) {
    if (isMovie(it)) return !!p(it.id).done;
    return (it.episodes || []).some((e) => p(it.id).eps[e.n]);
  }
  function watchedEpisodes(it) {
    if (isMovie(it)) return 0;
    return (it.episodes || []).filter((e) => p(it.id).eps[e.n]).length;
  }
  function nextUp(uni) {
    return CATALOG[uni].items.find((it) => !isDone(it)) || null;
  }
  function typeLabel(it) {
    return it.type === 'series' ? 'Serie' : it.type === 'special' ? 'Especial' : 'Película';
  }
  function fmt(min) {
    min = Math.round(min);
    const h = Math.floor(min / 60), m = min % 60;
    if (h && m) return `${h} h ${m} min`;
    if (h) return `${h} h`;
    return `${m} min`;
  }
  function fmtShort(min) {
    min = Math.round(min);
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }
  function durationText(it) {
    if (isMovie(it)) return fmt(it.runtime);
    const n = it.episodes.length;
    return `${n} capítulos · ${fmt(totalMinutes(it))}`;
  }

  function universeStats(uni) {
    const items = CATALOG[uni].items;
    let total = 0, watched = 0, doneCount = 0;
    items.forEach((it) => {
      total += totalMinutes(it);
      watched += watchedMinutes(it);
      if (isDone(it)) doneCount++;
    });
    return {
      items: items.length,
      done: doneCount,
      remainingItems: items.length - doneCount,
      totalMin: total,
      watchedMin: watched,
      remainingMin: total - watched,
      pct: total ? Math.round((watched / total) * 100) : 0
    };
  }

  function globalStats() {
    let totalMin = 0, watchedMin = 0, moviesSeen = 0, seriesSeen = 0, epsSeen = 0;
    UNIVERSE_ORDER.forEach((uni) => {
      CATALOG[uni].items.forEach((it) => {
        totalMin += totalMinutes(it);
        watchedMin += watchedMinutes(it);
        if (isMovie(it)) { if (isDone(it)) moviesSeen++; }
        else { if (isDone(it)) seriesSeen++; epsSeen += watchedEpisodes(it); }
      });
    });
    return {
      totalMin, watchedMin, remainingMin: totalMin - watchedMin,
      moviesSeen, seriesSeen, epsSeen,
      pct: totalMin ? Math.round((watchedMin / totalMin) * 100) : 0
    };
  }

  /* --------------------------------------------------------------------- */
  /* DOM refs                                                              */
  /* --------------------------------------------------------------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');

  /* --------------------------------------------------------------------- */
  /* Render: cabecera de universo + hero                                   */
  /* --------------------------------------------------------------------- */
  function posterStyle(it) { return `--g1:${it.theme[0]};--g2:${it.theme[1]}`; }

  function heroHTML() {
    const uni = CATALOG[state.universe];
    const nu = nextUp(state.universe);
    const st = universeStats(state.universe);

    let hero;
    if (!nu) {
      hero = `
        <div class="hero-empty">
          <div class="trophy">🏆</div>
          <div class="big">Cronología completada</div>
          <p style="color:var(--muted);max-width:44ch">Viste las ${st.items} entregas de ${uni.short}. Cambia de universo o reinicia para volver a empezar.</p>
        </div>`;
    } else {
      hero = `
        <div class="hero-poster poster hero-p" style="${posterStyle(nu)}">
          <div class="ord">${String(nu.order).padStart(2, '0')}</div>
          <div class="studio">${nu.studio}</div>
        </div>
        <div class="hero-body">
          <div class="hero-flag"><span class="dot"></span> Tu siguiente contenido</div>
          <h2 class="hero-title">${nu.title}</h2>
          <div class="hero-meta">
            <span class="pill type-${nu.type}">${typeLabel(nu)}</span>
            <span class="pill">${nu.year}</span>
            <span class="pill">${durationText(nu)}</span>
            <span class="pill">${nu.rating}</span>
          </div>
          <p class="hero-synopsis">${nu.synopsis}</p>
          <div class="hero-actions">
            <button class="btn btn-primary" data-complete="${nu.id}">${ICON.check.replace('#08080b','#fff')} Marcar como visto</button>
            <button class="btn btn-ghost" data-scroll="${nu.id}">${ICON.info} Ver detalles</button>
          </div>
        </div>`;
    }
    return `<section class="hero rise" id="hero">${hero}</section>`;
  }

  /* --------------------------------------------------------------------- */
  /* Render: panel de progreso (anillo + reel + tiempos)                   */
  /* --------------------------------------------------------------------- */
  function progressPanelHTML() {
    const uni = CATALOG[state.universe];
    const st = universeStats(state.universe);
    const C = 301.6; // circunferencia r=48
    const offset = C * (1 - st.pct / 100);

    const segs = uni.items.map((it) => {
      const cls = isDone(it) ? 'done' : (isStarted(it) ? 'partial' : '');
      return `<div class="seg ${cls}" title="${it.title}"></div>`;
    }).join('');

    return `
      <div class="panel-grid">
        <div class="glass progress-card rise">
          <div class="progress-top">
            <div class="progress-label">Progreso · ${uni.short}</div>
            <div class="progress-label">${st.done}/${st.items} completadas</div>
          </div>
          <div class="ring-wrap">
            <div class="ring" style="--p:${st.pct}">
              <svg width="108" height="108">
                <circle class="track" cx="54" cy="54" r="48"></circle>
                <circle class="fill" cx="54" cy="54" r="48"
                  stroke-dasharray="${C}" stroke-dashoffset="${offset}"></circle>
              </svg>
              <div class="ring-num"><b>${st.pct}%</b><small>visto</small></div>
            </div>
            <div class="ring-info">
              <div><span class="n">${fmtShort(st.watchedMin)}</span> <span class="l">vistos</span></div>
              <div><span class="n" style="color:var(--gold)">${fmtShort(st.remainingMin)}</span> <span class="l">te faltan</span></div>
              <div><span class="l">${st.remainingItems} entregas restantes de ${st.items}</span></div>
            </div>
          </div>
          <div>
            <div class="reel">${segs}</div>
            <div class="reel-legend"><span>Inicio</span><span>${uni.short} completo</span></div>
          </div>
        </div>

        <div class="glass progress-card rise">
          <div class="progress-label">Tiempo · ${uni.short}</div>
          <div class="time-grid">
            <div class="time-box accent"><div class="k">Restante</div><div class="v">${fmtShort(st.remainingMin)}</div></div>
            <div class="time-box"><div class="k">Completado</div><div class="v">${fmtShort(st.watchedMin)}</div></div>
            <div class="time-box"><div class="k">Duración total</div><div class="v">${fmtShort(st.totalMin)}</div></div>
            <div class="time-box"><div class="k">A 1 h por día</div><div class="v">${Math.ceil(st.remainingMin / 60)} <small>días</small></div></div>
          </div>
        </div>
      </div>`;
  }

  /* --------------------------------------------------------------------- */
  /* Render: estadísticas globales                                         */
  /* --------------------------------------------------------------------- */
  function globalStatsHTML() {
    const g = globalStats();
    const cell = (v, k, red) => `<div class="glass stat"><div class="v ${red ? 'red' : ''}">${v}</div><div class="k">${k}</div></div>`;
    return `
      <div class="stats-strip">
        ${cell(g.pct + '%', 'Progreso global')}
        ${cell(fmtShort(g.watchedMin), 'Tiempo visto')}
        ${cell(fmtShort(g.remainingMin), 'Tiempo restante', true)}
        ${cell(g.moviesSeen, 'Películas vistas')}
        ${cell(g.seriesSeen, 'Series vistas')}
        ${cell(g.epsSeen, 'Capítulos vistos')}
      </div>`;
  }

  /* --------------------------------------------------------------------- */
  /* Render: filtros + grid                                                */
  /* --------------------------------------------------------------------- */
  const FILTERS = [
    ['all', 'Todo'], ['movie', 'Películas'], ['series', 'Series'],
    ['pending', 'Pendientes'], ['done', 'Completadas']
  ];

  function passesFilter(it) {
    switch (state.filter) {
      case 'movie': return isMovie(it);
      case 'series': return it.type === 'series';
      case 'pending': return !isDone(it);
      case 'done': return isDone(it);
      default: return true;
    }
  }
  function passesQuery(it) {
    if (!state.query) return true;
    const q = state.query.toLowerCase();
    return (it.title + ' ' + (it.original || '') + ' ' + it.director + ' ' + it.year)
      .toLowerCase().includes(q);
  }

  function filtersHTML() {
    const chips = FILTERS.map(([k, l]) =>
      `<button class="chip ${state.filter === k ? 'active' : ''}" data-filter="${k}">${l}</button>`
    ).join('');
    const visible = CATALOG[state.universe].items.filter((it) => passesFilter(it) && passesQuery(it)).length;
    return `
      <div class="filters">
        <span class="label">Filtrar</span>
        ${chips}
        <span class="count-note">${visible} en pantalla</span>
      </div>`;
  }

  function episodesHTML(it) {
    const done = watchedEpisodes(it), all = it.episodes.length;
    const rows = it.episodes.map((e) => {
      const on = !!p(it.id).eps[e.n];
      return `
        <div class="ep ${on ? 'on' : ''}" data-ep="${it.id}:${e.n}">
          <div class="box">${ICON.check}</div>
          <span class="n">E${String(e.n).padStart(2, '0')}</span>
          <span class="t">${e.title}</span>
          <span class="len">${e.runtime}m</span>
        </div>`;
    }).join('');
    return `
      <div class="eps">
        <div class="eps-head">
          <span class="h">Episodios · ${done}/${all} vistos</span>
          <button data-toggle-all="${it.id}">${done === all ? 'Desmarcar todos' : 'Marcar todos'}</button>
        </div>
        ${rows}
      </div>`;
  }

  function detailsHTML(it) {
    const rows = [];
    rows.push(['Año', it.year]);
    if (it.inWorld) rows.push(['Cronología', it.inWorld]);
    rows.push([isMovie(it) ? 'Duración' : 'Duración total', durationText(it)]);
    if (!isMovie(it)) rows.push(['Por episodio', `≈ ${Math.round(totalMinutes(it) / it.episodes.length)} min`]);
    rows.push(['Dirección', it.director]);
    rows.push(['Estudio', it.studio]);
    rows.push(['Género', it.genre]);

    const meta = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    const chars = it.characters
      ? `<div><div class="eps-head"><span class="h">Personajes</span></div><div class="chip-row">${it.characters.map((c) => `<span class="tag">${c}</span>`).join('')}</div></div>`
      : '';
    const eps = it.type === 'series' ? episodesHTML(it) : '';

    return `
      <div class="details-inner"><div class="details-pad">
        <p class="syn">${it.synopsis}</p>
        <dl class="meta-list">${meta}</dl>
        <div><div class="eps-head"><span class="h">Dónde encaja</span></div><p class="syn" style="margin-top:4px">${it.placement}</p></div>
        ${chars}
        ${eps}
      </div></div>`;
  }

  function cardHTML(it) {
    const done = isDone(it);
    const expanded = state.expanded.has(it.id);
    const statusHTML = done
      ? `<span class="status done"><span class="s-dot"></span>Completada</span>`
      : (it.type === 'series' && isStarted(it)
        ? `<span class="status pending"><span class="s-dot"></span>${watchedEpisodes(it)}/${it.episodes.length} vistos</span>`
        : `<span class="status pending"><span class="s-dot"></span>Pendiente</span>`);

    const mainBtn = done
      ? `<button class="mini-btn undo" data-uncomplete="${it.id}">${ICON.undo} Marcar pendiente</button>`
      : `<button class="mini-btn primary" data-complete="${it.id}">${ICON.check.replace('#08080b','#fff')} Visto</button>`;

    return `
      <article class="card ${done ? 'done' : ''} ${expanded ? 'expanded' : ''}" data-card="${it.id}">
        <div class="poster" style="${posterStyle(it)}">
          <div class="ord">${String(it.order).padStart(2, '0')}</div>
          <div class="studio">${it.studio.split('·')[0].trim()}</div>
          <div class="ptitle">${it.title}</div>
        </div>
        <div class="card-body">
          <div class="card-row">
            <span class="pill type-${it.type}">${typeLabel(it)}</span>
            <span class="dur">${it.year} · ${durationText(it)}</span>
          </div>
          <h3 class="card-title">${it.title}</h3>
          ${statusHTML}
          <div class="card-actions">
            ${mainBtn}
            <button class="mini-btn expander" data-expand="${it.id}" aria-label="Ver detalles">${ICON.info}</button>
          </div>
        </div>
        <div class="details">${detailsHTML(it)}</div>
      </article>`;
  }

  function gridHTML() {
    const items = CATALOG[state.universe].items.filter((it) => passesFilter(it) && passesQuery(it));
    if (!items.length) {
      return `<div class="grid"><div class="empty">
        <div class="e-title">Sin resultados</div>
        <p>Ningún título coincide con “${state.query || state.filter}”.</p>
        <button class="btn" data-clear>Limpiar filtros</button>
      </div></div>`;
    }
    return `<div class="grid">${items.map(cardHTML).join('')}</div>`;
  }

  /* --------------------------------------------------------------------- */
  /* Render principal                                                      */
  /* --------------------------------------------------------------------- */
  function render() {
    const uni = CATALOG[state.universe];
    app.innerHTML = `
      <div class="wrap">
        <header class="uni-head">
          <div class="eyebrow">Cronología ${uni.short} · guía de visionado</div>
          <h1 class="uni-title">${uni.name}</h1>
          <p class="uni-sub">${uni.tagline}</p>
        </header>
        ${heroHTML()}
        ${progressPanelHTML()}
        ${globalStatsHTML()}
        ${filtersHTML()}
        ${gridHTML()}
        <footer class="foot">
          <span>Marvel Vault · guarda tu progreso automáticamente en este dispositivo.</span>
          <span>Atajos: <span class="kbd">/</span> buscar · <span class="kbd">1</span>/<span class="kbd">2</span> universo</span>
        </footer>
      </div>`;
    syncTabs();
  }

  // Actualiza solo las zonas dinámicas sin reconstruir el grid completo.
  function refreshDynamic() {
    const wrap = $('.wrap');
    if (!wrap) return render();
    // Hero
    $('#hero').outerHTML = heroHTML();
    // Panel de progreso
    $('.panel-grid').outerHTML = progressPanelHTML();
    // Stats globales
    $('.stats-strip').outerHTML = globalStatsHTML();
    // Filtros (para el contador)
    $('.filters').outerHTML = filtersHTML();
    syncTabs();
  }

  function syncTabs() {
    document.querySelectorAll('.tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === state.universe);
    });
  }

  /* --------------------------------------------------------------------- */
  /* Acciones                                                              */
  /* --------------------------------------------------------------------- */
  function snapshot(id) { return JSON.parse(JSON.stringify(p(id))); }

  function completeItem(it, origin) {
    const prev = snapshot(it.id);
    const pr = p(it.id);
    if (isMovie(it)) pr.done = true;
    else it.episodes.forEach((e) => { pr.eps[e.n] = true; });
    state.lastAction = { itemId: it.id, prev, label: it.title };
    save();
    burstAt(origin);
    render();
    toast('Marcado como visto', it.title, true);
    checkBadges();
  }

  function uncompleteItem(it) {
    const prev = snapshot(it.id);
    const pr = p(it.id);
    pr.done = false; pr.eps = {};
    state.lastAction = { itemId: it.id, prev, label: it.title };
    save();
    render();
    toast('Marcado como pendiente', it.title, true);
  }

  function toggleEpisode(id, n, origin) {
    const it = findItem(id);
    const prev = snapshot(id);
    const pr = p(id);
    pr.eps[n] = !pr.eps[n];
    state.lastAction = { itemId: id, prev, label: it.title };
    save();
    if (pr.eps[n]) burstAt(origin);
    // actualizar solo esta card + zonas dinámicas
    updateCard(id);
    refreshDynamic();
    if (isDone(it)) { toast('Serie completada', it.title, true); checkBadges(); }
  }

  function toggleAllEpisodes(id) {
    const it = findItem(id);
    const prev = snapshot(id);
    const pr = p(id);
    const allOn = it.episodes.every((e) => pr.eps[e.n]);
    it.episodes.forEach((e) => { pr.eps[e.n] = !allOn; });
    state.lastAction = { itemId: id, prev, label: it.title };
    save();
    updateCard(id);
    refreshDynamic();
    toast(allOn ? 'Episodios desmarcados' : 'Serie completada', it.title, true);
    if (!allOn) checkBadges();
  }

  function undo() {
    const a = state.lastAction;
    if (!a) return;
    state.progress[a.itemId] = a.prev;
    state.lastAction = null;
    save();
    render();
    toast('Cambio deshecho', a.label, false);
  }

  function findItem(id) {
    for (const uni of UNIVERSE_ORDER) {
      const f = CATALOG[uni].items.find((x) => x.id === id);
      if (f) return f;
    }
    return null;
  }

  // Reemplaza el HTML de una sola card (mantiene expandido)
  function updateCard(id) {
    const el = document.querySelector(`[data-card="${id}"]`);
    if (!el) return;
    const it = findItem(id);
    const tmp = document.createElement('div');
    tmp.innerHTML = cardHTML(it);
    el.replaceWith(tmp.firstElementChild);
  }

  /* --------------------------------------------------------------------- */
  /* Badges                                                                */
  /* --------------------------------------------------------------------- */
  function checkBadges() {
    UNIVERSE_ORDER.forEach((uni) => {
      const st = universeStats(uni);
      if (st.pct === 100 && !state.badges[uni]) {
        state.badges[uni] = true;
        save();
        badgeToast(CATALOG[uni]);
      }
    });
  }

  /* --------------------------------------------------------------------- */
  /* Efectos: toast, undo, burst                                           */
  /* --------------------------------------------------------------------- */
  let toastTimer = null;
  function toast(title, sub, withUndo) {
    const zone = $('#toasts');
    zone.innerHTML = '';
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `
      <div class="t-icon">${ICON.checkOk}</div>
      <div class="t-body"><div class="t-title">${title}</div><div class="t-sub">${sub}</div></div>
      ${withUndo ? `<button class="t-undo" id="undoBtn">Deshacer</button>` : ''}`;
    zone.appendChild(t);
    if (withUndo) $('#undoBtn').addEventListener('click', () => { undo(); dismiss(t); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dismiss(t), 5000);
  }
  function dismiss(t) { t.classList.add('out'); setTimeout(() => t.remove(), 350); }

  function badgeToast(uni) {
    const zone = $('#toasts');
    const t = document.createElement('div');
    t.className = 'toast badge-toast';
    t.innerHTML = `<div class="b-emoji">🏅</div>
      <div class="t-title">¡Saga ${uni.short} completada!</div>
      <div class="t-sub">Viste todo el ${uni.name}. Insignia desbloqueada.</div>`;
    zone.appendChild(t);
    setTimeout(() => dismiss(t), 6000);
  }

  function burstAt(origin) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let x = window.innerWidth / 2, y = window.innerHeight / 2;
    if (origin && origin.getBoundingClientRect) {
      const r = origin.getBoundingClientRect();
      x = r.left + r.width / 2; y = r.top + r.height / 2;
    }
    const colors = ['#e62429', '#e5b567', '#ffffff', '#46d19e'];
    const host = document.createElement('div');
    host.className = 'burst';
    host.style.left = x + 'px'; host.style.top = y + 'px';
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('i');
      const ang = (Math.PI * 2 * i) / 14 + Math.random();
      const dist = 40 + Math.random() * 60;
      s.style.background = colors[i % colors.length];
      s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
      s.style.setProperty('--r', (Math.random() * 360) + 'deg');
      host.appendChild(s);
    }
    document.body.appendChild(host);
    setTimeout(() => host.remove(), 900);
  }

  /* --------------------------------------------------------------------- */
  /* Exportar / Importar / Reiniciar                                       */
  /* --------------------------------------------------------------------- */
  function exportJSON() {
    const data = { app: 'marvel-vault', version: 1, exportedAt: new Date().toISOString(), progress: state.progress, badges: state.badges };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marvel-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Progreso exportado', 'Se descargó tu respaldo .json', false);
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(reader.result);
        if (!d.progress) throw new Error('formato');
        state.progress = d.progress;
        state.badges = d.badges || {};
        save(); render();
        toast('Progreso importado', 'Tu avance se restauró correctamente', false);
      } catch (e) {
        toast('No se pudo importar', 'El archivo no tiene un formato válido', false);
      }
    };
    reader.readAsText(file);
  }

  function resetAll() {
    if (!confirm('¿Borrar todo tu progreso? Esta acción no se puede deshacer.')) return;
    state.progress = {}; state.badges = {}; state.lastAction = null;
    save(); render();
    toast('Progreso reiniciado', 'Empiezas desde cero', false);
  }

  /* --------------------------------------------------------------------- */
  /* Eventos (delegación)                                                  */
  /* --------------------------------------------------------------------- */
  function bind() {
    // Tabs
    document.querySelectorAll('.tab').forEach((t) =>
      t.addEventListener('click', () => setUniverse(t.dataset.tab)));

    // Buscador
    const search = $('#search');
    search.addEventListener('input', (e) => {
      state.query = e.target.value.trim();
      $('.filters').outerHTML = filtersHTML();
      $('.grid').outerHTML = gridHTML();
    });

    // Menú export/import
    const menuBtn = $('#menuBtn'), menu = $('#menu');
    menuBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.classList.toggle('open'); });
    document.addEventListener('click', () => menu.classList.remove('open'));
    $('#exportBtn').addEventListener('click', exportJSON);
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (e) => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ''; });
    $('#resetBtn').addEventListener('click', resetAll);

    // Delegación en el contenedor de la app
    app.addEventListener('click', (e) => {
      const t = e.target.closest('[data-complete],[data-uncomplete],[data-expand],[data-filter],[data-ep],[data-toggle-all],[data-scroll],[data-clear]');
      if (!t) return;

      if (t.dataset.complete) { const it = findItem(t.dataset.complete); completeItem(it, t); return; }
      if (t.dataset.uncomplete) { const it = findItem(t.dataset.uncomplete); uncompleteItem(it); return; }
      if (t.dataset.expand) { toggleExpand(t.dataset.expand); return; }
      if (t.dataset.filter) { setFilter(t.dataset.filter); return; }
      if (t.dataset.ep) { const [id, n] = t.dataset.ep.split(':'); toggleEpisode(id, +n, t); return; }
      if (t.dataset.toggleAll) { toggleAllEpisodes(t.dataset.toggleAll); return; }
      if (t.dataset.scroll) { openAndScroll(t.dataset.scroll); return; }
      if (t.hasAttribute('data-clear')) { state.query = ''; state.filter = 'all'; search.value = ''; render(); return; }
    });

    // Atajos de teclado
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.key === '/') { e.preventDefault(); search.focus(); }
      if (e.key === '1') setUniverse('mcu');
      if (e.key === '2') setUniverse('xmen');
    });
  }

  function setUniverse(uni) {
    if (state.universe === uni) return;
    state.universe = uni; state.filter = 'all'; state.query = '';
    const s = $('#search'); if (s) s.value = '';
    save(); render();
  }
  function setFilter(f) {
    state.filter = f;
    $('.filters').outerHTML = filtersHTML();
    $('.grid').outerHTML = gridHTML();
  }
  function toggleExpand(id) {
    if (state.expanded.has(id)) state.expanded.delete(id); else state.expanded.add(id);
    const el = document.querySelector(`[data-card="${id}"]`);
    if (el) el.classList.toggle('expanded', state.expanded.has(id));
  }
  function openAndScroll(id) {
    state.expanded.add(id);
    render();
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-card="${id}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* --------------------------------------------------------------------- */
  /* Init                                                                  */
  /* --------------------------------------------------------------------- */
  load();
  render();
  bind();
})();
