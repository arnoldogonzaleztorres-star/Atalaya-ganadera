/* =====================================================================
 * ATALAYA GANADERA — © 2026 Arnoldo González Torres. Todos los derechos reservados.
 * ---------------------------------------------------------------------
 * 🎤 CARGA POR VOZ
 * El celular pasa la voz a texto (micrófono de la app o del teclado) y acá se
 * interpreta la frase con los potreros, lotes e insumos guardados en el celular.
 * Funciona sin señal y no usa servicios pagos. Nada se guarda sin confirmar.
 *   "moví 30 terneros de la Escuelita a la Invernada 32"
 *   "llovieron 25 milímetros"            "ayer llovió 12 mm en La Casona"
 *   "puse 8 bolsas de Agriprot en la Invernada 33"
 * ===================================================================== */
'use strict';

/* ------------------------- números en palabras ------------------------- */
const VOZ_UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400,
  cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900, media: 0.5, medio: 0.5 };

function vozNorm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2').replace(/[^a-z0-9.\/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Pasa a cifras los números dichos en palabras: "treinta y dos" → 32, "un ternero" queda igual. */
function vozCifras(t) {
  const w = t.split(' '), out = [];
  for (let i = 0; i < w.length; i++) {
    const p = w[i];
    if (!(p in VOZ_UNI) || ((p === 'un' || p === 'una' || p === 'media' || p === 'medio') && !/^(bolsa|bolsas|kilo|kilos|kg|vaca|ternero|ternera|novillo|novilla|toro|animal|cabeza|mm|milimetro)/.test(w[i + 1] || ''))) {
      if (p === 'mil' && out.length && /^\d+$/.test(out[out.length - 1])) { out[out.length - 1] = String(Number(out[out.length - 1]) * 1000); continue; }
      if (p === 'mil' && /^\d+$/.test(vozCifras(w.slice(i + 1).join(' ')).split(' ')[0] || '')) {
        const resto = vozCifras(w.slice(i + 1).join(' ')).split(' ');
        out.push(String(1000 + Number(resto[0]))); out.push(...resto.slice(1)); break;
      }
      out.push(p); continue;
    }
    let n = VOZ_UNI[p], j = i + 1;
    while (j < w.length) {
      const q = w[j];
      if (q === 'y' && (w[j + 1] in VOZ_UNI) && VOZ_UNI[w[j + 1]] >= 1 && VOZ_UNI[w[j + 1]] < 10 && n % 10 === 0 && n % 100 >= 30) { n += VOZ_UNI[w[j + 1]]; j += 2; continue; }
      if ((q in VOZ_UNI) && VOZ_UNI[q] >= 1 && VOZ_UNI[q] < 100 && n >= 100 && n % 100 === 0) { n += VOZ_UNI[q]; j++; continue; }
      if ((q in VOZ_UNI) && VOZ_UNI[q] >= 1 && VOZ_UNI[q] < 10 && n % 10 === 0 && n % 100 >= 20 && q !== 'un' && q !== 'una') { n += VOZ_UNI[q]; j++; continue; }
      if (q === 'mil') { n *= 1000; j++; continue; }
      break;
    }
    out.push(String(n)); i = j - 1;
  }
  return out.join(' ').replace(/(\d+) (con|punto) (\d+)/g, '$1.$3').replace(/(\d+) y media\b/g, (m, a) => String(Number(a) + 0.5));
}

/* ------------------------------ fechas ------------------------------ */
function vozISO(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function vozFecha(t, hoy) {
  const h = hoy ? new Date(hoy + 'T12:00:00') : new Date();
  if (/\b(anteayer|antes de ayer|antier)\b/.test(t)) { h.setDate(h.getDate() - 2); return vozISO(h); }
  if (/\bayer\b/.test(t)) { h.setDate(h.getDate() - 1); return vozISO(h); }
  let m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : h.getFullYear();
    const d = new Date(y, Number(m[2]) - 1, Number(m[1]), 12);
    if (!m[3] && d > h) d.setFullYear(y - 1);
    return vozISO(d);
  }
  const MES = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, setiembre: 8, septiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };
  m = t.match(/\b(?:el )?(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)\b/);
  if (m) { const d = new Date(h.getFullYear(), MES[m[2]], Number(m[1]), 12); if (d > h) d.setFullYear(d.getFullYear() - 1); return vozISO(d); }
  const DIAS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
  m = t.match(/\b(?:el )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/);
  if (m) { let k = (h.getDay() - DIAS[m[1]] + 7) % 7; if (k === 0) k = 7; h.setDate(h.getDate() - k); return vozISO(h); }
  return vozISO(h);
}
function vozSacarFecha(t) {
  return t.replace(/\b(hoy|anteayer|antes de ayer|antier|ayer)\b/g, ' ')
    .replace(/\b(?:el )?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b(?:el )?\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)\b/g, ' ')
    .replace(/\b(?:el )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)( pasado)?\b/g, ' ');
}

