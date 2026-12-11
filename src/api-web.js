// Catálogo Rosalbania (celular): el catálogo viene incrustado (window.CATALOGO_EMBEBIDO, lo pone movil.js),
// la lista y los pedidos se guardan en el navegador y el Excel se comparte con el menú "Compartir" del celular.
// Todas las claves llevan el prefijo rosalbania_ porque comparte dirección (github.io) con los otros catálogos.
(function () {
  const CLAVE_PEDIDOS = 'rosalbania_pedidos';
  const CLAVE_CONFIG = 'rosalbania_config';
  const urlImagen = (id, sz) => `https://lh3.googleusercontent.com/d/${id}=w${sz}`;

  const leer = (clave, defecto) => { try { return JSON.parse(localStorage.getItem(clave)) ?? defecto; } catch { return defecto; } };
  const guardar = (clave, v) => { try { localStorage.setItem(clave, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
  const leerConfig = () => ({ whatsapp: '', ...leer(CLAVE_CONFIG, {}) });
  const leerPedidos = () => leer(CLAVE_PEDIDOS, { consecutivo: 0, lista: [] });

  // El catálogo viene compacto: rutas una sola vez y cada diseño como [id, código, nombre, índice de ruta]
  function expandirCatalogo() {
    const c = window.CATALOGO_EMBEBIDO;
    if (!c) return null;
    const rutas = c.rutas.map((r) => (r ? r.split('/') : []));
    return { fecha: c.fecha, disenos: c.disenos.map(([id, codigo, nombre, r]) => ({ id, codigo, nombre, ruta: rutas[r] })) };
  }

  // Excel ya armado, para compartir al instante (el menú Compartir exige un toque reciente)
  let actual = null; // { archivo: File, texto }

  function descargar(archivo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(archivo);
    a.download = archivo.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  window.api = {
    esMovil: true,
    miniatura: urlImagen,
    leerCatalogo: async () => expandirCatalogo(),

    registrarPedido: async ({ items, notas }) => {
      const reg = leerPedidos();
      const pedido = { numero: reg.consecutivo + 1, fecha: new Date().toISOString(), notas, items };
      reg.consecutivo = pedido.numero;
      reg.lista.unshift(pedido);
      guardar(CLAVE_PEDIDOS, reg);
      return pedido;
    },
    prepararArchivo: (archivo, texto) => { actual = { archivo, texto }; },
    // ¿El menú Compartir acepta el Excel? (iPhone sí; Chrome en Android no acepta .xlsx)
    puedeCompartir: () => {
      try { return !!(actual && navigator.canShare && navigator.canShare({ files: [actual.archivo] })); } catch { return false; }
    },
    compartir: async () => {
      if (!actual) return { via: 'falta' };
      if (navigator.canShare && navigator.canShare({ files: [actual.archivo] })) {
        try {
          // Solo el archivo: sin texto de detalle debajo (pedido de Diana)
          await navigator.share({ files: [actual.archivo] });
          return { via: 'compartido' };
        } catch (e) {
          if (e.name === 'AbortError') return { via: 'cancelado' };
          if (e.name === 'NotAllowedError') return { via: 'pendiente' };
        }
      }
      descargar(actual.archivo);
      const numeroWA = String(leerConfig().whatsapp || '').replace(/\D/g, '');
      window.open(`https://wa.me/${numeroWA}?text=${encodeURIComponent(actual.archivo.name)}`, '_blank');
      return { via: 'descargado' };
    },
    descargarArchivo: () => { if (actual) descargar(actual.archivo); },
  };
})();
