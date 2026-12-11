// Catálogo Rosalbania — mismo catálogo de Google Drive que "Catálogo Sublimación Tiendas", con pantalla de
// bienvenida, una lista de diseños elegidos, revisión de la lista y envío del pedido en Excel (imagen + código).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const mini = (id, sz = 400) => window.api.miniatura(id, sz);
const angosta = () => matchMedia('(max-width: 760px)').matches;
document.body.classList.add('modo-web');

// Carpetas del Drive que no son diseños para pedir
const TEMAS_OCULTOS = ['MOCKUPS'];
const POR_PAGINA = 120;
const CLAVE_LISTA = 'rosalbania_lista'; // prefijo propio: comparte dirección web con los otros catálogos

let disenos = [];          // [{ id, codigo, nombre, ruta: [], _txt }]
let filtroRuta = [];       // tema seleccionado en el árbol
let resultado = [];
let mostrados = 0;
let lista = { items: [], notas: '' }; // diseños elegidos por Rosalbania
let visorIdx = -1;

// ---------- Utilidades de diálogo (no se usan alert/confirm nativos) ----------
function toast(txt) {
  const t = $('#toast');
  t.textContent = txt;
  t.classList.add('ver');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('ver'), 2200);
}
function preguntar(texto, { soloAviso = false, si = 'Aceptar' } = {}) {
  return new Promise((resolve) => {
    $('#avisoTexto').textContent = texto;
    $('#avisoSi').textContent = si;
    $('#avisoNo').classList.toggle('oculto', soloAviso);
    $('#aviso').classList.remove('oculto');
    $('#avisoSi').focus();
    const fin = (v) => { $('#aviso').classList.add('oculto'); $('#avisoSi').onclick = $('#avisoNo').onclick = null; resolve(v); };
    $('#avisoSi').onclick = () => fin(true);
    $('#avisoNo').onclick = () => fin(false);
  });
}
const aviso = (texto) => preguntar(texto, { soloAviso: true });

// ---------- Pantallas: Inicio → Catálogo ↔ Revisar lista ----------
function irA(pantalla) {
  document.body.classList.toggle('en-inicio', pantalla === 'inicio');
  $('#inicio').classList.toggle('oculto', pantalla !== 'inicio');
  $('#lista').classList.toggle('oculto', pantalla !== 'lista');
  document.body.classList.toggle('en-lista', pantalla === 'lista');
  cerrarPaneles();
  if (pantalla === 'lista') { pintarLista(); $('#lista').scrollTop = 0; }
}
$('#btnEntrar').onclick = () => irA('catalogo');
$('#btnInicioLista').onclick = () => irA('lista');
$('#btnLogo').onclick = () => irA('inicio');
$('#btnRevisar').onclick = () => irA('lista');
$('#listaRegresar').onclick = () => irA('catalogo');
$('#listaAgregar').onclick = () => irA('catalogo');

// ---------- Catálogo ----------
function cargarCatalogo(cat) {
  disenos = (cat?.disenos || [])
    .filter((d) => !TEMAS_OCULTOS.includes(d.ruta[0]))
    .map((d) => ({ ...d, _txt: norm(`${d.codigo} ${d.nombre} ${d.ruta.join(' ')}`) }));
  pintarArbol();
  buscar();
  if (cat?.fecha) {
    const f = new Date(cat.fecha);
    $('#estadoCatalogo').textContent = `${disenos.length.toLocaleString('es-CR')} diseños · catálogo del ${f.toLocaleDateString('es-CR')}`;
    $('#inicioInfo').textContent = `${disenos.length.toLocaleString('es-CR')} diseños de sublimación para elegir`;
  }
}

function sincronizando(si) {
  $('#btnSync').disabled = si;
  $('#btnSync').classList.toggle('girando', si);
}