/* ------------------------- buscar nombres ------------------------- */
function vozLev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function vozPalabraIgual(a, b) {
  if (a === b) return true;
  if (/\d/.test(a) || /\d/.test(b)) return false;
  if (a.length >= 4 && b.length >= 4 && (a.replace(/s$/, '') === b.replace(/s$/, '') || a.replace(/es$/, '') === b.replace(/es$/, ''))) return true;
  return a.length >= 6 && b.length >= 6 && vozLev(a, b) <= 1;
}
const VOZ_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'lr', 'en', 'rg', 'inambu', 'y']);

/**
 * Busca en el texto (palabras) los nombres de la lista: [{ id, nombre }].
 * Devuelve [{ id, ini, fin, score }] sin superposiciones, del más largo al más corto.
 */
function vozBuscarNombres(palabras, lista) {
  const hall = [];
  lista.forEach((x) => {
    const tokFull = vozNorm(x.nombre).split(' ').filter(Boolean);
    const variantes = [tokFull];
    const sinVacias = tokFull.filter((t) => !VOZ_VACIAS.has(t));
    if (sinVacias.length && sinVacias.length < tokFull.length) variantes.push(sinVacias);
    // "A1" también como "a 1"; "C 27" también como "c27"
    const junta = tokFull.join(''); if (/^[a-z]+\d+$/.test(junta) && tokFull.length <= 2) { variantes.push(junta.replace(/^([a-z]+)(\d+)$/, '$1 $2').split(' ')); variantes.push([junta]); }
    (x.alias || []).forEach((a) => variantes.push(vozNorm(a).split(' ').filter(Boolean)));
    variantes.forEach((tok) => {
      if (!tok.length) return;
      for (let i = 0; i + tok.length <= palabras.length; i++) {
        let ok = true, exactas = 0;
        for (let k = 0; k < tok.length; k++) { if (!vozPalabraIgual(palabras[i + k], tok[k])) { ok = false; break; } if (palabras[i + k] === tok[k]) exactas++; }
        if (ok) hall.push({ id: x.id, nombre: x.nombre, ini: i, fin: i + tok.length, score: tok.join(' ').length + (tok === tokFull ? 1 : 0) + exactas * 0.5 });
      }
    });
  });
  hall.sort((a, b) => b.score - a.score || a.ini - b.ini);
  const usados = new Array(palabras.length).fill(false), out = [];
  hall.forEach((h) => {
    for (let k = h.ini; k < h.fin; k++) if (usados[k]) return;
    for (let k = h.ini; k < h.fin; k++) usados[k] = true;
    out.push(h);
  });
  return out.sort((a, b) => a.ini - b.ini);
}

/** "la 32", "potrero 32", "el 13": número que identifica a un solo potrero. */
function vozPotrerosPorNumero(palabras, potreros, usados) {
  const out = [];
  for (let i = 0; i < palabras.length - 1; i++) {
    if (!/^(la|el|potrero|invernada|parcela|chacra|al|del|en)$/.test(palabras[i]) || !/^\d+$/.test(palabras[i + 1]) || usados[i + 1]) continue;
    if (/^(kg|kilo|kilos|bolsa|bolsas|mm|milimetro|milimetros|cabeza|cabezas)$/.test(palabras[i + 2] || '')) continue;
    const n = palabras[i + 1];
    const lista = potreros.filter((p) => { const t = vozNorm(p.nombre).split(' '); return t[t.length - 1] === n; });
    if (lista.length === 1) out.push({ id: lista[0].id, nombre: lista[0].nombre, ini: i, fin: i + 2, score: 1, porNumero: true });
  }
  return out;
}

/**
 * Formas cortas de un nombre que lo identifican solo a él dentro de la lista:
 *  potreros: "Pista 27 Troncos" → "pista 27";  insumos: "Bovifos 6%" → "bovifos", "racion recria con fibra" → "racion recria".
 */
function vozAliasUnicos(lista, insumos) {
  const toks = lista.map((x) => vozNorm(x.nombre).split(' ').filter((t) => t && !VOZ_VACIAS.has(t)));
  const cand = toks.map((t) => {
    const c = [];
    const iNum = t.findIndex((w) => /^\d+$/.test(w));
    if (iNum >= 1 && iNum < t.length - 1) c.push(t.slice(0, iNum + 1).join(' '));
    if (insumos) {
      for (let n = 1; n < t.length; n++) if (n >= 2 || t[0].length >= 5) c.push(t.slice(0, n).join(' '));
      t.forEach((w) => { if (w.length >= 5 && !/^\d/.test(w) && !/^(racion|sales?|mineral|proteic[oa]|bolsa)$/.test(w)) c.push(w); });
    }
    return c;
  });
  const cuenta = {};
  cand.forEach((c) => new Set(c).forEach((a) => { cuenta[a] = (cuenta[a] || 0) + 1; }));
  toks.forEach((t, i) => { const full = t.join(' '); cand[i] = cand[i].filter((a) => a !== full); });
  return lista.map((x, i) => Object.assign({}, x, { alias: (x.alias || []).concat(cand[i].filter((a) => cuenta[a] === 1 && !toks.some((t, j) => j !== i && t.join(' ') === a))) }));
}

