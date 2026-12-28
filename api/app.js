const OWNER_EMAIL='contato.jpenergiaprojetos@gmail.com';
import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
const INITIAL_OWNER_CODE = process.env.OWNER_CODE || '';
const SEED_SERVICES = [
  ['Cabelo','Corte'],['Cabelo','Escova'],['Cabelo','Hidratação'],['Cabelo','Progressiva'],['Cabelo','Química em geral'],['Cabelo','Penteado'],
  ['Maquiagem','Maquiagem para eventos'],['Maquiagem','Produção completa'],
  ['Unhas','Manicure'],['Unhas','Pedicure'],['Unhas','Alongamento'],['Unhas','Fibra'],['Unhas','Esmaltação em gel'],['Unhas','SPA dos pés'],
  ['Sobrancelhas & Cílios','Design de sobrancelhas'],['Sobrancelhas & Cílios','Alongamento de cílios'],['Sobrancelhas & Cílios','Micropigmentação'],
  ['Estética','Limpeza de pele'],['Estética','Massagem relaxante'],['Estética','Massagem modeladora'],['Estética','Depilação']
];
const ROLES = ['manicure','pedicure','nail designer','cabeleireira','designer de sobrancelhas','lash designer','maquiadora','esteticista','depiladora','massoterapeuta','podóloga','outra'];

