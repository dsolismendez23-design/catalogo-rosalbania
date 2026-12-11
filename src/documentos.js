// Excel del pedido de Rosalbania (ExcelJS): una fila por diseño con su imagen, código, tema y cantidad.
// Pedido: { numero, fecha, notas, items: [{ id, codigo, nombre, ruta, cantidad }] }
(function () {
  const num4 = (n) => String(n).padStart(4, '0');
  const red2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const cant = (n) => String(red2(n));
  const unidades = (items) => red2(items.reduce((s, i) => s + Number(i.cantidad || 0), 0));
  const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  const QUIEN = 'Rosalbania';

  const nombreArchivo = (p) => `Pedido ${num4(p.numero)} - ${QUIEN} - ${p.fecha.slice(0, 10)}.xlsx`;

  function textoWhatsApp(p) {
    const lineas = [
      `*PEDIDO #${num4(p.numero)} - ${QUIEN.toUpperCase()}*`,
      `Fecha: ${new Date(p.fecha).toLocaleString('es-CR')}`,
      `Diseños: ${p.items.length} · Unidades: ${cant(unidades(p.items))}`,
      '',
      ...p.items.map((i) => `• ${i.codigo} x${cant(i.cantidad)} (${i.ruta.join(' / ')})`),
    ];
    if (p.notas) lineas.push('', `Notas: ${p.notas}`);
    lineas.push('', 'Adjunto el Excel del pedido.');
    return lineas.join('\n');
  }

  // Miniaturas como JPEG sobre fondo blanco (las PNG transparentes se verían negras)
  async function cargarImagenes(p, urlImagen) {
    const ids = [...new Set(p.items.map((i) => i.id))];
    const imgs = new Map();
    await Promise.all(ids.map(async (id) => {
      try {
        const r = await fetch(urlImagen(id, 400));
        if (!r.ok) throw new Error(r.status);
        const bmp = await createImageBitmap(await r.blob());
        const c = document.createElement('canvas');
        c.width = bmp.width; c.height = bmp.height;
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(bmp, 0, 0);
        imgs.set(id, { data: c.toDataURL('image/jpeg', 0.85), w: bmp.width, h: bmp.height });
      } catch { imgs.set(id, null); }
    }));
    return imgs;
  }

  async function crearExcel(p, imgs) {
    const wb = new window.ExcelJS.Workbook();
    wb.creator = QUIEN;
    wb.created = new Date(p.fecha);
    const morado = 'FF7B3FA0', lila = 'FFF3EEF8', borde = { bottom: { style: 'thin', color: { argb: 'FFDDD5E6' } } };
    const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

    const ws = wb.addWorksheet('Pedido', {
      views: [{ showGridLines: false }],
      pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    });
    ws.columns = [{ width: 5 }, { width: 17 }, { width: 12 }, { width: 46 }, { width: 10 }];
    ws.mergeCells('A1:C1'); ws.getCell('A1').value = 'Pedido de diseños';
    ws.getCell('A1').font = { size: 18, bold: true, color: { argb: morado } };
    ws.mergeCells('D1:E1'); ws.getCell('D1').value = `Pedido N.º ${num4(p.numero)}`;
    ws.getCell('D1').font = { size: 14, bold: true }; ws.getCell('D1').alignment = { horizontal: 'right' };
    ws.getRow(1).height = 26;
    ws.mergeCells('A2:E2');
    ws.getCell('A2').value = `Pide: ${QUIEN.toUpperCase()}`;
    ws.getCell('A2').font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
    ws.getCell('A2').fill = relleno(morado);
    ws.getCell('A2').alignment = { vertical: 'middle', indent: 1 };
    ws.getRow(2).height = 24;
    ws.mergeCells('A3:E3'); ws.getCell('A3').value = new Date(p.fecha).toLocaleString('es-CR', { dateStyle: 'long', timeStyle: 'short' });
    ws.getCell('A3').font = { color: { argb: 'FF6B6478' } };
    ws.mergeCells('A4:E4'); ws.getCell('A4').value = `Diseños: ${p.items.length}    Unidades: ${cant(unidades(p.items))}`;
    ws.getCell('A4').font = { bold: true };
    let r = 5;
    if (p.notas) {
      ws.mergeCells(`A${r}:E${r}`);
      ws.getCell(`A${r}`).value = `Notas: ${p.notas}`;
      ws.getCell(`A${r}`).font = { italic: true };
      ws.getCell(`A${r}`).alignment = { wrapText: true, vertical: 'top' };
      ws.getRow(r).height = Math.min(60, 15 * Math.ceil(p.notas.length / 90));
      r++;
    }
    r++;
    const enc = ws.getRow(r);
    enc.values = ['#', 'Imagen', 'Código', 'Tema', 'Cantidad'];
    enc.font = { bold: true, color: { argb: morado } };
    enc.eachCell((cell) => { cell.fill = relleno(lila); cell.border = borde; });
    enc.getCell(5).alignment = { horizontal: 'center' };
    r++;
    const primera = r;
    p.items.forEach((it, n) => {
      const row = ws.getRow(r);
      row.values = [n + 1, '', it.codigo, it.ruta.join(' / ') + (it.nombre ? `\n${it.nombre}` : ''), red2(it.cantidad)];
      row.height = 72;
      row.alignment = { vertical: 'middle', wrapText: true };
      row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(3).font = { bold: true, size: 13 };
      row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(5).font = { bold: true, size: 12 };
      row.eachCell({ includeEmpty: true }, (cell) => { cell.border = borde; });
      const img = imgs.get(it.id);
      if (img) {
        // Columna B ≈ 124 px de ancho; fila de 72 pt ≈ 96 px de alto
        const k2 = Math.min(116 / img.w, 88 / img.h);
        const w = img.w * k2, h = img.h * k2;
        const id = wb.addImage({ base64: img.data, extension: 'jpeg' });
        ws.addImage(id, { tl: { col: 1 + (124 - w) / 2 / 124, row: r - 1 + (96 - h) / 2 / 96 }, ext: { width: w, height: h }, editAs: 'oneCell' });
      } else {
        row.getCell(2).value = 'Sin imagen';
        row.getCell(2).font = { color: { argb: 'FFAAAAAA' }, size: 9 };
        row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      }
      r++;
    });
    const tot = ws.getRow(r);
    tot.getCell(4).value = 'TOTAL';
    tot.getCell(4).alignment = { horizontal: 'right' };
    tot.getCell(5).value = { formula: `SUM(E${primera}:E${r - 1})`, result: unidades(p.items) };
    tot.getCell(5).alignment = { horizontal: 'center' };
    tot.font = { bold: true };

    return new Blob([await wb.xlsx.writeBuffer()], { type: MIME.xlsx });
  }

  async function generar(p, urlImagen) {
    const imgs = await cargarImagenes(p, urlImagen);
    return new File([await crearExcel(p, imgs)], nombreArchivo(p), { type: MIME.xlsx });
  }

  window.Documentos = { cant, red2, unidades, generar, nombreArchivo, textoWhatsApp, MIME };
})();
