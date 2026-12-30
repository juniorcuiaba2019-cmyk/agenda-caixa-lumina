import { neon } from '@neondatabase/serverless';
import crypto from 'crypto';
const sql=neon(process.env.DATABASE_URL);
const sha=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
function cookies(req){const o={};String(req.headers.cookie||'').split(';').forEach(p=>{const i=p.indexOf('=');if(i>0)o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())});return o}
async function owner(req){const t=cookies(req).lumina_session;if(!t)return null;const r=await sql`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=${sha(t)} AND s.expires_at>now()`;const u=r[0];return u&&u.is_owner?u:null}
async function ensure(){
 await sql`CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY,value text)`;
 await sql`CREATE TABLE IF NOT EXISTS client_packages(id serial PRIMARY KEY,client_name text,phone text,service_name text,total_sessions int,used_sessions int DEFAULT 0,amount numeric,payment text,created_at timestamptz DEFAULT now())`;
 await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS client_name text`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS phone text`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS service_name text`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS total_sessions int`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS used_sessions int DEFAULT 0`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS amount numeric`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS payment text`;await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS validade date`;
 await sql`ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS sale_appointment_id int`;
 await sql`CREATE TABLE IF NOT EXISTS trio_package_uses(id serial PRIMARY KEY,package_id int,appointment_id int,created_at timestamptz DEFAULT now())`;
 await sql`ALTER TABLE services ADD COLUMN IF NOT EXISTS duration_min int DEFAULT 60`;
}
function ymd(d){return d.toISOString().slice(0,10)}
async function data(){
 const set=await sql`SELECT key,value FROM settings WHERE key IN ('trio_online_enabled','trio_online_lead_hours')`;
 const m={};set.forEach(r=>m[r.key]=r.value);
 const tom=new Date();tom.setDate(tom.getDate()+1);const tomorrow=ymd(tom);
 const tomorrowAppts=await sql`SELECT a.client_name,a.client_phone AS phone,a.date::text AS date,a.time,a.service_name,u.name AS professional_name FROM appointments a LEFT JOIN users u ON u.id=a.professional_id WHERE a.date=${tomorrow} AND a.status IN ('agendado','pendente') ORDER BY a.time`;
 const rows=await sql`SELECT client_name AS name,max(client_phone) AS phone,max(date)::text AS last_date FROM appointments WHERE client_name IS NOT NULL AND client_name<>'' AND status<>'cancelado' GROUP BY client_name`;
 const today=new Date(ymd(new Date())+'T12:00:00');
 const returnClients=rows.map(r=>({...r,days:Math.floor((today-new Date(r.last_date+'T12:00:00'))/864e5)})).filter(r=>r.days>=30).sort((a,b)=>b.days-a.days);
 const packages=await sql`SELECT id,client_name,phone,service_name,total_sessions,used_sessions,amount::float AS amount,payment,validade::text AS validade FROM client_packages ORDER BY id DESC`;
 const professionals=await sql`SELECT id,name,commission_pct::float AS commission FROM users WHERE is_owner=false ORDER BY name`;
 const services=await sql`SELECT id,name,price::float AS price,COALESCE(duration_min,60) AS duration_min FROM services ORDER BY name`;
 return {online:{enabled:m.trio_online_enabled!=='0',leadHours:Number(m.trio_online_lead_hours||0)},tomorrow,tomorrowAppts,returnClients,packages,professionals,services};
}
export default async function handler(req,res){
 try{
  await ensure();const u=await owner(req);if(!u)return res.status(403).json({error:'Somente a dona'});
  if(req.method==='GET')return res.json(await data());
  const b=req.body||{};
  if(b.action==='saveOnline'){
   await sql`INSERT INTO settings(key,value) VALUES('trio_online_enabled',${b.enabled?'1':'0'}) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`;
   await sql`INSERT INTO settings(key,value) VALUES('trio_online_lead_hours',${String(Math.max(0,Math.min(720,Number(b.leadHours)||0)))}) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`;
  }else if(b.action==='sellPackage'){
   const client=String(b.client||'').trim(),sessions=Math.max(1,parseInt(b.sessions)||0),amount=Math.max(0,Number(b.amount)||0);
   if(!client||!amount)return res.status(400).json({error:'Informe cliente e valor do pacote'});
   const today=ymd(new Date());
   const appt=await sql`INSERT INTO appointments(professional_id,service_name,client_name,client_phone,date,time,price,commission_pct,payment,status,created_by) VALUES(${u.id},${'Pacote: '+String(b.service||'')},${client},${String(b.phone||'')},${today},${new Date().toTimeString().slice(0,5)},${amount},0,${String(b.payment||'Pix')},'realizado',${u.id}) RETURNING id`;
   await sql`INSERT INTO client_packages(client_name,phone,service_name,total_sessions,used_sessions,amount,payment,validade,sale_appointment_id) VALUES(${client},${String(b.phone||'')},${String(b.service||'')},${sessions},0,${amount},${String(b.payment||'Pix')},${b.validade||null},${appt[0].id})`;
  }else if(b.action==='usePackage'){
   const p=(await sql`SELECT * FROM client_packages WHERE id=${Number(b.id)}`)[0];
   if(!p)return res.status(404).json({error:'Pacote nao encontrado'});
   if(p.used_sessions>=p.total_sessions)return res.status(400).json({error:'Pacote sem saldo'});
   if(p.validade&&ymd(new Date(p.validade))<ymd(new Date()))return res.status(400).json({error:'Pacote vencido'});
   const prof=(await sql`SELECT * FROM users WHERE id=${Number(b.professionalId)} AND is_owner=false`)[0];
   if(!prof)return res.status(400).json({error:'Escolha a profissional'});
   const sessionValue=Number(p.amount)/p.total_sessions;
   const appt=await sql`INSERT INTO appointments(professional_id,service_name,client_name,client_phone,date,time,price,commission_pct,payment,status,created_by) VALUES(${prof.id},${p.service_name+' (pacote)'},${p.client_name},${p.phone||''},${ymd(new Date())},${new Date().toTimeString().slice(0,5)},${sessionValue},${prof.commission_pct||0},'Pacote','realizado',${u.id}) RETURNING id`;
   await sql`UPDATE client_packages SET used_sessions=used_sessions+1 WHERE id=${p.id}`;
   await sql`INSERT INTO trio_package_uses(package_id,appointment_id) VALUES(${p.id},${appt[0].id})`;
  }else if(b.action==='deletePackage'){
   const p=(await sql`SELECT * FROM client_packages WHERE id=${Number(b.id)}`)[0];
   if(p){
    const uses=await sql`SELECT appointment_id FROM trio_package_uses WHERE package_id=${p.id}`;
    for(const x of uses)await sql`DELETE FROM appointments WHERE id=${x.appointment_id}`;
    if(p.sale_appointment_id)await sql`DELETE FROM appointments WHERE id=${p.sale_appointment_id}`;
    await sql`DELETE FROM trio_package_uses WHERE package_id=${p.id}`;
    await sql`DELETE FROM client_packages WHERE id=${p.id}`;
   }
  }else return res.status(400).json({error:'Acao invalida'});
  return res.json(await data());
 }catch(e){console.error(e);return res.status(500).json({error:'Erro no trio de recorrencia'});}
}