// El navegador no puede leer el Drive, así que se busca la última versión que GitHub armó desde el Drive
// (version.json, lo escribe movil.js) y, si es más nueva, se carga.
const fechaEmbebida = () => window.CATALOGO_EMBEBIDO?.fecha || '';
async function buscarVersionNueva(silencioso) {
  if (!window.CATALOGO_PUBLICADO) {
    if (!silencioso) aviso('Este es el archivo para celular: no se actualiza solo. Para ver diseños nuevos hay que generar el archivo otra vez.');
    return;
  }
  if (!silencioso) sincronizando(true);
  try {
    const r = await fetch(`version.json?nc=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const v = await r.json();
    const nueva = v.fecha && v.fecha > fechaEmbebida();
    $('#btnSync .punto').classList.toggle('oculto', !nueva);
    if (silencioso) { if (nueva) toast('Hay diseños nuevos: toque ⟳ para cargarlos'); return; }
    if (nueva) {
      toast('Cargando el catálogo nuevo…');
      // La lista queda guardada en el celular
      location.replace(`${location.pathname}?v=${Date.now()}`);
      return;
    }
    const f = new Date(fechaEmbebida());
    aviso(`Ya tiene el catálogo más reciente: ${disenos.length.toLocaleString('es-CR')} diseños, revisado el ${f.toLocaleDateString('es-CR')} a las ${f.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit' })}`);
  } catch {
    if (!silencioso) aviso('No se pudo revisar si hay catálogo nuevo (¿sin internet?). Se sigue mostrando el catálogo guardado.');
  } finally {
    if (!silencioso) sincronizando(false);
  }
}
$('#btnSync').onclick = () => buscarVersionNueva(false);

// ---------- Árbol de temas ----------
function construirArbol() {
  const raiz = { hijos: new Map(), total: 0, propios: 0 };
  for (const d of disenos) {
    let n = raiz;
    n.total++;
    for (const parte of d.ruta) {
      if (!n.hijos.has(parte)) n.hijos.set(parte, { hijos: new Map(), total: 0, propios: 0 });
      n = n.hijos.get(parte);
      n.total++;
    }
    n.propios++;
  }
  return raiz;
}

const abiertos = new Set();
let arbolRaiz = null;
const ordenNombre = (a, b) => a[0].localeCompare(b[0], 'es', { numeric: true });
function nodoDe(ruta) {
  let n = arbolRaiz;
  for (const p of ruta) { n = n?.hijos.get(p); if (!n) return null; }
  return n;
}
function pintarArbol() {
  const raiz = arbolRaiz = construirArbol();
  const pinta = (nodo, ruta) => [...nodo.hijos.entries()]
    .sort(ordenNombre)
    .map(([nombre, hijo]) => {
      const r = [...ruta, nombre];
      const clave = r.join('\u0001');
      const tieneHijos = hijo.hijos.size > 0;
      const abierto = abiertos.has(clave);
      const sel = clave === filtroRuta.join('\u0001');
      return `<div class="nodo${sel ? ' sel' : ''}" data-ruta="${esc(clave)}">
          <span class="flecha" data-flecha>${tieneHijos ? (abierto ? '▾' : '▸') : ''}</span>
          <span class="nom" title="${esc(nombre)}">${esc(nombre)}</span><span class="cnt">${hijo.total}</span>
        </div>${tieneHijos && abierto ? `<div class="hijos">${pinta(hijo, r)}</div>` : ''}`;
    }).join('');
  $('#arbol').innerHTML = `<div class="nodo${filtroRuta.length ? '' : ' sel'}" data-ruta="">
      <span class="flecha"></span><span class="nom">Todos los temas</span><span class="cnt">${raiz.total}</span></div>${pinta(raiz, [])}`;
}

$('#arbol').addEventListener('click', (e) => {
  const nodo = e.target.closest('.nodo');
  if (!nodo) return;
  const clave = nodo.dataset.ruta;
  const ruta = clave ? clave.split('\u0001') : [];
  if (e.target.closest('[data-flecha]') && clave) {
    abiertos.has(clave) ? abiertos.delete(clave) : abiertos.add(clave);
  } else {
    filtroRuta = ruta;
    if (clave) abiertos.add(clave);
    buscar();
    if (angosta()) cerrarPaneles();
  }
  pintarArbol();
});

// Celular: los temas se abren como panel encima del catálogo
function cerrarPaneles() { document.body.classList.remove('ver-temas'); }
$('#btnTemas').onclick = () => document.body.classList.add('ver-temas');
document.querySelectorAll('[data-cerrar-panel]').forEach((b) => b.addEventListener('click', cerrarPaneles));

function elegirTema(ruta) {
  filtroRuta = ruta;
  for (let i = 1; i <= ruta.length; i++) abiertos.add(ruta.slice(0, i).join('\u0001'));
  pintarArbol();
  buscar();
}

// ---------- Búsqueda ----------
function buscar() {
  const q = $('#buscar').value.trim();
  let l = disenos;
  if (filtroRuta.length) l = l.filter((d) => filtroRuta.every((p, i) => d.ruta[i] === p));
  // Sin texto buscado, un tema con categorías muestra las categorías arriba y debajo solo sus diseños propios
  const nodo = q || !arbolRaiz ? null : nodoDe(filtroRuta);
  const subcats = nodo ? [...nodo.hijos.entries()].sort(ordenNombre) : [];
  if (subcats.length) l = l.filter((d) => d.ruta.length === filtroRuta.length);
  pintarCategorias(subcats);

  if (q) {
    const codigos = q.split(/[\s,;]+/).filter(Boolean);
    if (codigos.every((c) => /^\d+$/.test(c))) {
      if (codigos.length > 1) {
        const set = new Set(codigos.map((c) => c.replace(/^0+(?=\d)/, '')));
        l = l.filter((d) => set.has(d.codigo.replace(/^0+(?=\d)/, '')));
      } else {
        const c = codigos[0].replace(/^0+(?=\d)/, '');
        const cod = (d) => d.codigo.replace(/^0+(?=\d)/, '');
        l = [...l.filter((d) => cod(d) === c), ...l.filter((d) => cod(d) !== c && cod(d).startsWith(c))];
      }
    } else {
      const palabras = norm(q).split(/\s+/).filter(Boolean);
      l = l.filter((d) => palabras.every((p) => d._txt.includes(p)));
    }
  }
  resultado = l;
  mostrados = 0;
  $('#grilla').innerHTML = '';
  $('.resultados').scrollTop = 0;
  pintarMigas(q);
  $('#vacio').classList.toggle('oculto', resultado.length > 0 || subcats.length > 0 || !disenos.length);
  $('#vacio').innerHTML = q
    ? `No hay diseños que coincidan con "${esc(q)}"${filtroRuta.length ? ' en este tema.<br><br><button class="sec" data-todos>Buscar en todos los temas</button>' : '.'}`
    : 'Este tema no tiene diseños.';
  masResultados();
}
$('#vacio').addEventListener('click', (e) => { if (e.target.closest('[data-todos]')) elegirTema([]); });

function pintarMigas(q) {
  $('#btnAtras').classList.toggle('oculto', !filtroRuta.length);
  const partes = ['Todos', ...filtroRuta];
  $('#migas').innerHTML = partes.map((p, i) => `<span data-nivel="${i}">${esc(p)}</span>`).join('<i>›</i>');
  const nCat = $('#categorias').children.length;
  const txtCat = `${nCat} categoría${nCat === 1 ? '' : 's'}`;
  const txtDis = `${resultado.length.toLocaleString('es-CR')} diseño${resultado.length === 1 ? '' : 's'}${q ? ' encontrados' : ''}`;
  $('#conteo').textContent = nCat ? (resultado.length ? `${txtCat} · ${txtDis}` : txtCat) : txtDis;
}

function pintarCategorias(subcats) {
  $('#categorias').classList.toggle('oculto', !subcats.length);
  $('#categorias').innerHTML = subcats.map(([nombre]) => `<button class="categoria" data-cat="${esc(nombre)}">${esc(nombre)}</button>`).join('');
}
$('#categorias').addEventListener('click', (e) => {
  const c = e.target.closest('[data-cat]');
  if (c) elegirTema([...filtroRuta, c.dataset.cat]);
});
// Flecha para volver al tema anterior (un nivel arriba)
$('#btnAtras').onclick = () => elegirTema(filtroRuta.slice(0, -1));
$('#migas').addEventListener('click', (e) => {
  const s = e.target.closest('[data-nivel]');
  if (s) elegirTema(filtroRuta.slice(0, +s.dataset.nivel));
});

const enLista = (id) => lista.items.some((i) => i.id === id);

function htmlTarjeta(d, idx) {
  const dentro = enLista(d.id);
  return `<div class="tarjeta${dentro ? ' en-pedido' : ''}" data-idx="${idx}" data-id="${d.id}">
    <div class="img" data-ver><img loading="lazy" src="${mini(d.id)}" alt="${esc(d.codigo)}"></div>
    <div class="info">
      <div class="cod">${esc(d.codigo)}</div>
      ${d.nombre ? `<div class="nom">${esc(d.nombre)}</div>` : ''}
      <div class="ruta" title="${esc(d.ruta.join(' › '))}">${esc(d.ruta.join(' › '))}</div>
      <button class="sec" data-agregar>${dentro ? '✓ En la lista' : '+ Agregar'}</button>
    </div></div>`;
}

function masResultados() {
  if (mostrados >= resultado.length) return;
  const trozo = resultado.slice(mostrados, mostrados + POR_PAGINA);
  $('#grilla').insertAdjacentHTML('beforeend', trozo.map((d, i) => htmlTarjeta(d, mostrados + i)).join(''));
  mostrados += trozo.length;
}
new IntersectionObserver((ent) => { if (ent[0].isIntersecting) masResultados(); }, { root: $('.resultados'), rootMargin: '600px' })
  .observe($('#centinela'));

$('#grilla').addEventListener('error', (e) => {
  if (e.target.tagName === 'IMG') { e.target.parentElement.classList.add('error'); e.target.remove(); }
}, true);

$('#grilla').addEventListener('click', (e) => {
  const t = e.target.closest('.tarjeta');
  if (!t) return;
  const d = resultado[+t.dataset.idx];
  if (e.target.closest('[data-agregar]')) alternar(d);
  else if (e.target.closest('[data-ver]')) abrirVisor(+t.dataset.idx);
});

let tBuscar;
$('#buscar').addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(buscar, 180); });
$('#buscar').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { clearTimeout(tBuscar); buscar(); }
  if (e.key === 'Escape') { $('#buscar').value = ''; buscar(); }
});