/** Otras formas de nombrar un lote: el nombre del lote y la primera palabra ("vacas" para "Vacas invernada"). */
function vozAliasLote(l) {
  const out = [];
  if (l.Lote && l.Lote !== l['Categoría']) out.push(String(l.Lote));
  [l['Categoría'], l.Lote].forEach((x) => { const w = vozNorm(x).split(' ')[0]; if (w && w.length >= 4 && out.indexOf(w) < 0) out.push(w); });
  return out;
}

/* ---------------------------- intérprete ---------------------------- */
/**
 * ctx = {
 *   potreros: [{ id, nombre }], lotesEn: (id) => [{ Lote_ID, Lote, 'Categoría', Cantidad_actual, Peso_promedio_kg }],
 *   insumos: [{ nombre, categoria, unidad, kgBolsa, stock }], establecimientos: ['INAMBU', ...], estDefecto, hoy: 'yyyy-mm-dd'
 * }
 * Devuelve una lista de propuestas: { tipo: 'mover'|'lluvia'|'puesta'|'?', datos, resumen, faltan: [...] , frase }
 */
function vozInterpretar(texto, ctx) {
  const frases = String(texto || '').split(/[.;\n]+|\s(?:y\s+)?(?:despu[eé]s|luego|tambi[eé]n|adem[aá]s)\s/i).map((f) => f.trim()).filter((f) => vozNorm(f).length > 2);
  const out = [];
  let fechaPrev = null;
  frases.forEach((f) => {
    const p = vozFrase(f, ctx, fechaPrev);
    if (p) { out.push(p); if (p.fechaDicha) fechaPrev = p.datos.fecha || p.datos.fecha_efectiva; }
  });
  return out;
}

function vozFrase(frase, ctx, fechaPrev) {
  let t = vozCifras(vozNorm(frase));
  const fechaDicha = /\b(hoy|ayer|anteayer|antes de ayer|antier|domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b|\d{1,2}\/\d{1,2}|\d{1,2} de [a-z]+bre|\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto)/.test(t);
  const fecha = fechaDicha ? vozFecha(t, ctx.hoy) : (fechaPrev || vozFecha('', ctx.hoy));
  t = vozSacarFecha(t).replace(/\s+/g, ' ').trim();

  const esLluvia = /\b(llovio|llovieron|lluvia|llueve|cayeron|cayo)\b/.test(t) || (/\b(mm|milimetro|milimetros)\b/.test(t) && !/\b(bolsa|bolsas|kilos|kg)\b/.test(t));
  const palabras = t.split(' ');
  const insumosHall = vozBuscarNombres(palabras, vozAliasUnicos((ctx.insumos || []).map((x, i) => ({ id: String(i), nombre: x.nombre })), true));
  const esPuesta = !esLluvia && (insumosHall.length > 0 || /\b(sal|sales|proteico|proteica|racion|bolsa|bolsas)\b/.test(t)) &&
    /\b(puse|pusimos|puso|pusieron|dimos|di|dio|dieron|tire|tiramos|deje|dejamos|reparti|repartimos|sal|racion|bolsa|bolsas|proteico|proteica)\b/.test(t);
  const esMover = !esLluvia && !esPuesta && /\b(movi|movimos|mover|moviste|movio|movieron|pase|pasamos|paso|pasaron|lleve|llevamos|llevo|traslade|trasladamos|cambie|cambiamos|saque|sacamos|meti|metimos|entre|entramos|largue|largamos|eche|echamos|mande|mandamos|baje|bajamos|subi|subimos|de|del|desde)\b/.test(t);

  if (esLluvia) return vozLluvia(t, palabras, fecha, ctx, frase, fechaDicha);
  if (esPuesta) return vozPuesta(t, palabras, insumosHall, fecha, ctx, frase, fechaDicha);
  if (esMover) return vozMover(t, palabras, fecha, ctx, frase, fechaDicha);
  return { tipo: '?', datos: {}, faltan: ['No entendí qué carga es. Probá empezar con "moví…", "llovió…" o "puse…".'], frase, resumen: '' };
}

