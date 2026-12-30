import { neon } from '@neondatabase/serverless';
const sql=neon(process.env.DATABASE_URL);
async function cfg(){try{await sql`CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY,value text)`;await sql`ALTER TABLE services ADD COLUMN IF NOT EXISTS duration_min int DEFAULT 60`;const r=await sql`SELECT key,value FROM settings WHERE key IN ('trio_online_enabled','trio_online_lead_hours')`;const m={};r.forEach(x=>m[x.key]=x.value);return{enabled:m.trio_online_enabled!=='0',leadHours:Number(m.trio_online_lead_hours||0)}}catch(e){return{enabled:true,leadHours:0}}}
const mins=t=>{const p=String(t||'').split(':');return (+p[0]||0)*60+(+p[1]||0)};
export default async function handler(req,res){
 try{
  const c=await cfg();
  if(req.method==='GET'){
   if(!c.enabled)return res.json({enabled:false,services:[],professionals:[],error:'Agendamento online indisponivel no momento'});
   const services=await sql`SELECT id,name,price,COALESCE(duration_min,60) AS duration_min FROM services ORDER BY name`;
   const professionals=await sql`SELECT id,name,role FROM users ORDER BY is_owner DESC,name`;
   return res.json({enabled:true,leadHours:c.leadHours,services,professionals});
  }
  if(!c.enabled)return res.status(403).json({error:'Agendamento online indisponivel no momento'});
  const b=req.body||{};
  const name=String(b.client_name||'').trim().slice(0,120);
  const phone=String(b.client_phone||'').replace(/\D/g,'').slice(0,20);
  const date=String(b.date||'');const time=String(b.time||'');
  if(!name||phone.length<10||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return res.status(400).json({error:'Preencha nome, WhatsApp, data e horario'});
  const when=new Date(date+'T'+time+':00-04:00');
  if(when.getTime()<Date.now()+c.leadHours*3600e3)return res.status(400).json({error:'Escolha um horario com pelo menos '+c.leadHours+'h de antecedencia'});
  const svc=(await sql`SELECT * FROM services WHERE id=${Number(b.service_id)||0}`)[0];
  const prof=(await sql`SELECT * FROM users WHERE id=${Number(b.professional_id)||0}`)[0];
  if(!svc||!prof)return res.status(400).json({error:'Escolha servico e profissional'});
  const dur=Number(svc.duration_min||60),start=mins(time),end=start+dur;
  const day=await sql`SELECT a.time,COALESCE(s.duration_min,60) AS dur FROM appointments a LEFT JOIN services s ON s.id=a.service_id WHERE a.professional_id=${prof.id} AND a.date=${date} AND a.status IN ('agendado','pendente','realizado')`;
  const clash=day.some(a=>{const s=mins(a.time);return start<s+Number(a.dur||60)&&s<end});
  if(clash)return res.status(409).json({error:'Horario ja ocupado, escolha outro'});
  await sql`INSERT INTO appointments(professional_id,service_id,service_name,client_name,client_phone,date,time,price,commission_pct,payment,status,created_by) VALUES(${prof.id},${svc.id},${svc.name},${name},${phone},${date},${time},${svc.price||0},${prof.commission_pct||0},'Pix','pendente',${prof.id})`;
  return res.json({ok:true,origem:'online',status:'pendente'});
 }catch(e){console.error(e);return res.status(500).json({error:'Erro ao agendar'});}
}