// ---------- Visor ----------
function abrirVisor(idx) {
  visorIdx = idx;
  const d = resultado[idx];
  if (!d) return;
  $('#visorImg').src = mini(d.id, 400);
  const grande = new Image();
  grande.onload = () => { if (resultado[visorIdx] === d) $('#visorImg').src = grande.src; };
  grande.src = mini(d.id, 1200);
  $('#visorCodigo').textContent = `Código ${d.codigo}${d.nombre ? ' · ' + d.nombre : ''}`;
  $('#visorRuta').textContent = d.ruta.join(' › ');
  $('#visorAgregar').textContent = enLista(d.id) ? '✓ En la lista (quitar)' : 'Agregar a la lista';
  $('#visorAnt').disabled = idx <= 0;
  $('#visorSig').disabled = idx >= resultado.length - 1;
  $('#visor').classList.remove('oculto');
}
$('#visorAnt').onclick = () => abrirVisor(visorIdx - 1);
$('#visorSig').onclick = () => abrirVisor(visorIdx + 1);
$('#visorAgregar').onclick = () => { alternar(resultado[visorIdx]); abrirVisor(visorIdx); };
document.addEventListener('keydown', (e) => {
  if ($('#visor').classList.contains('oculto')) return;
  if (e.key === 'Escape') $('#visor').classList.add('oculto');
  if (e.key === 'ArrowLeft' && visorIdx > 0) abrirVisor(visorIdx - 1);
  if (e.key === 'ArrowRight' && visorIdx < resultado.length - 1) abrirVisor(visorIdx + 1);
});

