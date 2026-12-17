/* =====================================================================
 * APP DEL CAMPO (sin conexión) — conexión con la planilla
 * ---------------------------------------------------------------------
 * La usa la app instalable del celular (github: inambu-campo). Todo entra
 * por doPost con { campo: 'acción', clave: '...' }.
 *  - 'ping'  : prueba la conexión.
 *  - 'datos' : baja potreros, lotes, mapa, caravanas y lluvias para usar sin señal.
 *  - 'subir' : sube lo cargado sin señal (movimientos, lluvias). Cada carga trae un
 *              id único y se anota en la hoja CAMPO_LOG, así nunca se aplica dos veces
 *              aunque el celular la mande de nuevo.
 * Clave: Propiedades del script → CAMPO_CLAVE. Para verla, ejecutar campoVerClave()
 * y mirar el registro de ejecución.
 * ===================================================================== */

var CAMPO = { LOG: 'CAMPO_LOG', VERSION: 1 };

function campoClave_() {
  var p = PropertiesService.getScriptProperties();
  var c = p.getProperty('CAMPO_CLAVE');
  if (!c) {
    c = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    p.setProperty('CAMPO_CLAVE', c);
  }
  return c;
}

/** Ejecutar desde el editor para ver la clave que se pone en la app del campo. */
function campoVerClave() {
  var c = campoClave_();
  Logger.log('Clave de la app del campo: ' + c);
  return c;
}

function campoJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function campoDoPost_(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return campoJson_({ ok: false, error: 'Pedido inválido.' }); }
  if (!d || !d.clave || String(d.clave).trim() !== campoClave_()) {
    return campoJson_({ ok: false, error: 'Clave incorrecta.' });
  }
  try {
    if (d.campo === 'ping') {
      return campoJson_({ ok: true, planilla: SpreadsheetApp.getActive().getName(), version: CAMPO.VERSION });
    }
    if (d.campo === 'datos') return campoJson_(campoDatos_());
    if (d.campo === 'subir') return campoJson_(campoSubir_(d.items || [], d.usuario || ''));
    return campoJson_({ ok: false, error: 'Acción desconocida.' });
  } catch (err) {
    return campoJson_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* ---------------------------- BAJAR DATOS ---------------------------- */

function campoDatos_() {
  var tz = Session.getScriptTimeZone();
  var app = getAppDataMapa();

  var geo = getMapGeoJSON();
  try {
    if (typeof getPoligonosExtra === 'function') {
      var extra = getPoligonosExtra() || [];
      if (extra.length) geo = { type: 'FeatureCollection', features: (geo.features || []).concat(extra) };
    }
  } catch (e) { /* sin áreas extra */ }

  var lluvias = [];
  try { lluvias = getAppDataLluvias() || []; } catch (e) { lluvias = []; }
  var estLluvia = {};
  /* Campos válidos para la lluvia aunque todavía no tengan registros. Cada proyecto define LLUVIA_ESTABLECIMIENTOS (INAMBÚ: ['INAMBÚ','PLÁTANOS']; Las Ruinas: ['LAS RUINAS','ARRAYÁN','LA CASONA']). */
  try { (typeof LLUVIA_ESTABLECIMIENTOS !== 'undefined' ? LLUVIA_ESTABLECIMIENTOS : []).forEach(function (e) { estLluvia[String(e).toUpperCase()] = true; }); } catch (e) {}
  lluvias.forEach(function (l) { if (l.establecimiento) estLluvia[String(l.establecimiento).toUpperCase()] = true; });

  var cerrados = [];
  try { if (typeof cieCerradosHoy === 'function') cerrados = cieCerradosHoy() || []; } catch (e) { cerrados = []; }

  return {
    ok: true,
    version: CAMPO.VERSION,
    planilla: SpreadsheetApp.getActive().getName(),
    bajado: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'),
    potreros: app.potreros || [],
    lotes: app.lotes || [],
    mapa: app.mapa || {},
    geo: geo,
    cerrados: cerrados,
    lluvias: lluvias.slice(-400),
    establecimientosLluvia: Object.keys(estLluvia),
    caravanas: campoCaravanas_(),
    insumos: campoInsumos_()
  };
}

/** Caravanas en forma corta: último peso, primer peso, GDP, SNIG y los últimos registros. */
function campoCaravanas_() {
  var r;
  try { r = carConsultar(['*'], false); } catch (e) { return []; }
  return (r.animales || []).map(function (a) {
    var s = a.resumen || {};
    var sg = a.snig || null;
    return {
      r: a.rfid,
      v: a.visual,
      up: s.ultimoPeso, uf: s.ultimaFecha,
      pp: s.primerPeso, pf: s.primerFecha,
      g: s.gdpTotal, gu: s.gdpUltima,
      sn: sg ? { sexo: sg.sexo || '', raza: sg.raza || '', edad: sg.edadMeses, cat: sg.categoria || '' } : null,
      reg: (a.registros || []).slice(-6).map(function (x) {
        return { f: x.fecha, t: x.tipo, p: x.peso, d: x.detalle, n: x.nombre };
      })
    };
  });
}

/* ---------------------------- SUBIR CARGAS ---------------------------- */

function campoLogHoja_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(CAMPO.LOG);
  if (!sh) {
    sh = ss.insertSheet(CAMPO.LOG);
    sh.getRange(1, 1, 1, 7).setValues([['ID', 'Subido', 'Cargado_en_celular', 'Tipo', 'Usuario', 'Resultado', 'Datos']]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function campoYaSubidos_(sh) {
  var hechos = {};
  var n = sh.getLastRow();
  if (n < 2) return hechos;
  sh.getRange(2, 1, n - 1, 6).getValues().forEach(function (r) {
    if (r[0] && String(r[5]).indexOf('OK') === 0) hechos[String(r[0])] = String(r[5]);
  });
  return hechos;
}

function campoSubir_(items, usuario) {
  var sh = campoLogHoja_();
  var hechos = campoYaSubidos_(sh);
  var res = [];
  items.forEach(function (it) {
    var id = String(it && it.id || '');
    if (!id) { res.push({ id: id, ok: false, error: 'Carga sin id.' }); return; }
    if (hechos[id]) { res.push({ id: id, ok: true, repetido: true, mensaje: hechos[id] }); return; }
    var resultado, ok = true, mensaje = '';
    try {
      mensaje = campoAplicar_(it, usuario);
      resultado = 'OK ' + mensaje;
    } catch (err) {
      ok = false;
      mensaje = String(err && err.message ? err.message : err);
      resultado = 'ERROR ' + mensaje;
    }
    sh.appendRow([id, new Date(), it.creado || '', it.tipo || '', usuario || it.usuario || '', resultado,
                  JSON.stringify(it.datos || {}).slice(0, 2000)]);
    if (ok) hechos[id] = resultado;
    res.push({ id: id, ok: ok, mensaje: mensaje, error: ok ? '' : mensaje });
  });
  return { ok: true, resultados: res };
}

function campoAplicar_(it, usuario) {
  var d = it.datos || {};
  var quien = String(usuario || it.usuario || 'App campo');
  if (it.tipo === 'mover') {
    var r = moverYUnificar({
      origen: d.origen, destino: d.destino,
      lote: d.lote || d.lote_id, lote_id: d.lote_id,
      categoria: d.categoria || 'SIN CATEGORIA',
      cantidad: Number(d.cantidad),
      peso: (d.peso === '' || d.peso == null) ? null : Number(d.peso),
      fecha_efectiva: d.fecha_efectiva,
      usuario: quien,
      observacion: (String(d.observacion || '').trim() || 'Movimiento cargado en el campo') + ' [app campo]'
    });
    return 'Movimiento ' + d.cantidad + ' de ' + d.origen + ' a ' + d.destino + (r && r.unificados ? ' (unificado)' : '');
  }
  if (it.tipo === 'lluvia') {
    guardarLluvia({ fecha: d.fecha, establecimiento: d.establecimiento, mm: Number(d.mm),
                    observacion: String(d.observacion || ''), usuario: quien + ' (app campo)' });
    return 'Lluvia ' + d.mm + ' mm ' + d.fecha;
  }
  if (it.tipo === 'puesta') {   // sal / ración puesta en un potrero (galpón)
    if (typeof galRegistrar !== 'function') throw new Error('Esta planilla no tiene el módulo del galpón.');
    var g = galRegistrar({ tipo: 'PUESTA', fecha: d.fecha, insumo: d.insumo, categoria: d.categoria || '', unidad: d.unidad || 'kg',
      cantidad: Number(d.cantidad), bolsas: d.bolsas, kgBolsa: d.kgBolsa, potrero: d.potrero, potreroNombre: d.potreroNombre || '',
      cabezas: d.cabezas, ha: '', detalle: (String(d.detalle || '').trim() ? String(d.detalle).trim() + ' · ' : '') + 'app campo (' + quien + ')' });
    return 'Puesta ' + d.cantidad + ' ' + (d.unidad || 'kg') + ' de ' + d.insumo + ' en ' + d.potrero + (g && g.avisos && g.avisos.length ? ' · ' + g.avisos.join(' ') : '');
  }
  throw new Error('Tipo de carga desconocido: ' + it.tipo);
}


/* =====================================================================
 * BAJA / REACTIVAR POTREROS DESDE EL MAPA (V-BAJA 08/12/2026)
 * Dar de baja = Activo "no" en la hoja POTREROS. No borra nada:
 * movimientos, pesadas y cierres quedan. Se puede reactivar.
 * No deja dar de baja un potrero con animales.
 * ===================================================================== */
function potPuedoDarBaja() {
  // En Las Ruinas solo el dueño (administrador); en INAMBÚ no hay usuarios con link personal.
  if (typeof lrEmailActual_ !== 'function') return true;
  try { return lrEmailActual_() === String(Session.getEffectiveUser().getEmail()).toLowerCase(); } catch (e) { return false; }
}

function potCambiarActivo(id, activar, nota) {
  if (!potPuedoDarBaja()) throw new Error('Solo el administrador puede dar de baja o reactivar potreros.');
  id = nucTxt_(id);
  if (!id) throw new Error('Falta el potrero.');
  const ID = id.toUpperCase();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let P = nucLeer_(NUC.POTREROS);
    const cAct0 = nucCol_(P, 'Activo', false);
    if (cAct0 < 0) throw new Error('La hoja POTREROS no tiene la columna Activo.');
    ['Baja_fecha', 'Baja_usuario', 'Baja_nota'].forEach(function (n) { nucAsegurarColumna_(P.sh, n); });
    P = nucLeer_(NUC.POTREROS);
    const cId = nucCol_(P, 'IN_ID'), cAct = nucCol_(P, 'Activo');
    let fila = -1;
    for (let i = 1; i < P.values.length; i++) {
      if (nucTxt_(P.values[i][cId]).toUpperCase() === ID) { fila = i; break; }
    }
    if (fila < 0) throw new Error('No encuentro ' + id + ' en la hoja POTREROS.');
    if (!activar) {
      const A = nucLeer_(NUC.ANIMALES), cA = nucColsA_(A);
      let cab = 0;
      A.values.slice(1).forEach(function (r) {
        if (nucActivo_(r[cA.active]) && nucTxt_(r[cA.pot]).toUpperCase() === ID) cab += nucNum_(r[cA.qty]);
      });
      if (cab > 0) throw new Error(id + ' tiene ' + cab + ' animales. Movelos antes de darlo de baja.');
    }
    let usuario = '';
    try { usuario = Session.getActiveUser().getEmail() || ''; } catch (e) { usuario = ''; }
    const fr = fila + 1, sh = P.sh;
    sh.getRange(fr, cAct + 1).setValue(activar ? 'SI' : 'no');
    sh.getRange(fr, nucCol_(P, 'Baja_fecha') + 1).setValue(activar ? '' : new Date());
    sh.getRange(fr, nucCol_(P, 'Baja_usuario') + 1).setValue(usuario);
    const tz = Session.getScriptTimeZone();
    sh.getRange(fr, nucCol_(P, 'Baja_nota') + 1).setValue(activar
      ? 'Reactivado ' + Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy')
      : nucTxt_(nota));
    SpreadsheetApp.flush();
    return { ok: true, id: id, activo: activar ? 'SI' : 'no' };
  } finally {
    lock.releaseLock();
  }
}


/** Insumos del galpón para la app del campo: stock y kg por bolsa de la última entrada o puesta. */
function campoInsumos_() {
  if (typeof galDatos !== 'function') return [];
  var d; try { d = galDatos(); } catch (e) { return []; }
  var kgB = {};
  (d.movs || []).forEach(function (m) { var k = String(m.insumo).toLowerCase(); if (!(k in kgB) && m.kgBolsa > 0 && (m.tipo === 'ENTRADA' || m.tipo === 'PUESTA')) kgB[k] = m.kgBolsa; });
  return (d.insumos || []).map(function (x) {
    return { nombre: x.nombre, categoria: x.categoria, unidad: x.unidad, stock: x.stock, kgBolsa: kgB[String(x.nombre).toLowerCase()] || '' };
  });
}
