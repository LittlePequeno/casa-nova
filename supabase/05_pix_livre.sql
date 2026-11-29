-- Migração 05: registra os Pix dos botões de valor (fim do site) como "Pix livre".
-- Ficam na tabela cotas com item_id = 'pix-livre', separados dos itens.
-- Rodar tudo de uma vez no SQL Editor do Supabase.

alter table public.cotas add column if not exists valor numeric(10,2);
-- o site continua lendo só item_id e qtd; o valor fica visível só pro painel (service_role)

create or replace function public.reservar_pix_livre(p_nome text, p_email text, p_valor numeric, p_token text)
returns uuid language plpgsql security definer set search_path = public, extensions
as $fn$
declare novo uuid;
begin
  if p_token is null or char_length(p_token) < 16 then raise exception 'token invalido'; end if;
  if p_valor is null or p_valor < 1 or p_valor > 100000 then raise exception 'valor invalido'; end if;
  insert into cotas (item_id, item_nome, qtd, valor, nome, email, token_hash, status)
  values ('pix-livre', 'Pix livre', 1, round(p_valor, 2), trim(p_nome),
          nullif(lower(trim(coalesce(p_email, ''))), ''),
          encode(digest(p_token, 'sha256'), 'hex'), 'pendente')
  returning id into novo;
  return novo;
end
$fn$;

grant execute on function public.reservar_pix_livre(text, text, numeric, text) to anon;