document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => {
  if (e.target === m && m.id !== 'espera' && m.id !== 'aviso') m.classList.add('oculto');
  if (e.target.closest('[data-cerrar]')) m.classList.add('oculto');
}));

// ---------- Lista de diseños ----------
const unid = (items) => window.Documentos.unidades(items);
const cant = (n) => window.Documentos.cant(n);
function leerCantidad(v) {
  const n = window.Documentos.red2(String(v ?? '').trim().replace(',', '.'));
  return /^\d*[.,]?\d+$/.test(String(v ?? '').trim()) && n > 0 ? n : null;
}

function guardarLista() {
  try { localStorage.setItem(CLAVE_LISTA, JSON.stringify(lista)); } catch { /* sin almacenamiento */ }
}

function alternar(d) {
  const i = lista.items.findIndex((x) => x.id === d.id);
  if (i >= 0) { lista.items.splice(i, 1); toast(`Código ${d.codigo} quitado de la lista`); }
  else { lista.items.push({ id: d.id, codigo: d.codigo, nombre: d.nombre, ruta: d.ruta, cantidad: 1 }); toast(`Código ${d.codigo} agregado a la lista`); }
  refrescarTarjeta(d.id);
  pintarContador();
}

function refrescarTarjeta(id) {
  document.querySelectorAll(`.tarjeta[data-id="${CSS.escape(id)}"]`).forEach((t) => {
    const dentro = enLista(id);
    t.classList.toggle('en-pedido', dentro);
    t.querySelector('[data-agregar]').textContent = dentro ? '✓ En la lista' : '+ Agregar';
  });
}