function vozLluvia(t, palabras, fecha, ctx, frase, fechaDicha) {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:mm|milimetro|milimetros)?/);
  const mm = m ? Number(m[1]) : null;
  const ests = (ctx.establecimientos || []).map((e) => ({ id: e, nombre: e }));
  const h = vozBuscarNombres(palabras, ests);
  const est = h.length ? h[0].id : (ctx.estDefecto || (ctx.establecimientos || [])[0] || '');
  const faltan = [];
  if (mm == null) faltan.push('No escuché los milímetros.');
  if (!est) faltan.push('Falta el establecimiento.');
  return { tipo: 'lluvia', datos: { fecha, establecimiento: est, mm }, faltan, frase, fechaDicha,
    resumen: `🌧 ${mm == null ? '¿?' : mm} mm el ${fecha.split('-').reverse().join('/')} en ${est || '¿?'}` };
}

/** Potreros nombrados en la frase, con su papel: origen (de/desde) o destino (a/al/para/hacia/en). */
function vozPotrerosDichos(palabras, ctx) {
  if (!ctx._potAlias) ctx._potAlias = vozAliasUnicos(ctx.potreros || [], false);
  let h = vozBuscarNombres(palabras, ctx._potAlias);
  const usados = new Array(palabras.length).fill(false); h.forEach((x) => { for (let k = x.ini; k < x.fin; k++) usados[k] = true; });
  h = h.concat(vozPotrerosPorNumero(palabras, ctx.potreros || [], usados)).sort((a, b) => a.ini - b.ini);
  h.forEach((x) => {
    let k = x.ini - 1;
    while (k >= 0 && /^(la|el|los|las|potrero|invernada)$/.test(palabras[k])) k--;
    const prev = palabras[k] || '';
    x.rol = /^(de|del|desde)$/.test(prev) ? 'origen' : /^(a|al|para|hacia|en|hasta)$/.test(prev) ? 'destino' : '';
  });
  return h;
}

