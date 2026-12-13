create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id text primary key,
  name text not null,
  image text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.news (
  id text primary key,
  title text not null,
  summary text not null,
  content text not null,
  image text not null,
  category_id text not null references public.categories (id) on update cascade,
  published_at date not null,
  source text not null,
  source_url text not null check (source_url ~ '^https?://'),
  featured boolean not null default false,
  is_sample boolean not null default false,
  is_published boolean not null default true,
  views integer not null default 0 check (views >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(trim(email))),
  created_at timestamptz not null default now(),
  is_active boolean not null default true
);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger categories_set_updated_at
before update on public.categories
for each row execute function public.set_updated_at();

create trigger news_set_updated_at
before update on public.news
for each row execute function public.set_updated_at();

create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_updated_at();

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do update
  set email = excluded.email,
      display_name = excluded.display_name;
  return new;
end;
$$;

create trigger auth_user_created_profile
after insert or update of email, raw_user_meta_data on auth.users
for each row execute function public.create_profile_for_new_user();

create function public.prevent_self_role_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.email is distinct from old.email
    and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Profile email is managed by Supabase Auth';
  end if;
  if new.role is distinct from old.role
    and current_user not in ('postgres', 'service_role', 'supabase_admin')
    and not public.is_admin() then
    raise exception 'Only admins can change profile roles';
  end if;
  return new;
end;
$$;

create trigger profiles_prevent_self_role_change
before update on public.profiles
for each row execute function public.prevent_self_role_change();

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.news enable row level security;
alter table public.site_settings enable row level security;
alter table public.newsletter_subscribers enable row level security;

grant select on public.categories, public.news, public.site_settings to anon, authenticated;
grant insert, update, delete on public.categories, public.news, public.site_settings to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.newsletter_subscribers to authenticated;

create policy "Public can read active categories"
on public.categories for select
to anon, authenticated
using (is_active or (select public.is_admin()));

create policy "Admins manage categories"
on public.categories for all
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Public can read published news"
on public.news for select
to anon, authenticated
using (is_published or (select public.is_admin()));

create policy "Admins manage news"
on public.news for all
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Public can read site settings"
on public.site_settings for select
to anon, authenticated
using (true);

create policy "Admins manage site settings"
on public.site_settings for all
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Users read their own profile and admins read all"
on public.profiles for select
to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));

create policy "Users update their own profile and admins update all"
on public.profiles for update
to authenticated
using (id = (select auth.uid()) or (select public.is_admin()))
with check (id = (select auth.uid()) or (select public.is_admin()));

create policy "Admins manage newsletter subscribers"
on public.newsletter_subscribers for all
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

insert into public.categories (id, name, image, sort_order)
values
  ('ai', 'هوش مصنوعی', 'assets/images/topic-ai.svg', 1),
  ('ml', 'یادگیری ماشین', 'assets/images/topic-ml.svg', 2),
  ('deep-learning', 'یادگیری عمیق', 'assets/images/topic-deep-learning.svg', 3),
  ('genai', 'هوش مصنوعی مولد', 'assets/images/topic-genai.svg', 4),
  ('llm', 'مدل‌های زبانی بزرگ (LLM)', 'assets/images/topic-llm.svg', 5),
  ('robotics', 'رباتیک', 'assets/images/topic-robotics.svg', 6),
  ('nlp', 'پردازش زبان طبیعی', 'assets/images/topic-nlp.svg', 7),
  ('vision', 'بینایی ماشین', 'assets/images/topic-vision.svg', 8),
  ('startups', 'استارتاپ‌های هوش مصنوعی', 'assets/images/topic-startups.svg', 9),
  ('research', 'تحقیقات و پژوهش‌ها', 'assets/images/topic-research.svg', 10)
on conflict (id) do update
set name = excluded.name,
    image = excluded.image,
    sort_order = excluded.sort_order;

insert into public.site_settings (key, value)
values
  ('brand', '{"name":"AI Radar","persianName":"رادار هوش مصنوعی","tagline":"نبض تازه‌ترین تحولات دنیای هوش مصنوعی"}'),
  ('home_sections', '{"featured":true,"latest":true,"categories":true,"popular":true,"newsletter":true}'),
  ('home_copy', '{"heroTitle":"نبض تازه‌ترین تحولات دنیای هوش مصنوعی","heroDescription":"خبرها، ایده‌ها و پژوهش‌هایی که آینده فناوری را شکل می‌دهند؛ روشن، دقیق و به زبان فارسی."}')
on conflict (key) do nothing;