function pintarContador() {
  const n = lista.items.length;
  $('#btnRevisar').textContent = `Revisar lista (${n})`;
  $('#btnInicioLista').textContent = `Revisar lista (${n})`;
  $('#btnInicioLista').classList.toggle('oculto', !n);
  guardarLista();
}

function pintarLista() {
  $('#listaItems').innerHTML = lista.items.map((it, n) => `
    <li class="ped-item" data-n="${n}">
      <img src="${mini(it.id)}" alt="">
      <div class="d"><b>${esc(it.codigo)}</b><small title="${esc(it.ruta.join(' › '))}">${esc(it.ruta.join(' › '))}</small></div>
      <div class="cant"><button data-menos>−</button><input data-cant type="text" inputmode="decimal" value="${cant(it.cantidad)}" title="Cantidad"><button data-mas>+</button></div>
      <button class="quitar" data-quitar title="Eliminar">🗑</button>
    </li>`).join('');
  const n = lista.items.length;
  $('#listaConteo').textContent = n ? `${n} diseño${n === 1 ? '' : 's'} · ${cant(unid(lista.items))} unid.` : 'Sin diseños';
  $('#listaNotas').value = lista.notas || '';
  $('#listaEnviar').disabled = !n;
  pintarContador();
}

$('#listaItems').addEventListener('click', async (e) => {
  const li = e.target.closest('.ped-item');
  if (!li) return;
  const it = lista.items[+li.dataset.n];
  if (e.target.closest('[data-quitar]')) {
    if (!(await preguntar(`¿Eliminar el código ${it.codigo} de la lista?`, { si: 'Eliminar' }))) return;
    lista.items.splice(+li.dataset.n, 1);
    refrescarTarjeta(it.id);
  } else if (e.target.closest('[data-mas]')) it.cantidad = window.Documentos.red2(it.cantidad + 1);
  else if (e.target.closest('[data-menos]')) { if (it.cantidad - 1 > 0) it.cantidad = window.Documentos.red2(it.cantidad - 1); }
  else return;
  pintarLista();
});
$('#listaItems').addEventListener('change', (e) => {
  if (!e.target.matches('[data-cant]')) return;
  const it = lista.items[+e.target.closest('.ped-item').dataset.n];
  const n = leerCantidad(e.target.value);
  if (n === null) toast('Cantidad no válida: use un número mayor que 0');
  else it.cantidad = n;
  pintarLista();
});
$('#listaNotas').addEventListener('input', () => { lista.notas = $('#listaNotas').value; guardarLista(); });

