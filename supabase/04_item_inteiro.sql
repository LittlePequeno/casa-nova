-- Migração 04: item com cotas pode ser dado inteiro (compra na loja), enquanto ninguém pegou cota.
-- Rodar tudo de uma vez no SQL Editor do Supabase.

create or replace function public.reservar(p_item text, p_item_nome text, p_nome text, p_email text, p_token text, p_comprado boolean)
returns boolean language plpgsql security definer set search_path = public, extensions
as $fn$
begin
  if p_token is null or char_length(p_token) < 16 then
    raise exception 'token invalido';
  end if;
  perform pg_advisory_xact_lock(hashtext('cota:' || p_item));
  if exists (select 1 from cotas where item_id = p_item) then
    return false; -- alguém já pegou cota desse item
  end if;
  insert into reservas (item_id, item_nome, nome, email, token_hash, status)
  values (p_item, left(p_item_nome, 120), trim(p_nome), lower(trim(p_email)),
          encode(digest(p_token, 'sha256'), 'hex'),
          case when p_comprado then 'confirmado' else 'pendente' end);
  return true;
exception when unique_violation then
  return false;
end
$fn$;

create or replace function public.reservar_cota(
  p_item text, p_item_nome text, p_total int, p_qtd int,
  p_nome text, p_email text, p_token text, p_pago boolean
) returns uuid language plpgsql security definer set search_path = public, extensions
as $fn$
declare usadas int; novo uuid;
begin
  if p_token is null or char_length(p_token) < 16 then
    raise exception 'token invalido';
  end if;
  if p_qtd < 1 or p_total < 1 or p_total > 50 then
    raise exception 'quantidade invalida';
  end if;
  perform pg_advisory_xact_lock(hashtext('cota:' || p_item));
  if exists (select 1 from reservas where item_id = p_item) then
    return null; -- alguém já vai dar o item inteiro
  end if;
  select coalesce(sum(qtd), 0) into usadas from cotas where item_id = p_item;
  if usadas + p_qtd > p_total then
    return null;
  end if;
  insert into cotas (item_id, item_nome, qtd, nome, email, token_hash, status)
  values (p_item, left(p_item_nome, 120), p_qtd, trim(p_nome), lower(trim(p_email)),
          encode(digest(p_token, 'sha256'), 'hex'),
          case when p_pago then 'confirmado' else 'pendente' end)
  returning id into novo;
  return novo;
end
$fn$;
