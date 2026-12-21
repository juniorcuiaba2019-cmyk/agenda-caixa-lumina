# Agenda e Caixa Lumina

Aplicativo real do salão Lumina, publicado em https://agenda-caixa-lumina.vercel.app

- Login individual: cada profissional se cadastra (nome, função e senha), marca/edita/cancela a própria agenda e vê somente os próprios atendimentos e comissões.
- Conta da dona/recepção protegida por código: vê a agenda de todas, o caixa inteiro (dia e quinzena — 1ª quinzena dias 1 a 15, 2ª quinzena dia 16 até o fim do mês, com setas para quinzenas passadas), quanto fica pra casa, comissões a pagar e ajusta profissionais, comissões, serviços e preços.
- Banco de dados compartilhado na nuvem: Neon Postgres (plano gratuito) ligado ao projeto Vercel `agenda-caixa-lumina`. Senhas guardadas com hash (scrypt) e sessão segura por cookie HttpOnly.
- Comissão padrão: manicure 60%; cabeleireira, depiladora e podóloga 50% (editável pela dona).
- 21 serviços reais da Lumina, preços editáveis pela dona (sem preços inventados).
