create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  password_hash text not null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists app_users_username_unique
  on public.app_users (lower(username));

insert into public.app_users (username, password_hash, name, active)
values (
  'admin',
  '$2b$10$eH7mxso/W1yjxvYQ4ULAGu3BryN9rUghn2AIyO4oWSlW2NB2mdc8C',
  'Administrador',
  true
)
on conflict do nothing;