// ---------- Enviar pedido (Excel con imagen y código) ----------
let ultimo = null;
$('#listaEnviar').onclick = async () => {
  if (!lista.items.length) { await aviso('La lista está vacía. Agregue diseños desde el catálogo.'); return; }
  const n = lista.items.length;
  if (!(await preguntar(`¿Enviar el pedido con ${n} diseño${n === 1 ? '' : 's'} (${cant(unid(lista.items))} unidades)?`, { si: 'Enviar pedido' }))) return;
  $('#esperaTexto').textContent = 'Generando el Excel del pedido…';
  $('#espera').classList.remove('oculto');
  try {
    const items = lista.items.map((i) => ({ id: i.id, codigo: i.codigo, nombre: i.nombre || '', ruta: i.ruta, cantidad: leerCantidad(i.cantidad) ?? 1 }));
    const p = await window.api.registrarPedido({ items, notas: (lista.notas || '').trim() });
    const archivo = await window.Documentos.generar(p, mini);
    window.api.prepararArchivo(archivo, window.Documentos.textoWhatsApp(p));
    const ids = lista.items.map((i) => i.id);
    lista = { items: [], notas: '' };
    ids.forEach(refrescarTarjeta);
    pintarLista();
    irA('catalogo');
    mostrarListo(p, archivo);
  } catch (err) {
    aviso('No se pudo hacer el pedido: ' + String(err.message || err));
  } finally {
    $('#espera').classList.add('oculto');
  }
};

function mostrarListo(p, archivo) {
  ultimo = p;
  $('#listoNum').textContent = '#' + String(p.numero).padStart(4, '0');
  $('#listoArchivo').textContent = archivo.name;
  $('#listoResumen').textContent = `${p.items.length} diseño${p.items.length === 1 ? '' : 's'} · ${cant(unid(p.items))} unidades`;
  if (window.api.puedeCompartir()) {
    $('#listoTexto').textContent = 'El Excel está listo. Presione "Enviar por WhatsApp", elija WhatsApp en el menú de compartir y luego el chat.';
    $('#listoPasos').classList.add('oculto');
    $('#listoCompartir').textContent = 'Enviar por WhatsApp';
  } else {
    // Chrome en Android no deja compartir archivos Excel: se descarga y se abre WhatsApp para adjuntarlo
    $('#listoTexto').textContent = 'Este celular no deja pasar el Excel directo a WhatsApp, pero se envía en dos toques:';
    $('#listoPasos').innerHTML = `
      <li>Presione <b>Descargar y abrir WhatsApp</b>: el archivo queda en <b>Descargas</b> y se abre WhatsApp.</li>
      <li>Elija el chat. Toque el clip <b>📎</b> → <b>Documento</b> y escoja <b>${esc(archivo.name)}</b>.</li>
      <li>Presione <b>Enviar</b>.</li>`;
    $('#listoPasos').classList.remove('oculto');
    $('#listoCompartir').textContent = 'Descargar y abrir WhatsApp';
  }
  $('#listo').classList.remove('oculto');
}
// Compartir necesita un toque directo, por eso se hace con este botón
$('#listoCompartir').onclick = async () => {
  const r = await window.api.compartir();
  if (r.via === 'compartido') { $('#listo').classList.add('oculto'); toast('Pedido enviado'); }
  if (r.via === 'pendiente') toast('Toque "Enviar por WhatsApp" otra vez');
  if (r.via === 'descargado') toast('Excel en Descargas: adjúntelo en WhatsApp con 📎 → Documento');
};
$('#listoDescargar').onclick = () => window.api.descargarArchivo();

// ---------- Inicio ----------
(async function iniciar() {
  try {
    const b = JSON.parse(localStorage.getItem(CLAVE_LISTA) || 'null');
    if (Array.isArray(b?.items)) lista = { items: b.items, notas: b.notas || '' };
  } catch { /* lista dañada: se ignora */ }
  pintarContador();
  const cat = await window.api.leerCatalogo();
  if (cat) cargarCatalogo(cat);
  else $('#estadoCatalogo').textContent = 'Sin catálogo';
  buscarVersionNueva(true);
  irA('inicio');
})();