function vozMover(t, palabras, fecha, ctx, frase, fechaDicha) {
  const pots = vozPotrerosDichos(palabras, ctx);
  let origen = (pots.find((x) => x.rol === 'origen') || {}).id || '';
  let destino = (pots.find((x) => x.rol === 'destino' && x.id !== origen) || {}).id || '';
  const sueltos = pots.filter((x) => !x.rol);
  if (!origen && sueltos.length) origen = sueltos.shift().id;
  if (!destino) { const s = sueltos.find((x) => x.id !== origen); if (s) destino = s.id; }
  if (!origen && destino && pots.length === 2) origen = pots.find((x) => x.id !== destino).id;
  if (!origen) {   // "moví 15 vacas al potrero 2": si esa categoría está en un solo potrero, ese es el origen
    const cand = {};
    (ctx.potreros || []).forEach((p) => {
      if (p.id === destino) return;
      const ls = (ctx.lotesEn(p.id) || []).filter((l) => !l._pend && Number(l.Cantidad_actual) > 0);
      if (!ls.length) return;
      const h = vozBuscarNombres(palabras, ls.map((l, i) => ({ id: String(i), nombre: String(l['Categoría'] || l.Lote || ''), alias: vozAliasLote(l) })));
      if (h.length) cand[p.id] = Math.max(...h.map((x) => x.score));
    });
    const ks = Object.keys(cand); const mejor = Math.max(...ks.map((k) => cand[k]));
    const top = ks.filter((k) => cand[k] === mejor);
    if (top.length === 1) origen = top[0];
  }

  // números que no son parte de un nombre de potrero
  const usados = new Array(palabras.length).fill(false); pots.forEach((x) => { for (let k = x.ini; k < x.fin; k++) usados[k] = true; });
  let cantidad = null, peso = null;
  for (let i = 0; i < palabras.length; i++) {
    if (usados[i] || !/^\d+(\.\d+)?$/.test(palabras[i])) continue;
    const sig = palabras[i + 1] || '', ant = palabras[i - 1] || '';
    if (/^(kg|kilo|kilos)$/.test(sig) || /^(de|con|pesando|promedio|peso|a)$/.test(ant) && /^(kg|kilo|kilos)$/.test(sig)) { peso = Number(palabras[i]); continue; }
    if (cantidad == null) cantidad = Number(palabras[i]);
  }
  const todos = /\b(todos|todas|todo el lote|el lote entero)\b/.test(t);

  // lote / categoría del origen
  const lotes = origen ? (ctx.lotesEn(origen) || []).filter((l) => !l._pend && Number(l.Cantidad_actual) > 0) : [];
  let lote = null;
  if (lotes.length === 1) lote = lotes[0];
  else if (lotes.length > 1) {
    const cats = lotes.map((l, i) => ({ id: String(i), nombre: String(l['Categoría'] || l.Lote || ''), alias: vozAliasLote(l) }));
    const h = vozBuscarNombres(palabras, cats);
    if (h.length === 1 || (h.length > 1 && h.every((x) => x.id === h[0].id))) lote = lotes[Number(h[0].id)];
    else if (h.length > 1) { const c = h.map((x) => lotes[Number(x.id)]).filter((l) => cantidad == null || Number(l.Cantidad_actual) >= cantidad); if (c.length === 1) lote = c[0]; }
    // Si se nombró solo con una palabra ("vacas") y hay otros lotes que también encajan, que elija la persona
    if (lote && h.length && h[0].fin - h[0].ini === 1) {
      const w = palabras[h[0].ini];
      const otros = lotes.filter((l) => l !== lote && [l['Categoría'], l.Lote].some((x) => vozPalabraIgual(w, vozNorm(x).split(' ')[0])));
      const caben = [lote].concat(otros).filter((l) => cantidad == null || Number(l.Cantidad_actual) >= cantidad);
      const exacto = vozNorm(lote['Categoría']) === w || vozNorm(lote.Lote) === w;
      if (otros.length && !(exacto && !otros.some((l) => vozNorm(l['Categoría']) === w || vozNorm(l.Lote) === w))) lote = caben.length === 1 ? caben[0] : null;
    }
  }
  if (lote && todos) cantidad = Number(lote.Cantidad_actual);
  if (lote && cantidad == null && lotes.length === 1 && /\b(los|las)\b/.test(t)) cantidad = Number(lote.Cantidad_actual);

  const faltan = [];
  if (!origen) faltan.push('No reconocí el potrero de origen.');
  if (origen && !lotes.length) faltan.push('En el origen no hay animales según los datos del celular.');
  if (origen && lotes.length > 1 && !lote) faltan.push('Hay varios lotes en el origen: elegí cuál.');
  if (!destino) faltan.push('No reconocí el potrero de destino.');
  if (destino && destino === origen) faltan.push('El destino es el mismo que el origen.');
  if (cantidad == null) faltan.push('No escuché la cantidad.');
  if (lote && cantidad != null && cantidad > Number(lote.Cantidad_actual)) faltan.push(`En el origen hay ${lote.Cantidad_actual} de ese lote.`);
  const nom = (id) => ((ctx.potreros || []).find((p) => p.id === id) || {}).nombre || id;
  return {
    tipo: 'mover', frase, fechaDicha, faltan,
    datos: {
      origen, destino, lote_id: lote ? String(lote.Lote_ID || '') : '', lote: lote ? String(lote.Lote || '') : '',
      categoria: lote ? String(lote['Categoría'] || 'SIN CATEGORIA') : '', especie: lote ? (lote.Especie || '') : '',
      cantidad, peso: peso == null ? '' : peso, fecha_efectiva: fecha, observacion: ''
    },
    resumen: `🐄 ${cantidad == null ? '¿?' : cantidad} ${lote ? (lote['Categoría'] || lote.Lote) : '¿lote?'} de ${origen ? nom(origen) : '¿?'} a ${destino ? nom(destino) : '¿?'}${peso ? ' · ' + peso + ' kg' : ''} · ${fecha.split('-').reverse().join('/')}`
  };
}