function norm(v){return String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');} function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}
function newPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hashPassword(password, salt) };
}
function checkPassword(password, user) {
  const candidate = Buffer.from(hashPassword(password, user.salt), 'hex');
  const stored = Buffer.from(user.password_hash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}
function publicUser(u) {
  return { id: u.id, name: u.name, role: u.role, isOwner: !!u.is_owner, commission: Number(u.commission), email: u.email || '', mustChangePassword: !!u.must_change_password, whatsapp: u.whatsapp || '' };
}
async function ensureDb() {
  await sql`CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name TEXT NOT NULL, name_key TEXT UNIQUE NOT NULL, role TEXT NOT NULL, is_owner BOOLEAN NOT NULL DEFAULT FALSE, commission NUMERIC NOT NULL DEFAULT 50, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS services (id SERIAL PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, price NUMERIC NOT NULL DEFAULT 0, sort INT NOT NULL DEFAULT 0)`;
  await sql`CREATE TABLE IF NOT EXISTS appointments (id SERIAL PRIMARY KEY, professional_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, service_id INT REFERENCES services(id) ON DELETE SET NULL, service_name TEXT NOT NULL, client_name TEXT NOT NULL DEFAULT '', client_phone TEXT NOT NULL DEFAULT '', date DATE NOT NULL, time TEXT NOT NULL DEFAULT '', price NUMERIC NOT NULL DEFAULT 0, commission_pct NUMERIC NOT NULL DEFAULT 50, payment TEXT NOT NULL DEFAULT 'Pix', status TEXT NOT NULL DEFAULT 'realizado', created_by INT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'realizado'`;   await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS client_phone TEXT NOT NULL DEFAULT ''`;
  await sql`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL)`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`; await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp TEXT NOT NULL DEFAULT ''`; await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE`; await sql`CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email)) WHERE email IS NOT NULL AND email <> ''`; await sql`CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ)`; await sql`DELETE FROM appointments WHERE date < ((now() AT TIME ZONE 'America/Manaus')::date - 90)`; await sql`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`;
  if (INITIAL_OWNER_CODE) {
    await sql`INSERT INTO settings (key, value) VALUES ('owner_code', ${INITIAL_OWNER_CODE}) ON CONFLICT (key) DO NOTHING`;
  }
  const seeded = await sql`SELECT value FROM settings WHERE key = 'services_seeded'`;
  if (!seeded.length) {
    for (let i = 0; i < SEED_SERVICES.length; i++) {
      await sql`INSERT INTO services (category, name, price, sort) VALUES (${SEED_SERVICES[i][0]}, ${SEED_SERVICES[i][1]}, 0, ${i})`;
    }
    await sql`INSERT INTO settings (key, value) VALUES ('services_seeded', '1') ON CONFLICT (key) DO NOTHING`;
  }
}
async function ownerCode() {
  const rows = await sql`SELECT value FROM settings WHERE key = 'owner_code'`;
  return rows[0] ? rows[0].value : INITIAL_OWNER_CODE;
}
function cookieValue(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}
async function sessionUser(req) {
  const token = cookieValue(req, 'lumina_session');
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const rows = await sql`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ${tokenHash} AND s.expires_at > now()`;
  return rows[0] || null;
}
async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await sql`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (${tokenHash}, ${userId}, now() + interval '30 days')`;
  res.setHeader('Set-Cookie', 'lumina_session=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
}
async function bootstrap(user) {
  const services = await sql`SELECT id, category, name, price FROM services ORDER BY sort, id`;
  let professionals;
  let appointments;
  if (user.is_owner) {
    professionals = await sql`SELECT * FROM users ORDER BY is_owner DESC, name`;
    appointments = await sql`SELECT a.id, a.professional_id, a.service_id, a.service_name, a.client_name, a.client_phone, to_char(a.date, 'YYYY-MM-DD') AS date, a.time, a.price, a.commission_pct, a.payment, a.status, u.name AS professional_name FROM appointments a JOIN users u ON u.id = a.professional_id ORDER BY a.date, a.time, a.id`;
  } else {
    professionals = [user];
    appointments = await sql`SELECT a.id, a.professional_id, a.service_id, a.service_name, a.client_name, a.client_phone, to_char(a.date, 'YYYY-MM-DD') AS date, a.time, a.price, a.commission_pct, a.payment, a.status, u.name AS professional_name FROM appointments a JOIN users u ON u.id = a.professional_id WHERE a.professional_id = ${user.id} ORDER BY a.date, a.time, a.id`;
  }
  return {
    user: publicUser(user),
    services: services.map(s => ({ id: s.id, category: s.category, name: s.name, price: Number(s.price) })),
    professionals: professionals.map(publicUser),
    appointments: appointments.filter(a => user.is_owner || (a.status !== 'pendente' && a.status !== 'recusado')).map(a => ({ id: a.id, professionalId: a.professional_id, professionalName: a.professional_name, serviceId: a.service_id, serviceName: a.service_name, clientName: a.client_name, clientPhone: a.client_phone || '', date: a.date, time: a.time, price: Number(a.price), commissionPct: Number(a.commission_pct), payment: a.payment, status: a.status || 'realizado' })),
    ownerCode: null
  };
}
function fail(res, status, message) { return res.status(status).json({ error: message }); }
function cleanStatus(v) { return ['agendado','pendente','recusado','cancelado','falta'].includes(v) ? v : 'realizado'; } function cleanPhone(v) { return String(v || '').replace(/[^0-9+()\- ]/g, '').trim().slice(0, 30); }

function cleanEmail(v) { const e = String(v || '').trim().toLowerCase(); if (!e) return ''; return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; } async function sendResetEmail(email, name, link) { const key = process.env.BREVO_API_KEY; if (!key) throw new Error('BREVO_API_KEY ausente'); const sender = (process.env.EMAIL_FROM || process.env.BREVO_SENDER_EMAIL) || 'app@jpenergiaprojetos.com.br'; const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender: { name: 'Agenda e Caixa Lumina', email: sender }, to: [{ email, name }], subject: 'Redefinir sua senha - Agenda e Caixa Lumina', htmlContent: '<p>Olá, ' + name + '.</p><p>Recebemos um pedido para redefinir sua senha no Agenda e Caixa Lumina.</p><p><a href="' + link + '">Clique aqui para criar uma senha nova</a></p><p>O link vale por 1 hora e só pode ser usado uma vez. Se você não pediu, ignore este e-mail.</p>', textContent: 'Para criar uma senha nova no Agenda e Caixa Lumina, abra este link (vale por 1 hora, uso único): ' + link }) }); if (!r.ok) throw new Error('Brevo ' + r.status); } async function createUser({ name, role, isOwner, commission, password, email, mustChangePassword, whatsapp }) {
  const cleanName = String(name || '').trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) throw new Error('Informe o nome.');
  if (!password || String(password).length < 4) throw new Error('A senha precisa ter pelo menos 4 caracteres.');
  const cleanEmailValue = cleanEmail(email); if (cleanEmailValue === null) throw new Error('Informe um e-mail válido.'); const pw = newPassword(password);
  const rows = await sql`INSERT INTO users (name, name_key, role, is_owner, commission, password_hash, salt, email, must_change_password, whatsapp) VALUES (${cleanName}, ${cleanName.toLowerCase()}, ${role}, ${!!isOwner}, ${commission}, ${pw.hash}, ${pw.salt}, ${cleanEmailValue || null}, ${!!mustChangePassword}, ${String(whatsapp || '').replace(/\D/g, '')}) RETURNING *`;
  return rows[0];
}

