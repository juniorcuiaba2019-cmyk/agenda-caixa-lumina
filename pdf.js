// Gera o PDF do fechamento da quinzena direto no navegador (sem custo e sem serviço pago).
(function () {
  var pages = [], ops = null, y = 0, curTitle = '', curSub = '';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[\u2013\u2014]/g, '-').replace(/\u2022/g, '-')
      .split('').map(function (c) { return c.charCodeAt(0) > 255 ? '' : c; }).join('')
      .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, Math.max(1, n - 3)) + '...' : s; }   function clienteTel(a) { var nome = (a && a.clientName) || '-'; var tel = a && a.clientPhone ? String(a.clientPhone).trim() : ''; if (!tel) return nome; var fmt = (typeof fmtPhone === 'function') ? fmtPhone(tel) : tel; return nome + ' - ' + fmt; }
  function texto(t, x, yy, size, bold, cor) {
    ops.push((cor || '0.08 0.08 0.08') + ' rg BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x + ' ' + yy + ' Td (' + esc(t) + ') Tj ET');
  }
  function novaPagina() {
    ops = []; pages.push(ops);
    ops.push('0.05 0.05 0.05 rg 0 772 595 70 re f');
    ops.push('0.83 0.66 0.30 rg 0 768 595 4 re f');
    texto(curTitle, 40, 812, 17, true, '0.92 0.80 0.52');
    texto(curSub, 40, 790, 11, false, '1 1 1');
    y = 736;
  }
  function garante(h) { if (y - h < 56) novaPagina(); }
  function linhaTexto(t, size, bold) { size = size || 11; garante(size + 8); texto(t, 40, y, size, bold); y -= size + 8; }
  function tituloSecao(t) {
    garante(46); y -= 8;
    texto(t, 40, y, 13, true, '0.55 0.42 0.12'); y -= 7;
    ops.push('0.83 0.66 0.30 RG 1 w 40 ' + y + ' m 555 ' + y + ' l S'); y -= 20;
  }
  function colunas(cells, widths, bold, size) {
    size = size || 10; garante(size + 9);
    var x = 40;
    cells.forEach(function (c, i) { texto(trunc(c, Math.floor(widths[i] / (size * 0.52))), x, y, size, bold); x += widths[i]; });
    y -= size + 8;
    ops.push('0.90 0.90 0.90 RG 0.5 w 40 ' + (y + 4) + ' m 555 ' + (y + 4) + ' l S');
  }
  function cabecalho(cells, widths) {
    garante(30);
    ops.push('0.96 0.92 0.82 rg 40 ' + (y - 5) + ' 515 19 re f');
    colunas(cells, widths, true, 10);
  }
  function gerarPdf(nomeArquivo) {
    var objs = [];
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    var kids = pages.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
    objs[2] = '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach(function (p, i) {
      var conteudo = p.join('\n');
      objs[5 + i * 2] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>';
      objs[6 + i * 2] = '<< /Length ' + conteudo.length + ' >>\nstream\n' + conteudo + '\nendstream';
    });
    var pdf = '%PDF-1.4\n', offsets = [0];
    for (var i = 1; i < objs.length; i++) { offsets[i] = pdf.length; pdf += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
    var xref = pdf.length;
    pdf += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
    for (var j = 1; j < objs.length; j++) pdf += String(offsets[j]).padStart(10, '0') + ' 00000 n \n';
    pdf += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    var bytes = new Uint8Array(pdf.length);
    for (var k = 0; k < pdf.length; k++) bytes[k] = pdf.charCodeAt(k) & 255;
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    var a = document.createElement('a'); a.href = url; a.download = nomeArquivo;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function slug(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  window.baixarPdfQuinzena = function () {
    try {
      var r = quinzenaRange(selectedDate), dono = S.user.isOwner;
      var lista = S.appointments.filter(function (a) {
        return a.date >= r.start && a.date <= r.end && a.status === 'realizado' && (dono || a.professionalId === S.user.id);
      }).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
      var total = lista.reduce(function (s, a) { return s + Number(a.price || 0); }, 0);
      var comissoesTotal = lista.reduce(function (s, a) { return s + Number(a.price || 0) * Number(a.commissionPct || 0) / 100; }, 0);
      pages = [];
      curTitle = dono ? 'Fechamento da quinzena - Lumina' : 'Meu fechamento - Lumina';
      curSub = 'Período: ' + quinzenaLabel(selectedDate) + ' (' + fmtDate(r.start) + ' a ' + fmtDate(r.end) + ')';
      novaPagina();
      if (!dono) linhaTexto('Profissional: ' + S.user.name, 12, true);
      linhaTexto((dono ? 'Total do caixa: ' : 'Quanto fez: ') + money(total), 13, true);
      if (dono) {
        linhaTexto('Fica pra casa: ' + money(total - comissoesTotal), 12);
        linhaTexto('Comissões a pagar: ' + money(comissoesTotal), 12);
      } else {
        linhaTexto('Sua comissão (' + S.user.commission + '%): ' + money(comissoesTotal), 12, true);
      }
      linhaTexto('Atendimentos realizados: ' + lista.length, 11);
      if (dono) {
        tituloSecao('Por profissional');
        var w = [230, 110, 60, 115];
        cabecalho(['Profissional', 'Quanto fez', '%', 'Quanto recebe'], w);
        var pros = S.professionals.filter(function (p) { return !p.isOwner; });
        if (!pros.length) linhaTexto('Nenhuma profissional cadastrada.', 11);
        pros.forEach(function (p) {
          var l = lista.filter(function (a) { return a.professionalId === p.id; });
          var fez = l.reduce(function (s, a) { return s + Number(a.price || 0); }, 0);
          var rec = l.reduce(function (s, a) { return s + Number(a.price || 0) * Number(a.commissionPct || 0) / 100; }, 0);
          colunas([p.name, money(fez), p.commission + '%', money(rec)], w);
        });
      }
      tituloSecao('Atendimentos da quinzena');
      if (!lista.length) linhaTexto('Nenhum atendimento realizado nesta quinzena.', 11);
      else if (dono) {
        var wd = [58, 92, 92, 128, 55, 90];
        cabecalho(['Data', 'Profissional', 'Serviço', 'Cliente / telefone', 'Pgto', 'Valor'], wd);
        lista.forEach(function (a) {
          var p = S.professionals.find(function (x) { return x.id === a.professionalId; });
          colunas([fmtDate(a.date).slice(0, 5) + ' ' + a.time, p ? p.name : '-', (S.services.find(function (x) { return x.id === a.serviceId; }) || {}).name || '-', clienteTel(a), a.payment || '-', money(a.price)], wd);
        });
      } else {
        var wp = [65, 130, 165, 60, 95];
        cabecalho(['Data', 'Serviço', 'Cliente / telefone', 'Pgto', 'Valor'], wp);
        lista.forEach(function (a) {
          colunas([fmtDate(a.date).slice(0, 5) + ' ' + a.time, (S.services.find(function (x) { return x.id === a.serviceId; }) || {}).name || '-', clienteTel(a), a.payment || '-', money(a.price)], wp);
        });
      }
      if(dono && window.__FIN){var F=window.__FIN,finIn=function(v){var d=String(v||'').slice(0,10);return d>=r.start&&d<=r.end;},finSum=function(a){return a.reduce(function(s,x){return s+(Number(x.amount)||0);},0);};var fSales=F.sales.filter(function(s){return finIn(s.sale_date||s.created_at);}),fPacks=F.packages.filter(function(s){return finIn(s.created_at);}),fRec=F.bills.filter(function(b){return b.kind==='receber'&&b.status==='recebido'&&finIn(b.due_date);}),fPag=F.bills.filter(function(b){return b.kind==='pagar'&&b.status==='pago'&&finIn(b.due_date);}),fCompras=F.purchases.filter(function(s){return s.status==='pago'&&finIn(s.purchase_date||s.created_at);}),fFixed=F.fixed.filter(function(f){return f.active;}).reduce(function(s,f){return s+(Number(f.amount)||0);},0)/2,fFees=fSales.concat(fPacks).reduce(function(s,x){return s+(Number(x.card_fee)||0);},0),fEntradas=finSum(fSales)+finSum(fPacks)+finSum(fRec),fSaidas=finSum(fPag)+finSum(fCompras)+fFixed+fFees;tituloSecao('Estoque, contas e despesas (dona)');linhaTexto('Venda de produtos: '+money(finSum(fSales))+' | Pacotes/clube: '+money(finSum(fPacks))+' | Contas recebidas: '+money(finSum(fRec)),10);linhaTexto('Contas pagas: '+money(finSum(fPag))+' | Compras/fornecedores: '+money(finSum(fCompras))+' | Despesas fixas (quinzena): '+money(fFixed)+' | Taxas: '+money(fFees),10);linhaTexto('Fluxo de caixa financeiro: entradas '+money(fEntradas)+' - saidas '+money(fSaidas)+' = '+money(fEntradas-fSaidas),11,true);linhaTexto('Estoque atual: '+F.stock.length+' produto(s), valor de revenda '+money(F.stock.reduce(function(s,x){return s+(Number(x.qty)||0)*(Number(x.resale_price)||0);},0)),10);F.bills.slice(0,20).forEach(function(b){linhaTexto((b.kind==='pagar'?'Pagar':'Receber')+': '+b.description+' - '+money(b.amount)+' - vence '+fmtDate(String(b.due_date||'').slice(0,10))+' - '+b.status,9);});} y -= 10;
      linhaTexto('Registros com mais de 90 dias são apagados automaticamente. Guarde este PDF', 9);
      linhaTexto('para manter o histórico da quinzena.', 9);
      var nome = (dono ? 'fechamento-lumina-' : 'meu-fechamento-' + slug(S.user.name) + '-') + r.start + '-a-' + r.end + '.pdf';
      gerarPdf(nome);
      if (window.note) note('PDF gerado: ' + nome);
    } catch (e) { alert('Não foi possível gerar o PDF. Tente de novo.'); }
  };
})();