function vozPuesta(t, palabras, insumosHall, fecha, ctx, frase, fechaDicha) {
  const ins = ctx.insumos || [];
  let insumo = insumosHall.length ? ins[Number(insumosHall[0].id)] : null;
  if (!insumo) {   // "sal", "proteico", "ración": si hay uno solo de ese tipo con stock
    const tipo = /\bproteic/.test(t) ? /proteica/ : /\bracion\b/.test(t) ? /racion/ : /\bsal\b|\bsales\b|mineral/.test(t) ? /^sal( mineral)?$/ : null;
    if (tipo) { const c = ins.filter((x) => tipo.test(vozNorm(x.categoria)) && (x.stock == null || x.stock > 0)); if (c.length === 1) insumo = c[0]; }
  }
  const usadosIns = new Array(palabras.length).fill(false); insumosHall.forEach((x) => { for (let k = x.ini; k < x.fin; k++) usadosIns[k] = true; });
  const pals2 = palabras.map((p, i) => usadosIns[i] ? '_' : p);
  const pots = vozPotrerosDichos(pals2, ctx);
  const potrero = ((pots.find((x) => x.rol === 'destino') || pots[0]) || {}).id || '';
  const usados = usadosIns.slice(); pots.forEach((x) => { for (let k = x.ini; k < x.fin; k++) usados[k] = true; });
  let bolsas = null, kg = null, kgBolsa = insumo && insumo.kgBolsa ? Number(insumo.kgBolsa) : 25, cabezas = null;
  for (let i = 0; i < palabras.length; i++) {
    if (usados[i] || !/^\d+(\.\d+)?$/.test(palabras[i])) continue;
    const n = Number(palabras[i]), sig = palabras[i + 1] || '';
    if (/^(bolsa|bolsas|bolson|bolsones)$/.test(sig)) { bolsas = n; if (/^(de)$/.test(palabras[i + 2] || '') && /^\d+/.test(palabras[i + 3] || '') && /^(kg|kilo|kilos)$/.test(palabras[i + 4] || '')) { kgBolsa = Number(palabras[i + 3]); usados[i + 3] = true; } }
    else if (/^(kg|kilo|kilos)$/.test(sig)) kg = n;
    else if (/^(cabeza|cabezas|animales|vacas|terneros|terneras|novillos)$/.test(sig)) cabezas = n;
    else if (bolsas == null && kg == null) bolsas = n;
  }
  const cantidad = kg != null ? kg : (bolsas != null ? Math.round(bolsas * kgBolsa * 100) / 100 : null);
  const lotes = potrero ? (ctx.lotesEn(potrero) || []) : [];
  if (cabezas == null && lotes.length) cabezas = lotes.reduce((s, l) => s + Number(l.Cantidad_actual || 0), 0);
  const faltan = [];
  if (!insumo) faltan.push('No reconocí el insumo (tiene que estar en el galpón).');
  if (!potrero) faltan.push('No reconocí el potrero.');
  if (cantidad == null) faltan.push('No escuché cuántas bolsas o kilos.');
  if (insumo && insumo.stock != null && cantidad != null && cantidad > insumo.stock) faltan.push(`Según el galpón quedan ${insumo.stock} ${insumo.unidad || 'kg'} de ${insumo.nombre}: igual se puede guardar.`);
  const nom = (id) => ((ctx.potreros || []).find((p) => p.id === id) || {}).nombre || id;
  return {
    tipo: 'puesta', frase, fechaDicha, faltan,
    datos: { fecha, insumo: insumo ? insumo.nombre : '', categoria: insumo ? insumo.categoria : '', unidad: insumo ? (insumo.unidad || 'kg') : 'kg',
      cantidad, bolsas: kg != null ? '' : (bolsas == null ? '' : bolsas), kgBolsa: kg != null ? '' : kgBolsa,
      potrero, potreroNombre: potrero ? nom(potrero) : '', cabezas: cabezas == null ? '' : cabezas, detalle: '' },
    resumen: `🧂 ${bolsas != null && kg == null ? bolsas + ' bolsas (' + (cantidad == null ? '¿?' : cantidad) + ' kg)' : (cantidad == null ? '¿?' : cantidad + ' kg')} de ${insumo ? insumo.nombre : '¿insumo?'} en ${potrero ? nom(potrero) : '¿potrero?'} · ${fecha.split('-').reverse().join('/')}`
  };
}

/* Para probar fuera del celular (node) */
if (typeof module !== 'undefined') module.exports = { vozInterpretar, vozCifras, vozNorm, vozFecha };

/* ===================================================================== *
 *                       PANTALLA (solo en el celular)                    *
 * ===================================================================== */