async function ownerResetMigration(){const done=await sql`SELECT value FROM settings WHERE key='owner_email_reset_20261227'`;if(done.length)return;const owners=await sql`SELECT id FROM users WHERE is_owner=true ORDER BY id LIMIT 1`;await sql`DELETE FROM settings WHERE key='owner_code'`;if(owners.length){await sql`UPDATE users SET email=${OWNER_EMAIL} WHERE id=${owners[0].id} AND NOT EXISTS(SELECT 1 FROM users WHERE lower(email)=lower(${OWNER_EMAIL}) AND id<>${owners[0].id})`;await sql`INSERT INTO settings(key,value) VALUES('owner_signup_pending','1') ON CONFLICT(key) DO NOTHING`;}await sql`INSERT INTO settings(key,value) VALUES('owner_email_reset_20261227','1') ON CONFLICT(key) DO UPDATE SET value='1'`;}async function ownerSignupAvailable(){const pend=await sql`SELECT value FROM settings WHERE key='owner_signup_pending'`;const own=await sql`SELECT id FROM users WHERE is_owner=true LIMIT 1`;return pend.length>0||own.length===0;}
export default async function handler(req, res) {
  try {
    await ensureDb();await ownerResetMigration();
    let body = req.body || {};
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const action = body.action || 'bootstrap';
    const user = await sessionUser(req);

    if (action === 'bootstrap') {
      if (!user) return res.json({ user: null, ownerSignupAvailable: await ownerSignupAvailable() });
      return res.json(await bootstrap(user));
    }
    if (action === 'register') {
      const isOwner = !!body.isOwner;if(isOwner){const email=String(body.email||'').trim().toLowerCase();if(email!==OWNER_EMAIL)return fail(res,400,'Use o e-mail cadastrado da dona para fazer o cadastro.');if(!(await ownerSignupAvailable()))return fail(res,409,'O cadastro da dona já foi feito. Entre com e-mail e senha.');const p=newPassword(body.password);const owners=await sql`SELECT * FROM users WHERE is_owner=true ORDER BY id LIMIT 1`;let user;if(owners.length){const rows=await sql`UPDATE users SET email=${OWNER_EMAIL},role='dona',password_hash=${p.hash},salt=${p.salt},must_change_password=false WHERE id=${owners[0].id} RETURNING *`;user=rows[0];}else{const rows=await sql`INSERT INTO users(name,name_key,role,is_owner,commission,password_hash,salt,email,must_change_password) VALUES('Dona','dona','dona',true,0,${p.hash},${p.salt},${OWNER_EMAIL},false) RETURNING *`;user=rows[0];}await sql`DELETE FROM settings WHERE key IN ('owner_signup_pending','owner_code')`;await sql`DELETE FROM password_resets WHERE user_id=${user.id}`;await sql`DELETE FROM sessions WHERE user_id=${user.id}`;await startSession(res,user.id);return res.json(await bootstrap(user));} if (!isOwner) return fail(res, 403, 'O cadastro de profissional é feito pela dona do salão. Peça seu login para ela.');
      if (isOwner) {
        const code = await ownerCode();
        if (String(body.ownerCode || '').trim() !== code && !(await ownerSignupAvailable())) return fail(res, 403, 'Código da dona incorreto.');
      }
      const role = isOwner ? 'dona' : (ROLES.includes(body.role) ? body.role : 'manicure');
      const commission = isOwner ? 0 : (role === 'manicure' ? 60 : 50);
      let created;
      try { created = await createUser({ name: body.name, role, isOwner, commission, password: body.password, email: body.email }); }
      catch (e) {
        if (String(e.message || '').includes('duplicate') || String(e.message || '').includes('unique')) return fail(res, 409, 'Já existe uma conta com esse nome. Entre com sua senha ou use outro nome.');
        return fail(res, 400, e.message);
      }
      await startSession(res, created.id);
      return res.json(await bootstrap(created));
    }
    if (action === 'requestPasswordReset') { const generic = 'Se esse e-mail estiver cadastrado, você receberá um link para criar uma senha nova. Confira também o spam.'; try { const email = cleanEmail(body.email); if (email) { const rows = await sql`SELECT * FROM users WHERE lower(email) = ${email} LIMIT 1`; if (rows[0]) { const token = crypto.randomBytes(32).toString('hex'); const tokenHash = crypto.createHash('sha256').update(token).digest('hex'); await sql`DELETE FROM password_resets WHERE user_id = ${rows[0].id} AND (used_at IS NOT NULL OR expires_at <= now())`; await sql`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (${tokenHash}, ${rows[0].id}, now() + interval '1 hour')`; await sendResetEmail(email, rows[0].name, 'https://' + (req.headers.host || 'agenda-caixa-lumina.vercel.app') + '/?reset=' + token); } } } catch (e) { console.error('requestPasswordReset', e); } return res.json({ ok: true, message: generic }); } if (action === 'resetPassword') { if (!body.password || String(body.password).length < 4) return fail(res, 400, 'A senha precisa ter pelo menos 4 caracteres.'); const tokenHash = crypto.createHash('sha256').update(String(body.token || '')).digest('hex'); const claimed = await sql`UPDATE password_resets SET used_at = now() WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > now() RETURNING user_id`; if (!claimed[0]) return fail(res, 400, 'Este link é inválido ou já expirou. Peça um novo em Esqueci minha senha.'); const pw = newPassword(body.password); await sql`UPDATE users SET password_hash = ${pw.hash}, salt = ${pw.salt}, must_change_password = FALSE WHERE id = ${claimed[0].user_id}`; await sql`UPDATE password_resets SET used_at = now() WHERE user_id = ${claimed[0].user_id} AND used_at IS NULL`; await sql`DELETE FROM sessions WHERE user_id = ${claimed[0].user_id}`;await sql`DELETE FROM settings WHERE key='owner_signup_pending' AND EXISTS(SELECT 1 FROM users WHERE id=${claimed[0].user_id} AND is_owner=true)`; return res.json({ ok: true }); } if (action === 'login') {const identifier=String(body.email||body.name||'').trim();const password=String(body.password||'');let rows;if(identifier.includes('@')){rows=await sql`SELECT * FROM users WHERE lower(email)=${identifier.toLowerCase()} LIMIT 1`;}else{rows=await sql`SELECT * FROM users WHERE name_key=${norm(identifier)} LIMIT 1`;}const user=rows[0];if(!user||!checkPassword(password,user))return fail(res,401,'E-mail/nome ou senha incorretos.');if(user.is_owner&&identifier.toLowerCase()!==OWNER_EMAIL)return fail(res,401,'E-mail/nome ou senha incorretos.');await startSession(res,user.id);return res.json(await bootstrap(user));}if (action === 'logout') {
      const token = cookieValue(req, 'lumina_session');
      if (token) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
      }
      res.setHeader('Set-Cookie', 'lumina_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
      return res.json({ user: null });
    }
    if (action === 'createAppointment') {
      const professionalId = user.is_owner ? Number(body.professionalId) : user.id;
      const pros = await sql`SELECT * FROM users WHERE id = ${professionalId}`;
      if (!pros[0]) return fail(res, 400, 'Escolha a profissional.');
      const svcs = await sql`SELECT * FROM services WHERE id = ${Number(body.serviceId)}`;
      if (!svcs[0]) return fail(res, 400, 'Escolha o serviço.');
      const price = Number(body.price) || 0;
      if (!body.date || price < 0) return fail(res, 400, 'Informe a data do agendamento.');
      await sql`INSERT INTO appointments (professional_id, service_id, service_name, client_name, client_phone, date, time, price, commission_pct, payment, status, created_by) VALUES (${professionalId}, ${svcs[0].id}, ${svcs[0].name}, ${String(body.clientName || '').trim()}, ${cleanPhone(body.clientPhone)}, ${body.date}, ${String(body.time || '')}, ${price}, ${Number(pros[0].commission)}, ${String(body.payment || 'Pix')}, ${cleanStatus(body.status)}, ${user.id})`;
      return res.json(await bootstrap(user));
    }
    if (action === 'updateAppointment') {
      const existing = await sql`SELECT * FROM appointments WHERE id = ${Number(body.id)}`;
      if (!existing[0]) return fail(res, 404, 'Agendamento não encontrado.');
      if (!user.is_owner && existing[0].professional_id !== user.id) return fail(res, 403, 'Você só pode editar os seus próprios agendamentos.');
      const professionalId = user.is_owner ? Number(body.professionalId || existing[0].professional_id) : user.id;
      const pros = await sql`SELECT * FROM users WHERE id = ${professionalId}`;
      if (!pros[0]) return fail(res, 400, 'Escolha a profissional.');
      const svcs = await sql`SELECT * FROM services WHERE id = ${Number(body.serviceId)}`;
      if (!svcs[0]) return fail(res, 400, 'Escolha o serviço.');
      const price = Number(body.price) || 0;
      if (!body.date || price < 0) return fail(res, 400, 'Informe a data do agendamento.');
      await sql`UPDATE appointments SET professional_id = ${professionalId}, service_id = ${svcs[0].id}, service_name = ${svcs[0].name}, client_name = ${String(body.clientName || '').trim()}, client_phone = ${cleanPhone(body.clientPhone)}, date = ${body.date}, time = ${String(body.time || '')}, price = ${price}, commission_pct = ${Number(pros[0].commission)}, payment = ${String(body.payment || 'Pix')}, status = ${cleanStatus(body.status)} WHERE id = ${Number(body.id)}`;
      return res.json(await bootstrap(user));
    }
    if (action === 'confirmPending' || action === 'rejectPending') { if (!user.is_owner) return fail(res, 403, 'Somente a dona pode confirmar ou recusar agendamentos pendentes.'); const novoStatus = action === 'confirmPending' ? 'agendado' : 'recusado'; const upd = await sql`UPDATE appointments SET status = ${novoStatus} WHERE id = ${Number(body.id)} AND status = 'pendente' RETURNING id`; if (!upd[0]) return fail(res, 404, 'Agendamento pendente nao encontrado.'); return res.json(await bootstrap(user)); }     if (action === 'deleteAppointment') {
      if (action === 'deleteAppointment') { if (user.is_owner) await sql`DELETE FROM appointments WHERE id = ${Number(body.id)}`;
      else await sql`DELETE FROM appointments WHERE id = ${Number(body.id)} AND professional_id = ${user.id}`;
      return res.json(await bootstrap(user));
    }
    } if (action === 'updateMyEmail') { const email = cleanEmail(body.email); if (!email) return fail(res, 400, 'Informe um e-mail válido.'); await sql`UPDATE users SET email = ${email} WHERE id = ${user.id}`; const rows = await sql`SELECT * FROM users WHERE id = ${user.id}`; return res.json(await bootstrap(rows[0])); } if (action === 'changeMyPassword') {
      if (!body.password || String(body.password).length < 4) return fail(res, 400, 'A nova senha precisa ter pelo menos 4 caracteres.'); if (checkPassword(body.password, user)) return fail(res, 400, 'Crie uma senha diferente da senha temporária.');
      const pw = newPassword(body.password);
      await sql`UPDATE users SET password_hash = ${pw.hash}, salt = ${pw.salt}, must_change_password = FALSE WHERE id = ${user.id}`; user.must_change_password = false;
      return res.json(await bootstrap(user));
    }
    if (!user.is_owner) return fail(res, 403, 'Somente a dona pode fazer isso.');
    if (action === 'addProfessional') {
      const role = ROLES.includes(body.role) ? body.role : 'manicure';
      const commission = body.commission === '' || body.commission == null ? (role === 'manicure' ? 60 : 50) : Number(body.commission);
      const password = body.password ? String(body.password) : crypto.randomBytes(12).toString('hex');
      try { await createUser({ name: body.name, role, isOwner: false, commission, password, email: body.email, mustChangePassword: true, whatsapp: body.whatsapp }); }
      catch (e) {
        if (String(e.message || '').includes('duplicate') || String(e.message || '').includes('unique')) return fail(res, 409, 'Já existe uma conta com esse nome.');
        return fail(res, 400, e.message);
      }
      return res.json(await bootstrap(user));
    }
    if (action === 'updateProfessional') {
      const cleanName = String(body.name || '').trim().replace(/\s+/g, ' ');
      if (cleanName.length < 2) return fail(res, 400, 'Informe o nome.');
      const role = body.isOwner ? 'dona' : (ROLES.includes(body.role) ? body.role : 'manicure');
      try {
        await sql`UPDATE users SET whatsapp = ${String(body.whatsapp || '').replace(/\D/g, '')}, name = ${cleanName}, name_key = ${cleanName.toLowerCase()}, role = ${role}, commission = ${Number(body.commission) || 0} WHERE id = ${Number(body.id)}`;
      } catch (e) { return fail(res, 409, 'Já existe uma conta com esse nome.'); }
      if (body.email !== undefined) { const em = cleanEmail(body.email); if (em === null) return fail(res, 400, 'Informe um e-mail válido.'); await sql`UPDATE users SET email = ${em || null} WHERE id = ${Number(body.id)}`; } if (body.password) {
        if (String(body.password).length < 4) return fail(res, 400, 'A senha precisa ter pelo menos 4 caracteres.');
        const pw = newPassword(body.password);
        await sql`UPDATE users SET password_hash = ${pw.hash}, salt = ${pw.salt}, must_change_password = ${Number(body.id) !== user.id} WHERE id = ${Number(body.id)}`;
      }
      const me = await sessionUser(req);
      return res.json(await bootstrap(me));
    }
    if (action === 'deleteProfessional') {
      if (Number(body.id) === user.id) return fail(res, 400, 'Use excluir minha conta para remover o seu próprio acesso.');
      await sql`DELETE FROM users WHERE id = ${Number(body.id)}`;
      return res.json(await bootstrap(user));
    }
    if (action === 'addService') {
      if (!String(body.name || '').trim()) return fail(res, 400, 'Informe o nome do serviço.');
      const max = await sql`SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM services`;
      await sql`INSERT INTO services (category, name, price, sort) VALUES (${String(body.category || 'Outros').trim() || 'Outros'}, ${String(body.name).trim()}, ${Number(body.price) || 0}, ${max[0].next})`;
      return res.json(await bootstrap(user));
    }
    if (action === 'updateService') {
      if (!String(body.name || '').trim()) return fail(res, 400, 'Informe o nome do serviço.');
      await sql`UPDATE services SET category = ${String(body.category || 'Outros').trim() || 'Outros'}, name = ${String(body.name).trim()}, price = ${Number(body.price) || 0} WHERE id = ${Number(body.id)}`;
      return res.json(await bootstrap(user));
    }
    if (action === 'deleteService') {
      await sql`DELETE FROM services WHERE id = ${Number(body.id)}`;
      return res.json(await bootstrap(user));
    }
    if (action === 'changeOwnerCode') {return fail(res,410,'O código da dona foi removido. Use e-mail e senha.');}if (action === 'deleteSelf') {
      await sql`DELETE FROM users WHERE id = ${user.id}`;
      res.setHeader('Set-Cookie', 'lumina_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
      return res.json({ user: null });
    }
    return fail(res, 400, 'Ação desconhecida.');
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erro no servidor. Tente novamente em instantes.' });
  }
}
