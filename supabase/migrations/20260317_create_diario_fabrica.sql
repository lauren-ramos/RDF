create extension if not exists pgcrypto;

create table if not exists public.diario_registros (
  id uuid primary key default gen_random_uuid(),
  data_registro date not null,
  turno text not null,
  setor text not null,
  responsavel text not null,
  parada_minutos integer not null default 0,
  status_registro text not null,
  seguranca text not null,
  qualidade text not null,
  observacoes text not null,
  acao_imediata text not null,
  criado_em_app timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.diario_registro_pecas (
  id bigserial primary key,
  registro_id uuid not null references public.diario_registros(id) on delete cascade,
  ordem integer not null default 1,
  id_peca_externa bigint,
  obra text,
  sigla text,
  codigo_peca text,
  produto text,
  secao text,
  descricao text,
  quantidade numeric(12, 2) not null default 0,
  volume numeric(12, 3) not null default 0,
  setor_api text,
  status_api text,
  data_programada text,
  forma_subdivisao text,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.diario_registro_efetivo (
  id bigserial primary key,
  registro_id uuid not null references public.diario_registros(id) on delete cascade,
  ordem integer not null default 1,
  nome_colaborador text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.diario_registro_fotos (
  id bigserial primary key,
  registro_id uuid not null references public.diario_registros(id) on delete cascade,
  storage_path text not null unique,
  public_url text not null,
  file_name text not null,
  content_type text,
  size_bytes integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists diario_registros_data_idx
  on public.diario_registros (data_registro desc);

create index if not exists diario_registros_setor_idx
  on public.diario_registros (setor);

create index if not exists diario_registro_pecas_registro_idx
  on public.diario_registro_pecas (registro_id);

create index if not exists diario_registro_efetivo_registro_idx
  on public.diario_registro_efetivo (registro_id);

create index if not exists diario_registro_fotos_registro_idx
  on public.diario_registro_fotos (registro_id);

insert into storage.buckets (id, name, public)
select 'diario-registros', 'diario-registros', true
where not exists (
  select 1 from storage.buckets where id = 'diario-registros'
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists diario_registros_set_updated_at on public.diario_registros;

create trigger diario_registros_set_updated_at
before update on public.diario_registros
for each row
execute function public.set_updated_at();
