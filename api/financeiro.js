import { neon } from '@neondatabase/serverless';import { createHash } from 'crypto';
const sql = neon(process.env.DATABASE_URL);
const num=(v,d=0)=>{const n=Number(String(v??'').replace(',','.'));return Number.isFinite(n)?n:d};
const str=(v,m=200)=>String(v??'').trim().slice(0,m);
async function ensure(){
 await sql`CREATE TABLE IF NOT EXISTS stock_items(id SERIAL PRIMARY KEY,name TEXT NOT NULL,qty NUMERIC NOT NULL DEFAULT 0,min_qty NUMERIC NOT NULL DEFAULT 0,cost NUMERIC NOT NULL DEFAULT 0,resale_price NUMERIC NOT NULL DEFAULT 0,created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS stock_moves(id SERIAL PRIMARY KEY,item_id INT REFERENCES stock_items(id) ON DELETE CASCADE,kind TEXT NOT NULL,qty NUMERIC NOT NULL,note TEXT DEFAULT '',created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS bills(id SERIAL PRIMARY KEY,kind TEXT NOT NULL,description TEXT NOT NULL,amount NUMERIC NOT NULL DEFAULT 0,due_date DATE,status TEXT NOT NULL DEFAULT 'pendente',payment_method TEXT DEFAULT '',created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS fixed_expenses(id SERIAL PRIMARY KEY,description TEXT NOT NULL,amount NUMERIC NOT NULL DEFAULT 0,due_day INT NOT NULL DEFAULT 1,active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS suppliers(id SERIAL PRIMARY KEY,name TEXT NOT NULL,phone TEXT DEFAULT '',note TEXT DEFAULT '',created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS purchases(id SERIAL PRIMARY KEY,supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,item_id INT REFERENCES stock_items(id) ON DELETE SET NULL,description TEXT NOT NULL,qty NUMERIC NOT NULL DEFAULT 0,amount NUMERIC NOT NULL DEFAULT 0,purchase_date DATE,status TEXT NOT NULL DEFAULT 'pago',created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS client_packages(id SERIAL PRIMARY KEY,client_name TEXT NOT NULL,phone TEXT DEFAULT '',service TEXT DEFAULT '',total_sessions INT NOT NULL DEFAULT 1,used_sessions INT NOT NULL DEFAULT 0,amount NUMERIC NOT NULL DEFAULT 0,payment_method TEXT DEFAULT '',card_fee NUMERIC NOT NULL DEFAULT 0,created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS clients(id SERIAL PRIMARY KEY,name TEXT NOT NULL,phone TEXT DEFAULT '',birthday DATE,note TEXT DEFAULT '',created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS product_sales(id SERIAL PRIMARY KEY,item_id INT REFERENCES stock_items(id) ON DELETE SET NULL,item_name TEXT DEFAULT '',qty NUMERIC NOT NULL DEFAULT 1,amount NUMERIC NOT NULL DEFAULT 0,payment_method TEXT DEFAULT '',card_fee NUMERIC NOT NULL DEFAULT 0,sale_date DATE DEFAULT CURRENT_DATE,created_at TIMESTAMPTZ DEFAULT now())`;
 await sql`CREATE TABLE IF NOT EXISTS payment_settings(id INT PRIMARY KEY,credit_fee NUMERIC NOT NULL DEFAULT 0,debit_fee NUMERIC NOT NULL DEFAULT 0,pix_fee NUMERIC NOT NULL DEFAULT 0)`;
 await sql`INSERT INTO payment_settings(id) VALUES(1) ON CONFLICT(id) DO NOTHING`;
}
async function owner(req){
 const cookie=req.headers.cookie||'';const m=cookie.match(/lumina_session=([^;]+)/);if(!m)return null;
 const rows=await sql`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=${createHash('sha256').update(decodeURIComponent(m[1])).digest('hex')} AND s.expires_at>now()`;
 const u=rows[0];return u&&u.is_owner?u:null;
}
async function data(){
 const [stock,moves,bills,fixed,suppliers,purchases,packages,clients,sales,fees,appointments]=await Promise.all([
  sql`SELECT * FROM stock_items ORDER BY name`,sql`SELECT * FROM stock_moves ORDER BY id DESC LIMIT 200`,
  sql`SELECT * FROM bills ORDER BY due_date NULLS LAST,id DESC`,sql`SELECT * FROM fixed_expenses ORDER BY due_day,description`,
  sql`SELECT * FROM suppliers ORDER BY name`,sql`SELECT * FROM purchases ORDER BY id DESC LIMIT 200`,
  sql`SELECT * FROM client_packages ORDER BY id DESC`,sql`SELECT * FROM clients ORDER BY name`,
  sql`SELECT * FROM product_sales ORDER BY id DESC LIMIT 300`,sql`SELECT * FROM payment_settings WHERE id=1`,
  sql`SELECT * FROM appointments ORDER BY id DESC LIMIT 500`]);
 return {stock,moves,bills,fixed,suppliers,purchases,packages,clients,sales,fees:fees[0]||{},appointments};
}
export default async function handler(req,res){
 try{
  await ensure();
  const u=await owner(req);if(!u)return res.status(403).json({error:'Apenas a dona'});
  if(req.method==='GET')return res.json(await data());
  const b=req.body||{};const a=b.action;
  if(a==='saveStock'){const id=num(b.id);if(id)await sql`UPDATE stock_items SET name=${str(b.name)},qty=${num(b.qty)},min_qty=${num(b.min_qty)},cost=${num(b.cost)},resale_price=${num(b.resale_price)} WHERE id=${id}`;else await sql`INSERT INTO stock_items(name,qty,min_qty,cost,resale_price) VALUES(${str(b.name)},${num(b.qty)},${num(b.min_qty)},${num(b.cost)},${num(b.resale_price)})`;}
  else if(a==='deleteStock')await sql`DELETE FROM stock_items WHERE id=${num(b.id)}`;
  else if(a==='stockMove'){const q=Math.abs(num(b.qty));const kind=b.kind==='saida'?'saida':'entrada';await sql`UPDATE stock_items SET qty=GREATEST(0,qty+${kind==='entrada'?q:-q}) WHERE id=${num(b.item_id)}`;await sql`INSERT INTO stock_moves(item_id,kind,qty,note) VALUES(${num(b.item_id)},${kind},${q},${str(b.note)})`;}
  else if(a==='sellProduct'){const items=await sql`SELECT * FROM stock_items WHERE id=${num(b.item_id)}`;const it=items[0];if(!it)return res.status(400).json({error:'Produto não encontrado'});const q=Math.max(0,num(b.qty,1));const amount=num(b.amount)||q*num(it.resale_price);await sql`UPDATE stock_items SET qty=GREATEST(0,qty-${q}) WHERE id=${it.id}`;await sql`INSERT INTO stock_moves(item_id,kind,qty,note) VALUES(${it.id},'saida',${q},'Venda')`;await sql`INSERT INTO product_sales(item_id,item_name,qty,amount,payment_method,card_fee) VALUES(${it.id},${it.name},${q},${amount},${str(b.payment_method,40)},${num(b.card_fee)})`;}
  else if(a==='saveBill'){const id=num(b.id);const kind=b.kind==='receber'?'receber':'pagar';const status=['pendente','pago','recebido'].includes(b.status)?b.status:'pendente';if(id)await sql`UPDATE bills SET kind=${kind},description=${str(b.description)},amount=${num(b.amount)},due_date=${b.due_date||null},status=${status},payment_method=${str(b.payment_method,40)} WHERE id=${id}`;else await sql`INSERT INTO bills(kind,description,amount,due_date,status,payment_method) VALUES(${kind},${str(b.description)},${num(b.amount)},${b.due_date||null},${status},${str(b.payment_method,40)})`;}
  else if(a==='deleteBill')await sql`DELETE FROM bills WHERE id=${num(b.id)}`;
  else if(a==='saveFixed'){const id=num(b.id);const day=Math.min(31,Math.max(1,num(b.due_day,1)));if(id)await sql`UPDATE fixed_expenses SET description=${str(b.description)},amount=${num(b.amount)},due_day=${day},active=${b.active!==false} WHERE id=${id}`;else await sql`INSERT INTO fixed_expenses(description,amount,due_day,active) VALUES(${str(b.description)},${num(b.amount)},${day},${b.active!==false})`;}
  else if(a==='deleteFixed')await sql`DELETE FROM fixed_expenses WHERE id=${num(b.id)}`;
  else if(a==='saveSupplier'){const id=num(b.id);if(id)await sql`UPDATE suppliers SET name=${str(b.name)},phone=${str(b.phone,40)},note=${str(b.note)} WHERE id=${id}`;else await sql`INSERT INTO suppliers(name,phone,note) VALUES(${str(b.name)},${str(b.phone,40)},${str(b.note)})`;}
  else if(a==='deleteSupplier')await sql`DELETE FROM suppliers WHERE id=${num(b.id)}`;
  else if(a==='savePurchase'){const q=num(b.qty);await sql`INSERT INTO purchases(supplier_id,item_id,description,qty,amount,purchase_date,status) VALUES(${num(b.supplier_id)||null},${num(b.item_id)||null},${str(b.description)},${q},${num(b.amount)},${b.purchase_date||null},${str(b.status,20)||'pago'})`;if(num(b.item_id)&&q>0){await sql`UPDATE stock_items SET qty=qty+${q} WHERE id=${num(b.item_id)}`;await sql`INSERT INTO stock_moves(item_id,kind,qty,note) VALUES(${num(b.item_id)},'entrada',${q},'Compra')`;}if(b.status==='pendente')await sql`INSERT INTO bills(kind,description,amount,due_date,status) VALUES('pagar',${'Compra: '+str(b.description)},${num(b.amount)},${b.purchase_date||null},'pendente')`;}
  else if(a==='deletePurchase')await sql`DELETE FROM purchases WHERE id=${num(b.id)}`;
  else if(a==='savePackage'){const id=num(b.id);if(id)await sql`UPDATE client_packages SET client_name=${str(b.client_name)},phone=${str(b.phone,40)},service=${str(b.service)},total_sessions=${Math.max(1,num(b.total_sessions,1))},used_sessions=${Math.max(0,num(b.used_sessions))},amount=${num(b.amount)},payment_method=${str(b.payment_method,40)},card_fee=${num(b.card_fee)} WHERE id=${id}`;else await sql`INSERT INTO client_packages(client_name,phone,service,total_sessions,used_sessions,amount,payment_method,card_fee) VALUES(${str(b.client_name)},${str(b.phone,40)},${str(b.service)},${Math.max(1,num(b.total_sessions,1))},0,${num(b.amount)},${str(b.payment_method,40)},${num(b.card_fee)})`;}
  else if(a==='usePackage')await sql`UPDATE client_packages SET used_sessions=LEAST(total_sessions,used_sessions+1) WHERE id=${num(b.id)}`;
  else if(a==='deletePackage')await sql`DELETE FROM client_packages WHERE id=${num(b.id)}`;
  else if(a==='saveClient'){const id=num(b.id);if(id)await sql`UPDATE clients SET name=${str(b.name)},phone=${str(b.phone,40)},birthday=${b.birthday||null},note=${str(b.note,500)} WHERE id=${id}`;else await sql`INSERT INTO clients(name,phone,birthday,note) VALUES(${str(b.name)},${str(b.phone,40)},${b.birthday||null},${str(b.note,500)})`;}
  else if(a==='deleteClient')await sql`DELETE FROM clients WHERE id=${num(b.id)}`;
  else if(a==='saveFees')await sql`UPDATE payment_settings SET credit_fee=${num(b.credit_fee)},debit_fee=${num(b.debit_fee)},pix_fee=${num(b.pix_fee)} WHERE id=1`;
  else return res.status(400).json({error:'Ação inválida'});
  return res.json(await data());
 }catch(e){console.error(e);return res.status(500).json({error:'Erro no financeiro'});}
}
