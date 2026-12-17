/* =====================================================================
 * ATALAYA GANADERA — © 2026 Arnoldo González Torres. Todos los derechos reservados.
 * Prohibida su copia, modificación o distribución sin autorización escrita del autor.
 * ---------------------------------------------------------------------
 * App del campo — INAMBÚ / Las Ruinas
 * Funciona sin señal: guarda en el celular una copia de los potreros, lotes,
 * caravanas y el mapa; lo que se carga queda "pendiente" y se sube solo a la
 * planilla cuando vuelve la señal (Campo.gs en el Apps Script de cada campo).
 * ===================================================================== */
'use strict';

const PRESETS = {
  INAMBU: { nombre: 'INAMBÚ', url: 'https://script.google.com/macros/s/AKfycbymyyM7tvZgYK31YSeMQBg7gCKNhxWHIkDeMe7YB4A4tbUMAO-xgkXPw6b9bFA_JoiJ/exec' },
  RUINAS: { nombre: 'Las Ruinas', url: 'https://script.google.com/macros/s/AKfycbyTQXQKavY6rdwOb3i4ksOukC5MIkmdyhOwAMNNSn0t7dPEisr2SXq9iETtx4ADfClRbg/exec' },
  OTRO: { nombre: '', url: '' }
};
const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

/* ---------------------------- utilidades ---------------------------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = (n, d = 0) => (n == null || n === '' || !isFinite(n)) ? '—' : Number(n).toLocaleString('es-UY', { maximumFractionDigits: d, minimumFractionDigits: 0 });
function hoyISO() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function fechaUY(iso) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || ''); }
function uid() { return 'C' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function toast(t, ms = 3500) { const el = $('toast'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('oculto'), ms); }
function msg(id, t, cls) { const el = $(id); el.textContent = t || ''; el.className = 'msg' + (cls ? ' ' + cls : ''); }

/* ----------------------- guardado en el celular ---------------------- */
const DB = (() => {
  let p;
  function db() {
    return p || (p = new Promise((res, rej) => {
      const r = indexedDB.open('campo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  }
  async function get(k) {
    const d = await db();
    return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  }
  async function set(k, v) {
    const d = await db();
    return new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  }
  return { get, set };
})();

/* ------------------------------ estado ------------------------------ */
const S = {
  campos: [], campoId: '', datos: null, cola: [],
  vista: null,          // datos + lo pendiente ya aplicado
  map: null, capa: null, gps: null, subiendo: false, bajando: false
};

function leerCampos() {
  try { S.campos = JSON.parse(localStorage.getItem('campos') || '[]'); } catch (e) { S.campos = []; }
  S.campoId = localStorage.getItem('campoActual') || (S.campos[0] && S.campos[0].id) || '';
}
function guardarCampos() {
  localStorage.setItem('campos', JSON.stringify(S.campos));
  localStorage.setItem('campoActual', S.campoId);
}
const campo = () => S.campos.find((c) => c.id === S.campoId) || null;
async function guardarCola() { await DB.set('cola:' + S.campoId, S.cola); }

/* ------------------------- conexión planilla ------------------------- */
async function api(c, body, ms = 90000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(c.url, {
      method: 'POST', redirect: 'follow', signal: ctl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ clave: c.clave }, body))
    });
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('La planilla no respondió bien (¿falta Campo.gs o la versión nueva?).'); }
    if (!j.ok) throw new Error(j.error || 'Error de la planilla.');
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Tardó demasiado. Probá de nuevo con mejor señal.');
    throw e;
  } finally { clearTimeout(t); }
}

/* --------------------- vista = datos + pendientes --------------------- */
function nombrePot(id) {
  const v = S.vista;
  const p = v && v.potIdx[id];
  if (p) return p['Nombre definitivo'] || p['Nombre original'] || id;
  const f = v && v.featIdx[id];
  return (f && f.properties && f.properties.nombre) || id;
}