if (typeof document !== 'undefined') (function () {
  let props = [], rec = null, escuchando = false;

  function vozCtx() {
    const est = (S.datos && S.datos.establecimientosLluvia && S.datos.establecimientosLluvia.length) ? S.datos.establecimientosLluvia : [campo() ? campo().nombre.toUpperCase() : ''];
    return {
      potreros: potrerosActivos().map((id) => ({ id, nombre: nombrePot(id) })),
      lotesEn: (id) => (S.vista && S.vista.porPot[id]) || [],
      insumos: (S.datos && S.datos.insumos) || [],
      establecimientos: est, estDefecto: localStorage.getItem('lluEst') || est[0] || '', hoy: hoyISO()
    };
  }

  /* ---------------- micrófono ---------------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function escuchar() {
    if (escuchando && rec) { rec.stop(); return; }
    if (!SR) { msg('vozMsg', 'Este celular no tiene micrófono para la app: tocá el cuadro y usá el 🎙 del teclado.', 'error'); $('vozTxt').focus(); return; }
    rec = new SR(); rec.lang = 'es-UY'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    const base = $('vozTxt').value.trim();
    rec.onresult = (e) => {
      let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      $('vozTxt').value = (base ? base + '. ' : '') + t;
    };
    rec.onerror = (e) => {
      escuchando = false; marcarMic();
      if (e.error === 'network' || !navigator.onLine) msg('vozMsg', 'Sin señal el micrófono de la app no anda: tocá el cuadro y usá el 🎙 del teclado (ese funciona sin señal si tenés el español descargado).', 'error');
      else if (e.error === 'not-allowed') msg('vozMsg', 'Hay que darle permiso al micrófono (lo pide el celular la primera vez).', 'error');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') msg('vozMsg', 'No se pudo escuchar (' + e.error + '). Probá con el 🎙 del teclado.', 'error');
    };
    rec.onend = () => { escuchando = false; marcarMic(); if ($('vozTxt').value.trim()) entender(); };
    try { rec.start(); escuchando = true; marcarMic(); msg('vozMsg', '🎤 Te escucho… hablá y esperá un segundo al terminar.'); } catch (err) { escuchando = false; marcarMic(); }
  }
  function marcarMic() { $('vozBtn').classList.toggle('escuchando', escuchando); $('vozBtn').innerHTML = escuchando ? '⏹<span>Escuchando… tocá para terminar</span>' : '🎤<span>Tocá y hablá</span>'; }

  /* ---------------- interpretar y mostrar ---------------- */
  function entender() {
    const t = $('vozTxt').value.trim();
    if (!t) { msg('vozMsg', 'Decí o escribí qué querés cargar.', 'error'); return; }
    if (!S.vista) { msg('vozMsg', 'Primero hay que bajar los datos del campo.', 'error'); return; }
    props = vozInterpretar(t, vozCtx()).map((p, i) => Object.assign(p, { k: i, estado: '' }));
    msg('vozMsg', props.length ? 'Revisá lo que entendí y confirmá.' : 'No entendí nada para cargar.', props.length ? '' : 'error');
    pintar();
  }
  function bloquea(p) { return p.tipo === '?' || p.faltan.some((f) => !/igual se puede guardar/.test(f)); }
  function pintar() {
    $('vozRes').innerHTML = props.map((p) => {
      if (p.estado === 'ok') return `<div class="item vozok"><div class="t"><span>✔ ${esc(p.resumen)}</span></div><div class="s">Guardado en el celular. Se sube solo cuando haya señal.</div></div>`;
      if (p.estado === 'no') return '';
      const b = bloquea(p);
      return `<div class="item ${b ? 'err' : 'pendi'}">
        <div class="t"><span>${p.resumen ? esc(p.resumen) : '❓ ' + esc(p.frase)}</span></div>
        ${p.resumen ? `<div class="s">"${esc(p.frase)}"</div>` : ''}
        ${p.faltan.length ? `<div class="s" style="color:${b ? '#b71c1c' : '#8a5a00'}">${p.faltan.map(esc).join('<br>')}</div>` : ''}
        <div class="acciones">
          ${!b ? `<button class="grande" data-ok="${p.k}">✔ Guardar</button>` : ''}
          ${p.tipo !== '?' ? `<button class="grande sec" data-fix="${p.k}">✏️ ${b ? 'Completar' : 'Corregir'}</button>` : ''}
          <button class="mini rojo" data-no="${p.k}">✕</button>
        </div></div>`;
    }).join('');
    $('vozRes').querySelectorAll('[data-ok]').forEach((x) => { x.onclick = () => guardarProp(props[Number(x.dataset.ok)]); });
    $('vozRes').querySelectorAll('[data-fix]').forEach((x) => { x.onclick = () => corregir(props[Number(x.dataset.fix)]); });
    $('vozRes').querySelectorAll('[data-no]').forEach((x) => { x.onclick = () => { props[Number(x.dataset.no)].estado = 'no'; pintar(); }; });
  }
  async function guardarProp(p) {
    const u = (campo() || {}).usuario || '';
    const datos = Object.assign({}, p.datos);
    if (p.tipo === 'mover') datos.observacion = (datos.observacion ? datos.observacion + ' · ' : '') + 'por voz';
    else datos.detalle = (datos.detalle ? datos.detalle + ' · ' : '') + 'por voz';
    S.cola.push({ id: uid(), tipo: p.tipo, creado: new Date().toISOString(), usuario: u, datos });
    if (p.tipo === 'lluvia' && datos.establecimiento) localStorage.setItem('lluEst', datos.establecimiento);
    await guardarCola();
    p.estado = 'ok'; pintar();
    refrescarTodo();
    if (props.every((x) => x.estado)) $('vozTxt').value = '';
    subir(false);
  }
  function corregir(p) {
    const d = p.datos;
    if (p.tipo === 'mover') {
      elegirForm('mov');
      $('movFecha').value = d.fecha_efectiva || hoyISO();
      $('movOrigen').value = d.origen || ''; $('movLote').value = ''; renderCargar();
      if (d.origen && d.lote_id !== '' && d.categoria) { $('movLote').value = String(d.lote_id) + '¦' + String(d.categoria); llenarCantidad(); }
      $('movDestino').value = d.destino || '';
      $('movCant').value = d.cantidad == null ? '' : d.cantidad;
      $('movPeso').value = d.peso === '' || d.peso == null ? '' : d.peso;
      $('movObs').value = 'por voz';
    } else if (p.tipo === 'lluvia') {
      elegirForm('llu');
      $('lluFecha').value = d.fecha || hoyISO();
      if (d.establecimiento) $('lluEst').value = d.establecimiento;
      $('lluMm').value = d.mm == null ? '' : d.mm;
    } else if (p.tipo === 'puesta') {
      elegirForm('sal'); salRender();
      $('salFecha').value = d.fecha || hoyISO();
      $('salPot').value = d.potrero || ''; $('salIns').value = d.insumo || ''; salInsCambio();
      $('salBolsas').value = d.bolsas === '' || d.bolsas == null ? '' : d.bolsas;
      if (d.kgBolsa) $('salKgB').value = d.kgBolsa;
      $('salCant').value = d.cantidad == null ? '' : d.cantidad;
      $('salCab').value = d.cabezas === '' || d.cabezas == null ? '' : d.cabezas;
      $('salDet').value = 'por voz';
    }
    p.estado = 'no'; pintar();
    window.scrollTo(0, 0);
  }

  /* ---------------- formulario 🧂 sal / ración ---------------- */
  window.salRender = function () {
    if (!$('salFecha').value) $('salFecha').value = hoyISO();
    const ins = (S.datos && S.datos.insumos) || [];
    $('salAviso').textContent = S.datos && !S.datos.insumos ? 'Bajá los datos de nuevo (pestaña Subir) para ver los insumos del galpón.' : (!ins.length ? 'El galpón no tiene insumos cargados.' : '');
    opciones($('salIns'), ins.map((x) => [x.nombre, `${x.nombre}${x.stock != null ? ' — quedan ' + fmt(x.stock) + ' ' + (x.unidad || 'kg') : ''}`]), $('salIns').value, 'Elegí el insumo…');
    if (S.vista) opciones($('salPot'), potrerosActivos().map((id) => [id, nombrePot(id) + (S.vista.estado[id] && S.vista.estado[id].cantidad ? ' (' + fmt(S.vista.estado[id].cantidad) + ')' : '')]), $('salPot').value, 'Elegí el potrero…');
  };
  window.salInsCambio = function () {
    const x = ((S.datos && S.datos.insumos) || []).find((i) => i.nombre === $('salIns').value);
    if (x && x.kgBolsa) $('salKgB').value = x.kgBolsa;
    salCalc();
  };
  function salCalc() { const b = num($('salBolsas').value), k = num($('salKgB').value); if (b > 0 && k > 0) $('salCant').value = Math.round(b * k * 100) / 100; }
  function salPotCambio() {
    const id = $('salPot').value; if (!id || !S.vista) return;
    const c = ((S.vista.porPot[id]) || []).reduce((s, l) => s + num(l.Cantidad_actual), 0);
    $('salCab').value = c || '';
  }
  async function guardarSal(ev) {
    ev.preventDefault();
    const d = { fecha: $('salFecha').value, potrero: $('salPot').value, insumo: $('salIns').value, cantidad: num($('salCant').value),
      bolsas: $('salBolsas').value === '' ? '' : num($('salBolsas').value), kgBolsa: $('salKgB').value === '' ? '' : num($('salKgB').value),
      cabezas: $('salCab').value === '' ? '' : Math.round(num($('salCab').value)), detalle: $('salDet').value.trim() };
    if (!d.fecha || !d.potrero || !d.insumo) return msg('salMsg', 'Completá fecha, potrero e insumo.', 'error');
    if (!(d.cantidad > 0)) return msg('salMsg', 'Poné las bolsas o los kilos.', 'error');
    const x = ((S.datos && S.datos.insumos) || []).find((i) => i.nombre === d.insumo) || {};
    d.categoria = x.categoria || ''; d.unidad = x.unidad || 'kg'; d.potreroNombre = nombrePot(d.potrero);
    S.cola.push({ id: uid(), tipo: 'puesta', creado: new Date().toISOString(), usuario: (campo() || {}).usuario || '', datos: d });
    await guardarCola();
    $('salBolsas').value = ''; $('salCant').value = ''; $('salDet').value = '';
    refrescarTodo();
    msg('salMsg', `✔ Guardado en el celular: ${fmt(d.cantidad)} ${d.unidad} de ${d.insumo} en ${d.potreroNombre}.`, 'ok');
    subir(false);
  }

  $('vozBtn').onclick = escuchar;
  if ($('btnVozMapa')) $('btnVozMapa').onclick = () => { irA('cargar'); elegirForm('voz'); escuchar(); };
  $('vozEntender').onclick = entender;
  $('vozBorrar').onclick = () => { $('vozTxt').value = ''; props = []; pintar(); msg('vozMsg', ''); };
  $('salIns').onchange = window.salInsCambio;
  $('salPot').onchange = salPotCambio;
  $('salBolsas').oninput = salCalc; $('salKgB').oninput = salCalc;
  $('f-sal').onsubmit = guardarSal;
  if (!SR) $('vozBtn').classList.add('sinmic');
})();
