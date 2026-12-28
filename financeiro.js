/* Lumina — área da dona: estoque, contas, despesas, fornecedores, pacotes, clientes, WhatsApp e relatório */
(function(){
let D=null;const isOwnerNow=()=>{try{return typeof S!=='undefined'&&!!(S&&S.user&&S.user.isOwner);}catch(e){return false;}};const removeFin=()=>{D=null;window.__FIN=null;const b=document.getElementById('finNavBtn');if(b)b.remove();const p=document.getElementById('finPanel');if(p)p.remove();};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>Number(v)||0;
const brl=v=>'R$ '+n(v).toFixed(2).replace('.',',');
const dstr=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
const today=()=>new Date().toISOString().slice(0,10);
async function load(){if(!isOwnerNow()){removeFin();return false;}try{const r=await fetch('/api/financeiro');if(!r.ok){removeFin();return false;}D=await r.json();window.__FIN=D;return true;}catch(e){return false;}}
async function post(body){const r=await fetch('/api/financeiro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok){alert(j.error||'Erro ao salvar');return;}D=j;window.__FIN=D;render();}
function feeFor(method,amount){const f=D.fees||{};const pct=method==='Cartão de crédito'?n(f.credit_fee):method==='Cartão de débito'?n(f.debit_fee):method==='Pix'?n(f.pix_fee):0;return +(n(amount)*pct/100).toFixed(2);}
function periodRange(kind){const t=new Date();const y=t.getFullYear(),m=t.getMonth();if(kind==='mes')return[new Date(y,m,1),new Date(y,m+1,0)];const d=t.getDate();return d<=15?[new Date(y,m,1),new Date(y,m,15)]:[new Date(y,m,16),new Date(y,m+1,0)];}
function inRange(v,a,b){if(!v)return false;const d=new Date(String(v).slice(0,10)+'T12:00:00');return d>=a&&d<=b;}
function totals(kind){const[a,b]=periodRange(kind);
 const sales=D.sales.filter(s=>inRange(s.sale_date||s.created_at,a,b));
 const packs=D.packages.filter(p=>inRange(p.created_at,a,b));
 const rec=D.bills.filter(x=>x.kind==='receber'&&x.status==='recebido'&&inRange(x.due_date,a,b));
 const pag=D.bills.filter(x=>x.kind==='pagar'&&x.status==='pago'&&inRange(x.due_date,a,b));
 const compras=D.purchases.filter(p=>p.status==='pago'&&inRange(p.purchase_date||p.created_at,a,b));
 const fixed=D.fixed.filter(f=>f.active).reduce((s,f)=>s+n(f.amount),0)*(kind==='mes'?1:0.5);
 const fees=sales.reduce((s,x)=>s+n(x.card_fee),0)+packs.reduce((s,x)=>s+n(x.card_fee),0);
 const entradas=sales.reduce((s,x)=>s+n(x.amount),0)+packs.reduce((s,x)=>s+n(x.amount),0)+rec.reduce((s,x)=>s+n(x.amount),0);
 const saidas=pag.reduce((s,x)=>s+n(x.amount),0)+compras.reduce((s,x)=>s+n(x.amount),0)+fixed+fees;
 return{sales:sales.reduce((s,x)=>s+n(x.amount),0),packs:packs.reduce((s,x)=>s+n(x.amount),0),rec:rec.reduce((s,x)=>s+n(x.amount),0),pag:pag.reduce((s,x)=>s+n(x.amount),0),compras:compras.reduce((s,x)=>s+n(x.amount),0),fixed,fees,entradas,saidas,saldo:entradas-saidas};}
const inp='width:100%;padding:10px;border:1px solid #4a3a1f;border-radius:10px;margin:4px 0;background:#211a12;color:#f7ecd2;box-sizing:border-box';
const btn='background:linear-gradient(135deg,#e6c87a,#c9a24b);color:#171310;border:0;border-radius:10px;padding:10px 14px;font-weight:700;cursor:pointer;margin:4px 4px 4px 0';
const btn2='background:#211a12;color:#e6c87a;border:1px solid #c9a24b;border-radius:10px;padding:8px 12px;font-weight:700;cursor:pointer;margin:4px 4px 4px 0';
const card='background:#171310;border:1px solid #4a3a1f;color:#f7ecd2;box-shadow:0 8px 24px rgba(0,0,0,.35);border-radius:16px;padding:16px;margin:14px 0';
const row='display:flex;justify-content:space-between;gap:8px;align-items:center;border-bottom:1px solid #2a2118;padding:8px 0;flex-wrap:wrap';
const methods=['Pix','Dinheiro','Cartão de crédito','Cartão de débito'];
const mOpts=sel=>methods.map(m=>`<option ${m===sel?'selected':''}>${m}</option>`).join('');
function reportHtml(kind){const t=totals(kind);const[a,b]=periodRange(kind);
 return `<h3>Relatório ${kind==='mes'?'do mês':'da quinzena'} (${a.toLocaleDateString('pt-BR')} a ${b.toLocaleDateString('pt-BR')})</h3>
 <p>Venda de produtos: <b>${brl(t.sales)}</b><br>Pacotes/clube: <b>${brl(t.packs)}</b><br>Contas recebidas: <b>${brl(t.rec)}</b><br>Total entradas: <b>${brl(t.entradas)}</b></p>
 <p>Contas pagas: <b>${brl(t.pag)}</b><br>Compras/fornecedores: <b>${brl(t.compras)}</b><br>Contas fixas${kind==='mes'?'':' (metade da quinzena)'}: <b>${brl(t.fixed)}</b><br>Taxas de cartão/Pix: <b>${brl(t.fees)}</b><br>Total saídas: <b>${brl(t.saidas)}</b></p>
 <p style="font-size:18px">Saldo do fluxo de caixa: <b>${brl(t.saldo)}</b></p>`;}
function render(){if(!isOwnerNow()){removeFin();return;}
 let p=document.getElementById('finPanel');if(!p){p=document.createElement('div');p.id='finPanel';p.style.cssText='position:fixed;inset:0;overflow:auto;background:radial-gradient(1200px 600px at 50% -10%,#2a2118,#0d0b09);color:#f7ecd2;z-index:9999;padding:16px;font-family:system-ui';document.body.appendChild(p);}
 const low=D.stock.filter(s=>n(s.qty)<=n(s.min_qty));
 const stockCost=D.stock.reduce((s,x)=>s+n(x.qty)*n(x.cost),0),stockResale=D.stock.reduce((s,x)=>s+n(x.qty)*n(x.resale_price),0);
 const fixedTotal=D.fixed.filter(f=>f.active).reduce((s,f)=>s+n(f.amount),0);
 const upcoming=D.appointments.filter(a=>a.status==='agendado'&&String(a.date).slice(0,10)>=today()&&a.client_phone);
 const link=location.origin+'/agendar.html';
 p.innerHTML=`<div style="max-width:760px;margin:0 auto">
 <button id="finClose" style="${btn2}">← Voltar</button>
 <h2>📦 Estoque, contas e financeiro <small>(só dona)</small></h2><div><button style="${btn}" data-goto="finEstoque">📦 Estoque</button><button style="${btn}" data-goto="finContas">🧾 Contas a pagar</button><button style="${btn}" data-goto="finFixas">🏠 Contas fixas</button></div>
 <div style="${card}"><h3>🔗 Agendamento online pelo link</h3><p>Envie para as clientes:</p><input readonly value="${link}" style="${inp}" onclick="this.select()"><button style="${btn}" data-act="copyLink">Copiar link</button></div>
 <div style="${card}"><h3>💰 Fluxo de caixa e relatório (contador)</h3>${reportHtml('quinzena')}${reportHtml('mes')}<button style="${btn}" data-act="pdf">Gerar PDF do relatório</button></div>
 <div id="finEstoque" style="${card}"><h3>📦 Estoque</h3><p>Valor em custo: <b>${brl(stockCost)}</b> · revenda: <b>${brl(stockResale)}</b>${low.length?` · ⚠️ baixo estoque: <b>${low.map(s=>esc(s.name)).join(', ')}</b>`:''}</p>
 <form data-form="saveStock"><input name="name" required placeholder="Produto" style="${inp}"><input name="qty" type="number" step="any" placeholder="Quantidade" style="${inp}"><input name="min_qty" type="number" step="any" placeholder="Estoque mínimo" style="${inp}"><input name="cost" type="number" step="any" placeholder="Custo R$" style="${inp}"><input name="resale_price" type="number" step="any" placeholder="Preço de revenda R$" style="${inp}"><button style="${btn}">Adicionar produto</button></form>
 ${D.stock.map(s=>`<div style="${row}"><span><b>${esc(s.name)}</b> · ${n(s.qty)} un (mín ${n(s.min_qty)}) · custo ${brl(s.cost)} · revenda ${brl(s.resale_price)}${n(s.qty)<=n(s.min_qty)?' ⚠️':''}</span><span><button style="${btn2}" data-act="move" data-kind="entrada" data-id="${s.id}">+ Entrada</button><button style="${btn2}" data-act="move" data-kind="saida" data-id="${s.id}">− Saída</button><button style="${btn}" data-act="sell" data-id="${s.id}" data-price="${n(s.resale_price)}">Vender</button><button style="${btn2}" data-act="del" data-action="deleteStock" data-id="${s.id}">Excluir</button></span></div>`).join('')||'<p>Nenhum produto.</p>'}
 <h4>Vendas recentes</h4>${D.sales.slice(0,10).map(s=>`<div style="${row}"><span>${dstr(s.sale_date)} · ${esc(s.item_name)} x${n(s.qty)} · ${esc(s.payment_method)}${n(s.card_fee)?' · taxa '+brl(s.card_fee):''}</span><b>${brl(s.amount)}</b></div>`).join('')||'<p>Nenhuma venda.</p>'}</div>
 <div id="finContas" style="${card}"><h3>🧾 Contas a pagar e a receber</h3>
 <form data-form="saveBill"><select name="kind" style="${inp}"><option value="pagar">A pagar</option><option value="receber">A receber</option></select><input name="description" required placeholder="Descrição" style="${inp}"><input name="amount" type="number" step="any" required placeholder="Valor R$" style="${inp}"><input name="due_date" type="date" style="${inp}"><select name="status" style="${inp}"><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="recebido">Recebido</option></select><select name="payment_method" style="${inp}">${mOpts()}</select><button style="${btn}">Lançar conta</button></form>
 ${D.bills.map(b=>`<div style="${row}"><span>${b.kind==='pagar'?'🔴 Pagar':'🟢 Receber'} · <b>${esc(b.description)}</b> · vence ${dstr(b.due_date)} · ${esc(b.status)}</span><span><b>${brl(b.amount)}</b> <button style="${btn2}" data-act="toggleBill" data-id="${b.id}">${b.status==='pendente'?(b.kind==='pagar'?'Marcar pago':'Marcar recebido'):'Reabrir'}</button><button style="${btn2}" data-act="del" data-action="deleteBill" data-id="${b.id}">Excluir</button></span></div>`).join('')||'<p>Nenhuma conta.</p>'}</div>
 <div id="finFixas" style="${card}"><h3>🏠 Contas fixas mensais</h3><p>Total mensal recorrente: <b>${brl(fixedTotal)}</b></p>
 <form data-form="saveFixed"><input name="description" required placeholder="Ex.: aluguel, luz, internet" style="${inp}"><input name="amount" type="number" step="any" required placeholder="Valor mensal R$" style="${inp}"><input name="due_day" type="number" min="1" max="31" placeholder="Dia do vencimento" style="${inp}"><button style="${btn}">Adicionar conta fixa</button></form>
 ${D.fixed.map(f=>`<div style="${row}"><span><b>${esc(f.description)}</b> · todo dia ${f.due_day}</span><span><b>${brl(f.amount)}/mês</b> <button style="${btn2}" data-act="del" data-action="deleteFixed" data-id="${f.id}">Excluir</button></span></div>`).join('')||'<p>Nenhuma conta fixa.</p>'}</div>
 <div style="${card}"><h3>🚚 Fornecedores e compras</h3>
 <form data-form="saveSupplier"><input name="name" required placeholder="Fornecedor" style="${inp}"><input name="phone" placeholder="WhatsApp" style="${inp}"><input name="note" placeholder="Observação" style="${inp}"><button style="${btn}">Adicionar fornecedor</button></form>
 ${D.suppliers.map(s=>`<div style="${row}"><span><b>${esc(s.name)}</b> ${esc(s.phone||'')} ${esc(s.note||'')}</span><button style="${btn2}" data-act="del" data-action="deleteSupplier" data-id="${s.id}">Excluir</button></div>`).join('')}
 <h4>Nova compra (entra no estoque e, se pendente, vira conta a pagar)</h4>
 <form data-form="savePurchase"><select name="supplier_id" style="${inp}"><option value="">Fornecedor…</option>${D.suppliers.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select><select name="item_id" style="${inp}"><option value="">Produto do estoque…</option>${D.stock.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select><input name="description" required placeholder="Descrição da compra" style="${inp}"><input name="qty" type="number" step="any" placeholder="Quantidade" style="${inp}"><input name="amount" type="number" step="any" placeholder="Valor total R$" style="${inp}"><input name="purchase_date" type="date" value="${today()}" style="${inp}"><select name="status" style="${inp}"><option value="pago">Pago</option><option value="pendente">Pendente (conta a pagar)</option></select><button style="${btn}">Lançar compra</button></form>
 ${D.purchases.slice(0,15).map(x=>`<div style="${row}"><span>${dstr(x.purchase_date)} · <b>${esc(x.description)}</b> x${n(x.qty)} · ${esc(x.status)}</span><span><b>${brl(x.amount)}</b> <button style="${btn2}" data-act="del" data-action="deletePurchase" data-id="${x.id}">Excluir</button></span></div>`).join('')}</div>
 <div style="${card}"><h3>🎟️ Pacotes / clube (saldo de sessões)</h3>
 <form data-form="savePackage"><input name="client_name" required placeholder="Cliente" style="${inp}"><input name="phone" placeholder="WhatsApp" style="${inp}"><input name="service" placeholder="Serviço do pacote" style="${inp}"><input name="total_sessions" type="number" min="1" placeholder="Sessões" style="${inp}"><input name="amount" type="number" step="any" placeholder="Valor R$" style="${inp}"><select name="payment_method" style="${inp}">${mOpts()}</select><button style="${btn}">Vender pacote</button></form>
 ${D.packages.map(x=>{const saldo=n(x.total_sessions)-n(x.used_sessions);return `<div style="${row}"><span><b>${esc(x.client_name)}</b> · ${esc(x.service)} · saldo <b>${saldo}</b>/${n(x.total_sessions)} sessões · ${brl(x.amount)} ${esc(x.payment_method)}</span><span><button style="${btn}" data-act="usePack" data-id="${x.id}" ${saldo<=0?'disabled':''}>Usar 1 sessão</button><button style="${btn2}" data-act="del" data-action="deletePackage" data-id="${x.id}">Excluir</button></span></div>`;}).join('')||'<p>Nenhum pacote.</p>'}</div>
 <div style="${card}"><h3>👩 Ficha de clientes (histórico e aniversário)</h3>
 <form data-form="saveClient"><input name="name" required placeholder="Nome" style="${inp}"><input name="phone" placeholder="WhatsApp" style="${inp}"><label>Aniversário <input name="birthday" type="date" style="${inp}"></label><input name="note" placeholder="Observações (preferências, alergias…)" style="${inp}"><button style="${btn}">Salvar cliente</button></form>
 ${D.clients.map(c=>{const hist=D.appointments.filter(a=>(c.phone&&a.client_phone===c.phone)||String(a.client_name||'').toLowerCase()===String(c.name).toLowerCase());const last=hist[0];const wa=c.phone?`https://wa.me/55${String(c.phone).replace(/\D/g,'')}?text=${encodeURIComponent('Oi '+c.name+'! Sentimos sua falta no Lumina 💅 Que tal agendar seu retorno? '+link)}`:'';return `<div style="${row}"><span><b>${esc(c.name)}</b> ${esc(c.phone||'')} ${c.birthday?'· 🎂 '+dstr(c.birthday):''}<br><small>${hist.length} atendimento(s)${last?' · último: '+esc(last.service_name||'')+' em '+dstr(last.date):''} ${esc(c.note||'')}</small></span><span>${wa?`<a href="${wa}" target="_blank" rel="noopener" style="${btn2};text-decoration:none;display:inline-block">WhatsApp retorno</a>`:''}<button style="${btn2}" data-act="del" data-action="deleteClient" data-id="${c.id}">Excluir</button></span></div>`;}).join('')||'<p>Nenhuma cliente na ficha.</p>'}</div>
 <div style="${card}"><h3>💬 Lembrete WhatsApp (um a um)</h3>
 ${upcoming.slice(0,30).map(a=>{const wa=`https://wa.me/55${String(a.client_phone).replace(/\D/g,'')}?text=${encodeURIComponent('Oi '+a.client_name+'! Lembrete do seu horário no Lumina: '+esc(a.service_name||'')+' em '+dstr(a.date)+' às '+String(a.time||'').slice(0,5)+'. Te esperamos! 💅')}`;return `<div style="${row}"><span><b>${esc(a.client_name)}</b> · ${esc(a.service_name||'')} · ${dstr(a.date)} ${String(a.time||'').slice(0,5)}</span><a href="${wa}" target="_blank" rel="noopener" style="${btn};text-decoration:none">Enviar lembrete</a></div>`;}).join('')||'<p>Nenhum agendamento futuro com WhatsApp.</p>'}</div>
 <div style="${card}"><h3>💳 Formas de pagamento e taxa de cartão</h3>
 <form data-form="saveFees"><label>Crédito % <input name="credit_fee" type="number" step="any" value="${n(D.fees&&D.fees.credit_fee)}" style="${inp}"></label><label>Débito % <input name="debit_fee" type="number" step="any" value="${n(D.fees&&D.fees.debit_fee)}" style="${inp}"></label><label>Pix % <input name="pix_fee" type="number" step="any" value="${n(D.fees&&D.fees.pix_fee)}" style="${inp}"></label><button style="${btn}">Salvar taxas</button></form>
 <p><small>A taxa é calculada e descontada no relatório nas vendas de produtos e pacotes.</small></p></div>
 </div>`;
 p.querySelector('#finClose').onclick=()=>p.remove();p.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>{const el=document.getElementById(b.dataset.goto);if(el)el.scrollIntoView({behavior:'smooth'});});
 p.querySelectorAll('form[data-form]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const o=Object.fromEntries(new FormData(f).entries());o.action=f.dataset.form;if(o.action==='savePackage')o.card_fee=feeFor(o.payment_method,o.amount);await post(o);});
 p.querySelectorAll('[data-act]').forEach(el=>el.onclick=async()=>{const act=el.dataset.act,id=Number(el.dataset.id);
  if(act==='copyLink'){try{await navigator.clipboard.writeText(link);alert('Link copiado!');}catch(e){prompt('Copie o link:',link);}}
  else if(act==='pdf'){const w=window.open('','_blank');w.document.write('<html><head><title>Relatório Lumina</title></head><body style="font-family:system-ui;padding:24px"><h2>Agenda e Caixa Lumina — relatório para o contador</h2>'+reportHtml('quinzena')+reportHtml('mes')+'<h3>Estoque</h3>'+D.stock.map(s=>'<p>'+esc(s.name)+': '+n(s.qty)+' un · custo '+brl(s.cost)+' · revenda '+brl(s.resale_price)+'</p>').join('')+'<h3>Contas</h3>'+D.bills.map(b=>'<p>'+(b.kind==='pagar'?'Pagar':'Receber')+' · '+esc(b.description)+' · '+brl(b.amount)+' · vence '+dstr(b.due_date)+' · '+esc(b.status)+'</p>').join('')+'<h3>Contas fixas mensais</h3>'+D.fixed.map(f=>'<p>'+esc(f.description)+' · '+brl(f.amount)+' · dia '+f.due_day+'</p>').join('')+'</body></html>');w.document.close();w.focus();w.print();}
  else if(act==='del'){if(confirm('Excluir este item?'))await post({action:el.dataset.action,id});}
  else if(act==='move'){const q=prompt('Quantidade de '+(el.dataset.kind==='entrada'?'entrada':'saída')+':','1');if(q)await post({action:'stockMove',item_id:id,kind:el.dataset.kind,qty:q});}
  else if(act==='sell'){const q=prompt('Quantidade vendida:','1');if(!q)return;const method=prompt('Forma de pagamento (Pix, Dinheiro, Cartão de crédito, Cartão de débito):','Pix')||'Pix';const amount=n(q)*n(el.dataset.price);await post({action:'sellProduct',item_id:id,qty:q,amount,payment_method:method,card_fee:feeFor(method,amount)});}
  else if(act==='toggleBill'){const b=D.bills.find(x=>x.id===id);if(b)await post({action:'saveBill',id:b.id,kind:b.kind,description:b.description,amount:b.amount,due_date:b.due_date?String(b.due_date).slice(0,10):'',payment_method:b.payment_method,status:b.status==='pendente'?(b.kind==='pagar'?'pago':'recebido'):'pendente'});}
  else if(act==='usePack'){await post({action:'usePackage',id});}
 });
}
function inject(){if(!isOwnerNow()){removeFin();return;}
 if(!D||document.getElementById('finNavBtn'))return;
 const btns=[...document.querySelectorAll('button')];
 const ajustes=btns.find(b=>/Ajustes/.test(b.textContent));
 if(!ajustes||!ajustes.parentElement)return;
 const b=document.createElement('button');b.id='finNavBtn';b.textContent='📦 Estoque';b.className=ajustes.className;b.onclick=async()=>{await load();render();};
 ajustes.parentElement.insertBefore(b,ajustes);
}
new MutationObserver(()=>{if(isOwnerNow()){if(D)inject();}else removeFin();}).observe(document.body,{childList:true,subtree:true});let tries=0;const boot=async()=>{if(await load()){inject();setInterval(async()=>{if(await load())inject();else removeFin();},60000);}else if(++tries<24)setTimeout(boot,5000);else setInterval(async()=>{if(isOwnerNow()&&await load())inject();},5000);};boot();
})();