function armarVista() {
  const d = S.datos;
  if (!d) { S.vista = null; return; }
  const potIdx = {}; (d.potreros || []).forEach((p) => { potIdx[p.IN_ID] = p; });
  const featIdx = {}; ((d.geo && d.geo.features) || []).forEach((f) => { const id = f.properties && (f.properties.id || f.properties.IN_ID); if (id) featIdx[id] = f; });
  const lotes = (d.lotes || []).map((l) => Object.assign({}, l));
  const libres = {};   // potrero → fecha en que quedó vacío por un movimiento pendiente

  S.cola.filter((it) => it.tipo === 'mover' && !it.error).forEach((it) => {
    const m = it.datos;
    const o = lotes.find((l) => !l._pend && l.Potrero_IN === m.origen && String(l.Lote_ID) === String(m.lote_id) && String(l['Categoría']) === String(m.categoria));
    const cant = num(m.cantidad);
    if (o) {
      o.Cantidad_actual = num(o.Cantidad_actual) - cant;
      if (o.Cantidad_actual <= 0) { lotes.splice(lotes.indexOf(o), 1); }
    }
    lotes.push({
      _pend: true, Potrero_IN: m.destino, Potrero: '', Lote_ID: m.lote_id, Lote: m.lote || m.categoria,
      'Categoría': m.categoria, Especie: (o && o.Especie) || m.especie || '', Propiedad: (o && o.Propiedad) || '',
      Cantidad_actual: cant, Peso_promedio_kg: m.peso !== '' && m.peso != null ? num(m.peso) : (o ? num(o.Peso_promedio_kg) : 0)
    });
    if (!lotes.some((l) => l.Potrero_IN === m.origen)) libres[m.origen] = m.fecha_efectiva;
  });

  const porPot = {};
  lotes.forEach((l) => { (porPot[l.Potrero_IN] = porPot[l.Potrero_IN] || []).push(l); });

  const cerrados = {}; (d.cerrados || []).forEach((id) => { cerrados[id] = true; });
  const cierres = {}; (d.cerradosDetalle || []).forEach((c) => { cierres[c.id] = c; cerrados[c.id] = true; });
  const estado = {};
  const ids = new Set(Object.keys(potIdx).concat(Object.keys(featIdx)));
  ids.forEach((id) => {
    const base = (d.mapa && d.mapa[id]) || {};
    const ls = porPot[id] || [];
    const cant = ls.reduce((s, l) => s + num(l.Cantidad_actual), 0);
    let e;
    if (ls.length) e = { estado: 'OCUPADO', cantidad: cant, dias: null };
    else if (libres[id]) e = { estado: 'LIBRE', dias: Math.max(0, Math.round((new Date(hoyISO()) - new Date(libres[id])) / 86400000)), libre_desde: libres[id] };
    else if (base.estado === 'OCUPADO' || base.grupoOcupado) e = { estado: base.grupoOcupado ? 'OCUPADO' : 'LIBRE', dias: base.grupoOcupado ? null : 0, grupo: !!base.grupoOcupado, cantidad: 0 };
    else e = { estado: base.estado || 'SIN_MOVIMIENTOS', dias: base.dias, libre_desde: base.libre_desde };
    e.cerrado = !!cerrados[id];
    e.cierre = cierres[id] || null;
    e.lotes = ls;
    estado[id] = e;
  });

  S.vista = { potIdx, featIdx, lotes, porPot, estado };
}

/* ------------------------------ colores ------------------------------ */
function colorEstado(e) {
  if (!e) return '#999999';
  if (e.estado === 'OCUPADO') return '#b71c1c';
  if (e.dias == null) return '#999999';
  const d = Math.min(90, Math.max(0, Number(e.dias)));
  const stops = [[0, '#ef5350'], [10, '#ffa726'], [20, '#ffee58'], [30, '#c5e1a5'], [45, '#9ccc65'], [60, '#66bb6a'], [75, '#388e3c'], [90, '#1b5e20']];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (let i = 0; i < stops.length - 1; i++) {
    const [da, ca] = stops[i], [db, cb] = stops[i + 1];
    if (d >= da && d <= db) {
      const t = (d - da) / (db - da), a = rgb(ca), b = rgb(cb);
      return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join('');
    }
  }
  return '#1b5e20';
}
function badgeEstado(e) {
  if (!e) return '';
  let h = '';
  if (e.estado === 'OCUPADO') h = `<span class="badge ocu">${e.grupo ? 'Grupo ocupado' : fmt(e.cantidad) + ' animales'}</span>`;
  else if (e.dias != null) h = `<span class="badge lib">Libre ${fmt(e.dias)} días</span>`;
  else h = '<span class="badge">Sin datos</span>';
  if (e.cerrado) h += ' <span class="badge cer">🔒 Cerrado' + (e.cierre && e.cierre.desde ? ' desde ' + fechaUY(e.cierre.desde).slice(0, 5) : '') + '</span>';
  return h;
}

/* -------------------------------- mapa -------------------------------- */
function iniciarMapa() {
  if (S.map || !window.L) return;
  S.map = L.map('mapa', { zoomControl: true, attributionControl: false });
  L.tileLayer(TILE_URL, { maxZoom: 19, maxNativeZoom: 18 }).addTo(S.map);
  S.map.setView([-31.7, -55.6], 12);
}

function dibujarMapa() {
  if (!S.map || !S.datos || !S.datos.geo) return;
  if (S.capa) S.map.removeLayer(S.capa);
  const v = S.vista;
  S.capa = L.geoJSON(S.datos.geo, {
    filter: (f) => { const id = f.properties.id || f.properties.IN_ID; const p = v.potIdx[id]; return !p || String(p.Activo || 'SI').toUpperCase() !== 'NO'; },
    style: (f) => {
      const e = v.estado[f.properties.id || f.properties.IN_ID];
      return { color: '#ffffff', weight: 1.2, fillColor: colorEstado(e), fillOpacity: e && e.cerrado ? 0.25 : 0.55, dashArray: e && e.cerrado ? '4 4' : null };
    },
    onEachFeature: (f, layer) => {
      const id = f.properties.id || f.properties.IN_ID;
      const e = v.estado[id];
      if (e && e.estado === 'OCUPADO' && e.cantidad) {
        layer.bindTooltip(String(fmt(e.cantidad)) + (e.lotes.some((l) => l._pend) ? '⏳' : ''), { permanent: true, direction: 'center', className: 'etq' });
      }
      layer.on('click', () => abrirFicha(id));
    }
  }).addTo(S.map);
  dibujarCruces();
  if (!dibujarMapa._centrado) {
    try { S.map.invalidateSize(); S.map.fitBounds(S.capa.getBounds(), { padding: [10, 10] }); dibujarMapa._centrado = true; } catch (e) { /* sin geometría */ }
  }
}

