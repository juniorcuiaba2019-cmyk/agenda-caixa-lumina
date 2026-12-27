import { neon } from '@neondatabase/serverless';
const sql=neon(process.env.DATABASE_URL);
export default async function handler(req,res){
 try{
  if(req.method==='GET'){
   const services=await sql`SELECT id,name,price,duration_min FROM services WHERE active=true ORDER BY name`;
   const professionals=await sql`SELECT id,name,role FROM users WHERE active=true ORDER BY is_owner DESC,name`;
   return res.json({services,professionals});
  }
  const b=req.body||{};
  const name=String(b.client_name||'').trim().slice(0,120);
  const phone=String(b.client_phone||'').replace(/\D/g,'').slice(0,20);
  const date=String(b.date||'');const time=String(b.time||'');
  if(!name||phone.length<10||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return res.status(400).json({error:'Preencha nome, WhatsApp, data e horário'});
  const svc=(await sql`SELECT * FROM services WHERE id=${Number(b.service_id)||0} AND active=true`)[0];
  const prof=(await sql`SELECT * FROM users WHERE id=${Number(b.professional_id)||0} AND active=true`)[0];
  if(!svc||!prof)return res.status(400).json({error:'Escolha serviço e profissional'});
  const clash=await sql`SELECT id FROM appointments WHERE professional_id=${prof.id} AND date=${date} AND time=${time} AND status='agendado'`;
  if(clash.length)return res.status(409).json({error:'Horário já ocupado, escolha outro'});
  await sql`INSERT INTO appointments(professional_id,service_id,service_name,client_name,client_phone,date,time,price,commission_pct,payment,status,created_by) VALUES(${prof.id},${svc.id},${svc.name},${name},${phone},${date},${time},${svc.price},${prof.commission_pct||0},'Pix','agendado',${prof.id})`;
  return res.json({ok:true});
 }catch(e){console.error(e);return res.status(500).json({error:'Erro ao agendar'});}
}
