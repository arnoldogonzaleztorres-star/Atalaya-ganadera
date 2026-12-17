/* =====================================================================
 * ATALAYA GANADERA — 🎤 CARGA POR VOZ EN EL MAPA DE ESCRITORIO (17/12/2026)
 * Va al final de Campo.gs (usa campoDatos_ y campoAplicar_, las mismas de la app del campo).
 * El HTML del botón y la pantalla está en VozMapa.html (se pega en el HTML del mapa).
 * ===================================================================== */
function vozMapaContexto() {
  var d = campoDatos_();
  return { potreros: d.potreros || [], lotes: d.lotes || [], insumos: d.insumos || (typeof campoInsumos_ === 'function' ? campoInsumos_() : []),
           establecimientosLluvia: d.establecimientosLluvia || [] };
}
function vozMapaAplicar(it) {
  if (!it || ['mover', 'lluvia', 'puesta'].indexOf(String(it.tipo)) < 0) throw new Error('Carga inválida.');
  var quien = 'Mapa (voz)';
  try { var em = Session.getActiveUser().getEmail(); if (em) quien = em + ' (voz)'; } catch (e) {}
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var m = campoAplicar_({ tipo: it.tipo, datos: it.datos || {} }, quien);
    SpreadsheetApp.flush();
    return { ok: true, mensaje: m };
  } finally { lock.releaseLock(); }
}