/* Potreros cerrados (semillazón, reserva…): una cruz recortada al contorno del potrero. */
function dibujarCruces() {
  if (S.cruces) { S.map.removeLayer(S.cruces); S.cruces = null; }
  const v = S.vista; if (!v || !S.capa) return;
  S.cruces = L.layerGroup().addTo(S.map);
  const lista = [];
  S.capa.eachLayer((lyr) => {
    const id = lyr.feature && (lyr.feature.properties.id || lyr.feature.properties.IN_ID);
    const e = v.estado[id];
    if (!e || !e.cerrado) return;
    const b = lyr.getBounds();
    const lineas = [[b.getNorthWest(), b.getSouthEast()], [b.getNorthEast(), b.getSouthWest()]].flatMap((dg) => [
      L.polyline(dg, { interactive: false, color: '#ffffff', weight: 5, opacity: 0.8 }),
      L.polyline(dg, { interactive: false, color: '#b71c1c', weight: 3, opacity: 1 })
    ]);
    lineas.forEach((l) => l.addTo(S.cruces));
    lista.push({ lyr, lineas });
  });
  setTimeout(() => {
    lista.forEach((x, i) => {
      const path = x.lyr._path; if (!path) return;
      const svg = path.ownerSVGElement; if (!svg) return;
      let defs = svg.querySelector('defs');
      if (!defs) { defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs'); svg.insertBefore(defs, svg.firstChild); }
      const n = 'cie' + i + '_' + Date.now();
      path.setAttribute('id', n + 'p');
      const cp = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath'); cp.setAttribute('id', n);
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', '#' + n + 'p');
      cp.appendChild(use); defs.appendChild(cp);
      x.lineas.forEach((l) => { if (l._path) l._path.setAttribute('clip-path', 'url(#' + n + ')'); });
    });
  }, 0);
}

function dentroPoligono(lat, lng, f) {
  const g = f.geometry; if (!g) return false;
  const polis = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polis.some((rings) => {
    let dentro = false; const r = rings[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) dentro = !dentro;
    }
    return dentro;
  });
}

function activarGps() {
  if (!navigator.geolocation) { toast('Este celular no da la ubicación.'); return; }
  toast('Buscando ubicación…');
  navigator.geolocation.getCurrentPosition((p) => {
    const ll = [p.coords.latitude, p.coords.longitude];
    if (S.gps) S.map.removeLayer(S.gps);
    S.gps = L.layerGroup([
      L.circle(ll, { radius: p.coords.accuracy, color: '#1565c0', weight: 1, fillOpacity: 0.1 }),
      L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1565c0', fillOpacity: 1 })
    ]).addTo(S.map);
    S.map.setView(ll, Math.max(S.map.getZoom(), 15));
    const f = ((S.datos && S.datos.geo && S.datos.geo.features) || []).find((x) => dentroPoligono(ll[0], ll[1], x));
    if (f) { const id = f.properties.id || f.properties.IN_ID; toast('Estás en: ' + nombrePot(id)); }
    else toast('Ubicación encontrada (fuera de los potreros).');
  }, (err) => toast('No se pudo tomar la ubicación: ' + err.message), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
}

/* ----------------------- mapa satelital sin señal ---------------------- */
function tileXY(lat, lng, z) {
  const n = 2 ** z, r = lat * Math.PI / 180;
  return [Math.floor((lng + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
}
async function bajarTiles() {
  if (!S.datos || !S.datos.geo) { msg('tilesMsg', 'Primero bajá los datos.', 'error'); return; }
  if (!navigator.onLine) { msg('tilesMsg', 'Necesitás señal (mejor wifi).', 'error'); return; }
  let s = 90, w = 180, n = -90, e = -180;
  S.datos.geo.features.forEach((f) => JSON.stringify(f.geometry.coordinates).replace(/\[(-?[\d.]+),(-?[\d.]+)\]/g, (_, x, y) => {
    x = +x; y = +y; if (y < s) s = y; if (y > n) n = y; if (x < w) w = x; if (x > e) e = x; return '';
  }));
  const m = 0.004; s -= m; n += m; w -= m; e += m;
  const urls = [];
  for (let z = 12; z <= 17; z++) {
    const [x1, y1] = tileXY(n, w, z), [x2, y2] = tileXY(s, e, z);
    for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) urls.push(TILE_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x));
  }
  if (urls.length > 6000 && !confirm(`Son ${urls.length} imágenes (unos ${Math.round(urls.length * 0.02)} MB). ¿Seguir?`)) return;
  const btn = $('btnTiles'); btn.disabled = true;
  let hechas = 0, fallas = 0, i = 0;
  async function trabajador() {
    while (i < urls.length) {
      const u = urls[i++];
      try { const r = await fetch(u, { mode: 'cors' }); if (!r.ok) fallas++; } catch (err) { fallas++; }
      hechas++;
      if (hechas % 20 === 0 || hechas === urls.length) msg('tilesMsg', `Bajando mapa: ${hechas} de ${urls.length}…`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, trabajador));
  btn.disabled = false;
  localStorage.setItem('tiles:' + S.campoId, new Date().toISOString());
  msg('tilesMsg', fallas ? `Listo, con ${fallas} imágenes que no bajaron (volvé a tocar para completar).` : `Listo: el mapa satelital (${urls.length} imágenes) queda guardado para usar sin señal.`, fallas ? 'error' : 'ok');
}

/* ------------------------------ ficha ------------------------------ */
function abrirFicha(id) {
  const v = S.vista; if (!v) return;
  const p = v.potIdx[id] || {};
  const e = v.estado[id] || {};
  const ha = num(p.Ha) || num(p.Ha_real) || num(p.Ha_mapa);
  const filas = (e.lotes || []).map((l) => `<tr><td>${esc(l['Categoría'] || l.Lote)}${l.Lote && l.Lote !== l['Categoría'] ? `<br><small>${esc(l.Lote)}</small>` : ''}${l._pend ? ' <span class="badge" style="background:#ffe082">⏳ pendiente</span>' : ''}</td>
     <td class="n">${fmt(l.Cantidad_actual)}</td><td class="n">${l.Peso_promedio_kg ? fmt(l.Peso_promedio_kg) + ' kg' : ''}</td></tr>`).join('');
  const puedeSacar = (e.lotes || []).some((l) => !l._pend);
  $('hojaCont').innerHTML = `
    <h2>${esc(nombrePot(id))}</h2>
    <div class="ayuda">${esc(p.Tipo || '')}${p.USO_SUELO ? ' · ' + esc(p.USO_SUELO) : ''}${ha ? ' · ' + fmt(ha, 1) + ' ha' : ''}</div>
    <div>${badgeEstado(e)}${e.estado === 'OCUPADO' && ha && e.cantidad ? ` <span class="badge">${fmt(e.cantidad / ha, 1)} cab/ha</span>` : ''}</div>
    ${e.cerrado && e.cierre ? `<div class="cierre">🔒 Cerrado desde ${fechaUY(e.cierre.desde)}${e.cierre.hasta ? ' hasta ' + fechaUY(e.cierre.hasta) : ''}${e.cierre.motivo ? '<br><small>Motivo: ' + esc(e.cierre.motivo) + '</small>' : ''}</div>` : ''}
    ${e.libre_desde && e.estado !== 'OCUPADO' ? `<div class="ayuda">Libre desde ${fechaUY(e.libre_desde)}</div>` : ''}
    ${filas ? `<table class="lotes">${filas}</table>` : '<p class="ayuda">Sin animales.</p>'}
    <div class="acciones">
      ${puedeSacar ? `<button class="grande" id="fMovDesde">Mover desde acá</button>` : ''}
      <button class="grande sec" id="fMovHacia">Mover hacia acá</button>
    </div>`;
  $('hoja').classList.remove('oculto');
  if ($('fMovDesde')) $('fMovDesde').onclick = () => { cerrarHoja(); irCargarMov(id, ''); };
  $('fMovHacia').onclick = () => { cerrarHoja(); irCargarMov('', id); };
}
function cerrarHoja() { $('hoja').classList.add('oculto'); }

/* ----------------------------- potreros ----------------------------- */
function potrerosActivos() {
  const v = S.vista; if (!v) return [];
  return Object.keys(v.potIdx).filter((id) => String(v.potIdx[id].Activo || 'SI').toUpperCase() !== 'NO')
    .sort((a, b) => nombrePot(a).localeCompare(nombrePot(b), 'es', { numeric: true }));
}
function renderPotreros() {
  const v = S.vista; const cont = $('listaPot');
  if (!v) { cont.innerHTML = '<p class="ayuda">Sin datos todavía.</p>'; return; }
  const q = norm($('buscaPot').value); const solo = $('soloOcup').checked;
  const ids = potrerosActivos().filter((id) => (!q || norm(nombrePot(id)).includes(q) || norm(id).includes(q)) && (!solo || v.estado[id].estado === 'OCUPADO'));
  cont.innerHTML = ids.slice(0, 300).map((id) => {
    const e = v.estado[id]; const p = v.potIdx[id];
    const cats = (e.lotes || []).map((l) => `${esc(l['Categoría'] || l.Lote)} ${fmt(l.Cantidad_actual)}${l._pend ? '⏳' : ''}`).join(' · ');
    return `<div class="item" data-id="${esc(id)}"><div class="t"><span>${esc(nombrePot(id))}</span>${badgeEstado(e)}</div>
      <div class="s">${esc(p.USO_SUELO || p.Tipo || '')}${num(p.Ha) ? ' · ' + fmt(num(p.Ha), 1) + ' ha' : ''}${cats ? '<br>' + cats : ''}</div></div>`;
  }).join('') || '<p class="ayuda">No hay potreros con ese nombre.</p>';
  cont.querySelectorAll('.item').forEach((el) => { el.onclick = () => abrirFicha(el.dataset.id); });
}

/* ----------------------------- caravanas ----------------------------- */
function renderCaravanas() {
  const q = String($('buscaCar').value || '').replace(/\D/g, '');
  const cont = $('resCar');
  const car = (S.datos && S.datos.caravanas) || [];
  if (q.length < 4) { cont.className = 'ayuda'; cont.innerHTML = `Escribí al menos 4 dígitos. Hay ${fmt(car.length)} caravanas guardadas en el celular.`; return; }
  const res = car.filter((a) => String(a.v).endsWith(q) || String(a.r).endsWith(q) || (q.length >= 6 && String(a.r).includes(q))).slice(0, 40);
  cont.className = '';
  if (!res.length) { cont.innerHTML = '<p class="ayuda">No está entre las caravanas con pesadas o eventos.</p>'; return; }
  cont.innerHTML = res.map((a) => {
    const sn = a.sn ? `${esc(a.sn.sexo)} · ${esc(a.sn.raza)}${a.sn.edad != null ? ' · ' + fmt(a.sn.edad) + ' meses' : ''}${a.sn.cat ? ' · ' + esc(a.sn.cat) : ''}` : '';
    const reg = (a.reg || []).slice().reverse().map((x) => `<tr><td>${fechaUY(x.f)}</td><td>${esc(x.t)}${x.d ? ' — ' + esc(x.d) : ''}${x.n ? '<br><small>' + esc(x.n) + '</small>' : ''}</td><td class="n">${x.p ? fmt(x.p) + ' kg' : ''}</td></tr>`).join('');
    return `<div class="item"><div class="t"><span>🏷 ${esc(a.v)}</span><small>${esc(a.r)}</small></div>
      <div class="s">Último peso: <b>${a.up ? fmt(a.up) + ' kg' : '—'}</b>${a.uf ? ' (' + fechaUY(a.uf) + ')' : ''}${a.g ? ' · GDP ' + fmt(a.g, 3) + ' kg/día' : ''}
      ${a.pp && a.pf !== a.uf ? '<br>Primera pesada: ' + fmt(a.pp) + ' kg (' + fechaUY(a.pf) + ')' : ''}${sn ? '<br>SNIG: ' + sn : ''}</div>
      ${reg ? `<table class="lotes">${reg}</table>` : ''}</div>`;
  }).join('');
}

/* ------------------------------ cargar ------------------------------ */
function opciones(sel, items, valorActual, vacio) {
  sel.innerHTML = (vacio ? `<option value="">${esc(vacio)}</option>` : '') + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  if (valorActual && items.some(([v]) => v === valorActual)) sel.value = valorActual;
}
function lotesSacables(id) { return ((S.vista && S.vista.porPot[id]) || []).filter((l) => !l._pend && num(l.Cantidad_actual) > 0); }
const claveLote = (l) => String(l.Lote_ID || '') + '¦' + String(l['Categoría'] || '');
function loteElegido() { const k = $('movLote').value; return k ? lotesSacables($('movOrigen').value).find((l) => claveLote(l) === k) : null; }

function renderCargar() {
  const v = S.vista;
  if (!$('movFecha').value) $('movFecha').value = hoyISO();
  if (!$('lluFecha').value) $('lluFecha').value = hoyISO();
  if (!v) return;
  const todos = potrerosActivos();
  const conAnimales = todos.filter((id) => lotesSacables(id).length);
  opciones($('movOrigen'), conAnimales.map((id) => [id, `${nombrePot(id)} (${fmt(v.estado[id].cantidad)})`]), $('movOrigen').value, 'Elegí el origen…');
  renderLotesOrigen();
  const o = $('movOrigen').value;
  opciones($('movDestino'), todos.filter((id) => id !== o).map((id) => [id, nombrePot(id) + (v.estado[id].cerrado ? ' 🔒' : '')]), $('movDestino').value, 'Elegí el destino…');

  const est = (S.datos.establecimientosLluvia && S.datos.establecimientosLluvia.length) ? S.datos.establecimientosLluvia : [campo() ? campo().nombre.toUpperCase() : ''];
  opciones($('lluEst'), est.map((e) => [e, e]), $('lluEst').value || localStorage.getItem('lluEst') || '');
  const pend = S.cola.filter((i) => i.tipo === 'lluvia').map((i) => ({ fecha: i.datos.fecha, establecimiento: i.datos.establecimiento, mm: i.datos.mm, pend: true }));
  const ult = pend.concat((S.datos.lluvias || []).slice().reverse()).slice(0, 6);
  $('lluUlt').innerHTML = ult.length ? 'Últimas: ' + ult.map((l) => `${fechaUY(l.fecha)} ${esc(l.establecimiento)} <b>${fmt(l.mm, 1)} mm</b>${l.pend ? '⏳' : ''}`).join(' · ') : '';
  if (typeof salRender === 'function' && $('f-sal') && !$('f-sal').classList.contains('oculto')) salRender();
}
function renderLotesOrigen() {
  const ls = lotesSacables($('movOrigen').value);
  const prev = $('movLote').value;
  opciones($('movLote'), ls.map((l) => [claveLote(l), `${l['Categoría'] || l.Lote} — ${l.Lote && l.Lote !== l['Categoría'] ? l.Lote + ' — ' : ''}${fmt(l.Cantidad_actual)} cab${l.Peso_promedio_kg ? ' · ' + fmt(l.Peso_promedio_kg) + ' kg' : ''}`]), prev, ls.length ? 'Elegí el lote…' : 'Sin animales');
  if (ls.length === 1) $('movLote').value = claveLote(ls[0]);
  llenarCantidad();
}
function llenarCantidad() {
  const l = loteElegido();
  $('movCant').max = l ? num(l.Cantidad_actual) : '';
  if (l && !$('movCant').value) $('movCant').placeholder = 'hasta ' + fmt(l.Cantidad_actual);
}
function irCargarMov(origen, destino) {
  irA('cargar'); elegirForm('mov');
  if (origen) { $('movOrigen').value = origen; $('movLote').value = ''; renderCargar(); }
  if (destino) { renderCargar(); $('movDestino').value = destino; }
}
function elegirForm(f) {
  document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.form === f));
  ['voz', 'mov', 'llu', 'sal'].forEach((x) => { if ($('f-' + x)) $('f-' + x).classList.toggle('oculto', f !== x); });
  if (f === 'sal' && typeof salRender === 'function') salRender();
}

async function guardarMovimiento(ev) {
  ev.preventDefault();
  const origen = $('movOrigen').value, destino = $('movDestino').value;
  const l = loteElegido();
  const cant = Math.round(num($('movCant').value));
  const peso = $('movPeso').value === '' ? '' : num($('movPeso').value);
  if (!origen || !l) return msg('movMsg', 'Elegí el origen y el lote.', 'error');
  if (!destino) return msg('movMsg', 'Elegí el destino.', 'error');
  if (destino === origen) return msg('movMsg', 'El destino tiene que ser otro potrero.', 'error');
  if (!(cant > 0) || cant > num(l.Cantidad_actual)) return msg('movMsg', `La cantidad tiene que ser entre 1 y ${fmt(l.Cantidad_actual)}.`, 'error');
  if (peso !== '' && peso <= 0) return msg('movMsg', 'Peso inválido.', 'error');
  if (!$('movFecha').value) return msg('movMsg', 'Falta la fecha.', 'error');
  const it = {
    id: uid(), tipo: 'mover', creado: new Date().toISOString(), usuario: (campo() || {}).usuario || '',
    datos: {
      origen, destino, lote_id: String(l.Lote_ID || ''), lote: String(l.Lote || ''), categoria: String(l['Categoría'] || 'SIN CATEGORIA'),
      especie: l.Especie || '', cantidad: cant, peso, fecha_efectiva: $('movFecha').value, observacion: $('movObs').value.trim()
    }
  };
  S.cola.push(it); await guardarCola();
  const txt = `${cant} ${l['Categoría'] || ''} de ${nombrePot(origen)} a ${nombrePot(destino)}`;
  $('movCant').value = ''; $('movPeso').value = ''; $('movObs').value = ''; $('movLote').value = '';
  refrescarTodo();
  msg('movMsg', '✔ Guardado en el celular: ' + txt + '. Se sube solo cuando haya señal.', 'ok');
  subir(false);
}

async function guardarLluvia(ev) {
  ev.preventDefault();
  const mm = num($('lluMm').value), fecha = $('lluFecha').value, est = $('lluEst').value;
  if (!fecha || !est || $('lluMm').value === '' || mm < 0) return msg('lluMsg', 'Completá fecha, establecimiento y mm.', 'error');
  localStorage.setItem('lluEst', est);
  S.cola.push({ id: uid(), tipo: 'lluvia', creado: new Date().toISOString(), usuario: (campo() || {}).usuario || '', datos: { fecha, establecimiento: est, mm } });
  await guardarCola();
  $('lluMm').value = '';
  refrescarTodo();
  msg('lluMsg', `✔ Guardado en el celular: ${fmt(mm, 1)} mm el ${fechaUY(fecha)} en ${est}.`, 'ok');
  subir(false);
}

/* --------------------------- pendientes / subir --------------------------- */
function textoItem(it) {
  const d = it.datos || {};
  if (it.tipo === 'mover') return `🐄 ${fmt(d.cantidad)} ${esc(d.categoria)}: ${esc(nombrePot(d.origen))} → ${esc(nombrePot(d.destino))}`;
  if (it.tipo === 'lluvia') return `🌧 ${fmt(d.mm, 1)} mm · ${esc(d.establecimiento)}`;
  if (it.tipo === 'puesta') return `🧂 ${fmt(d.cantidad)} ${esc(d.unidad || 'kg')} de ${esc(d.insumo)} · ${esc(nombrePot(d.potrero))}`;
  return esc(it.tipo);
}
function renderPendientes() {
  const pend = S.cola.filter((i) => !i.hecho);
  const n = pend.length;
  $('nPend').textContent = n;
  $('btnPend').classList.toggle('hay', n > 0);
  $('listaPend').innerHTML = n ? pend.map((it) => `<div class="item ${it.error ? 'err' : 'pendi'}">
      <div class="t"><span>${textoItem(it)}</span><button class="mini rojo" data-borrar="${it.id}">Borrar</button></div>
      <div class="s">${fechaUY((it.datos.fecha_efectiva || it.datos.fecha || ''))} · cargado ${new Date(it.creado).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' })}${it.datos.observacion ? ' · ' + esc(it.datos.observacion) : ''}
      ${it.error ? `<br><b style="color:#b71c1c">No se pudo subir:</b> ${esc(it.error)}` : ''}</div></div>`).join('')
    : '<p class="ayuda">Nada pendiente: todo lo cargado ya está en la planilla.</p>';
  $('listaPend').querySelectorAll('[data-borrar]').forEach((b) => {
    b.onclick = async () => {
      const it = S.cola.find((x) => x.id === b.dataset.borrar);
      if (!it || !confirm('¿Borrar esta carga del celular? No se va a subir a la planilla.\n\n' + textoItem(it).replace(/<[^>]+>/g, ''))) return;
      S.cola = S.cola.filter((x) => x !== it); await guardarCola(); refrescarTodo();
    };
  });
}

async function subir(manual) {
  const c = campo();
  if (!c || S.subiendo) return;
  const items = S.cola.filter((i) => !i.hecho && (manual || !i.error));
  if (!items.length) { if (manual) toast('No hay nada pendiente.'); return; }
  if (!navigator.onLine) { if (manual) toast('Sin señal: queda guardado y se sube cuando vuelva.'); return; }
  S.subiendo = true; marcarRed();
  try {
    const r = await api(c, { campo: 'subir', usuario: c.usuario, items: items.map(({ id, tipo, datos, creado, usuario }) => ({ id, tipo, datos, creado, usuario })) }, 120000);
    let ok = 0, mal = 0;
    (r.resultados || []).forEach((x) => {
      const it = S.cola.find((i) => i.id === x.id); if (!it) return;
      if (x.ok) { it.hecho = true; delete it.error; ok++; } else { it.error = x.error || 'Error'; mal++; }
    });
    await guardarCola();
    toast(`${ok ? '⬆ Subido a la planilla: ' + ok + '.' : ''}${mal ? ' ⚠ ' + mal + ' con problema (mirá en Subir).' : ''}`, 5000);
    refrescarTodo();
    if (ok) await bajarDatos(true);
  } catch (e) {
    if (manual) toast('No se pudo subir: ' + e.message, 6000);
  } finally {
    S.subiendo = false; marcarRed();
  }
}

/* ------------------------------ bajar datos ------------------------------ */
async function bajarDatos(silencioso) {
  const c = campo();
  if (!c || S.bajando) return false;
  if (!navigator.onLine) { if (!silencioso) toast('Sin señal: se siguen usando los datos guardados.'); return false; }
  S.bajando = true; marcarRed();
  if (!silencioso) toast('Bajando datos de la planilla… (unos 15 segundos)', 15000);
  try {
    const d = await api(c, { campo: 'datos' }, 120000);
    S.datos = d;
    await DB.set('datos:' + c.id, d);
    // Lo ya subido queda en los datos nuevos: se saca de la lista.
    S.cola = S.cola.filter((i) => !i.hecho); await guardarCola();
    refrescarTodo();
    if (!silencioso) toast('✔ Datos al día.');
    return true;
  } catch (e) {
    if (!silencioso) toast('No se pudieron bajar los datos: ' + e.message, 6000);
    return false;
  } finally {
    S.bajando = false; marcarRed();
  }
}

/* ------------------------------ campos ------------------------------ */
function abrirDlgCampo(c) {
  $('dlgCampo').classList.remove('oculto');
  const p = c ? null : PRESETS.INAMBU;
  $('cfPreset').value = c ? 'OTRO' : 'INAMBU';
  $('cfNombre').value = c ? c.nombre : p.nombre;
  $('cfUrl').value = c ? c.url : p.url;
  $('cfClave').value = c ? c.clave : '';
  $('cfUsuario').value = c ? c.usuario : (S.campos[0] ? S.campos[0].usuario : '');
  $('fCampo').dataset.edit = c ? c.id : '';
  msg('cfMsg', '');
}
async function guardarCampoForm(ev) {
  ev.preventDefault();
  const c = {
    id: $('fCampo').dataset.edit || ('k' + Date.now().toString(36)),
    nombre: $('cfNombre').value.trim(), url: $('cfUrl').value.trim(), clave: $('cfClave').value.trim(), usuario: $('cfUsuario').value.trim()
  };
  if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(c.url)) return msg('cfMsg', 'La dirección tiene que ser la de la app de Apps Script (termina en /exec).', 'error');
  msg('cfMsg', 'Probando la conexión…');
  try { await api(c, { campo: 'ping' }, 45000); } catch (e) { return msg('cfMsg', 'No conecta: ' + e.message, 'error'); }
  const i = S.campos.findIndex((x) => x.id === c.id);
  if (i >= 0) S.campos[i] = c; else S.campos.push(c);
  await cambiarCampo(c.id);
  $('dlgCampo').classList.add('oculto');
  await bajarDatos(false);
}
async function cambiarCampo(id) {
  S.campoId = id; guardarCampos();
  S.datos = (await DB.get('datos:' + id)) || null;
  S.cola = (await DB.get('cola:' + id)) || [];
  dibujarMapa._centrado = false;
  $('movOrigen').value = ''; $('movDestino').value = '';
  refrescarTodo();
}
function renderCampos() {
  $('btnCampo').textContent = campo() ? campo().nombre + ' ▾' : 'Conectar campo';
  $('listaCampos').innerHTML = S.campos.map((c) => `<div class="item"><div class="t"><span>${c.id === S.campoId ? '✅ ' : ''}${esc(c.nombre)}</span>
     <span>${c.id !== S.campoId ? `<button class="mini" data-usar="${c.id}">Usar</button>` : ''} <button class="mini" data-edit="${c.id}">Editar</button></span></div>
     <div class="s">Carga: ${esc(c.usuario)}</div></div>`).join('');
  $('listaCampos').querySelectorAll('[data-usar]').forEach((b) => { b.onclick = async () => { await cambiarCampo(b.dataset.usar); if (!S.datos) bajarDatos(false); else bajarDatos(true); }; });
  $('listaCampos').querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => abrirDlgCampo(S.campos.find((c) => c.id === b.dataset.edit)); });
  const d = S.datos;
  $('infoDatos').innerHTML = d ? `Bajados el <b>${esc(fechaUY(d.bajado))} ${esc(String(d.bajado).slice(11))}</b>: ${fmt((d.potreros || []).length)} potreros, ${fmt((d.lotes || []).length)} lotes, ${fmt((d.caravanas || []).length)} caravanas.<br>Planilla: ${esc(d.planilla)}.`
    + (localStorage.getItem('tiles:' + S.campoId) ? `<br>Mapa satelital guardado el ${new Date(localStorage.getItem('tiles:' + S.campoId)).toLocaleDateString('es-UY')}.` : '<br><b>Falta bajar el mapa satelital</b> para verlo sin señal.')
    : 'Todavía no hay datos en el celular.';
}

/* ------------------------------ general ------------------------------ */
function marcarRed() {
  const d = S.datos;
  let t = navigator.onLine ? '● Con señal' : '○ Sin señal';
  if (S.subiendo) t = '⬆ Subiendo…'; else if (S.bajando) t = '⬇ Bajando…';
  else if (d) t += ` · datos ${fechaUY(d.bajado).slice(0, 5)} ${String(d.bajado).slice(11)}`;
  $('estadoRed').textContent = t;
}
function refrescarTodo() {
  armarVista();
  renderCampos(); renderPendientes(); marcarRed();
  renderPotreros(); renderCaravanas(); renderCargar();
  dibujarMapa();
  $('avisoDatos').textContent = !campo() ? 'Conectá un campo para empezar.' : !S.datos ? 'Bajando los datos por primera vez…' : '';
}
function irA(v) {
  document.querySelectorAll('.vista').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'mapa' && S.map) setTimeout(() => S.map.invalidateSize(), 50);
}

async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => irA(b.dataset.v); });
  document.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => elegirForm(b.dataset.form); });
  $('btnPend').onclick = () => irA('ajustes');
  $('btnCampo').onclick = () => { if (!S.campos.length) abrirDlgCampo(null); else irA('ajustes'); };
  $('btnGps').onclick = activarGps;
  $('hojaCerrar').onclick = cerrarHoja;
  $('hoja').onclick = (e) => { if (e.target.id === 'hoja') cerrarHoja(); };
  $('dlgCampoCerrar').onclick = () => $('dlgCampo').classList.add('oculto');
  $('cfPreset').onchange = () => { const p = PRESETS[$('cfPreset').value]; $('cfNombre').value = p.nombre; $('cfUrl').value = p.url; };
  $('fCampo').onsubmit = guardarCampoForm;
  $('btnNuevoCampo').onclick = () => abrirDlgCampo(null);
  $('buscaPot').oninput = renderPotreros; $('soloOcup').onchange = renderPotreros;
  $('buscaCar').oninput = renderCaravanas;
  $('movOrigen').onchange = () => { $('movLote').value = ''; $('movCant').value = ''; renderCargar(); };
  $('movLote').onchange = () => { $('movCant').value = ''; llenarCantidad(); };
  $('f-mov').onsubmit = guardarMovimiento;
  $('f-llu').onsubmit = guardarLluvia;
  $('btnSubir').onclick = () => subir(true);
  $('btnBajar').onclick = () => bajarDatos(false);
  $('btnTiles').onclick = bajarTiles;
  window.addEventListener('online', () => { marcarRed(); subir(false); });
  window.addEventListener('offline', marcarRed);

  leerCampos();
  iniciarMapa();
  irA('mapa');
  if (!S.campos.length) { refrescarTodo(); abrirDlgCampo(null); return; }
  await cambiarCampo(S.campoId);
  if (navigator.onLine) {
    await subir(false);
    if (!S.datos) await bajarDatos(false); else bajarDatos(true);
  }
  setInterval(() => { if (navigator.onLine && S.cola.some((i) => !i.hecho && !i.error)) subir(false); }, 120000);
}

iniciar();
