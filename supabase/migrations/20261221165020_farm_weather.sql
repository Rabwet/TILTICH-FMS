-- Only an administrator can register a point or opt in to sending it to Open-Meteo.
create table farm_ops.weather_sites (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  kind text not null check (kind in ('farm','plot','block')),
  target text unique check (target is null or (kind <> 'farm' and length(btrim(target)) > 0)),
  latitude numeric not null check (latitude between -90 and 90),
  longitude numeric not null check (longitude between -180 and 180),
  api_mode text not null check (api_mode in ('commercial','noncommercial')),
  enabled boolean not null default false,
  attempted_at timestamptz,
  ticket uuid,
  fetched_at timestamptz,
  observed_at timestamptz,
  reading jsonb,
  failure text
);
alter table farm_ops.weather_sites enable row level security;
revoke all on farm_ops.weather_sites from public, anon, authenticated, service_role;
grant select on farm_ops.weather_sites to service_role;
grant update(attempted_at,ticket,fetched_at,observed_at,reading,failure) on farm_ops.weather_sites to service_role;

create function farm_ops.reset_weather() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (new.latitude,new.longitude,new.enabled,new.target,new.api_mode) is distinct from
     (old.latitude,old.longitude,old.enabled,old.target,old.api_mode) then
    new.attempted_at := null;
    new.ticket := null;
    new.fetched_at := null;
    new.observed_at := null;
    new.reading := null;
    new.failure := null;
  end if;
  return new;
end $$;
revoke all on function farm_ops.reset_weather() from public, anon, authenticated;
create trigger weather_location_change before update on farm_ops.weather_sites
for each row execute function farm_ops.reset_weather();

create view farm_ops.weather_now with (security_invoker=true) as
select id,name,kind,target,observed_at,fetched_at,attempted_at,
  case when failure is not null then failure
       when reading is null then 'pending'
       when observed_at < now()-interval '45 minutes' then 'stale'
       else 'current' end as status,
  reading->'current' as conditions, reading->'daily' as forecast,
  'Open-Meteo'::text as source
from farm_ops.weather_sites where enabled;
revoke all on farm_ops.weather_now from public,anon,authenticated;
grant select on farm_ops.weather_now to service_role;

create function public.tiltich_weather(op text,p jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  case op
  when 'claim' then
    with due as (
      select id from farm_ops.weather_sites where enabled
        and (attempted_at is null or attempted_at < now()-interval '12 minutes')
      order by attempted_at nulls first,id limit 20 for update skip locked
    ), claimed as (
      update farm_ops.weather_sites s set attempted_at=now(),ticket=gen_random_uuid()
      from due where s.id=due.id
      returning s.id,s.latitude,s.longitude,s.ticket,s.api_mode
    ) select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into result from claimed c;
    return result;
  when 'finish' then
    if p->>'failure' in ('unavailable','key_required') then
      update farm_ops.weather_sites set failure=p->>'failure',ticket=null
       where id=(p->>'id')::uuid and ticket=(p->>'ticket')::uuid and enabled;
    else
      update farm_ops.weather_sites set reading=p->'reading',failure=null,ticket=null,
        fetched_at=now(),observed_at=to_timestamp((p#>>'{reading,current,time}')::double precision)
      where id=(p->>'id')::uuid and ticket=(p->>'ticket')::uuid and enabled
        and to_timestamp((p#>>'{reading,current,time}')::double precision)
          between now()-interval '45 minutes' and now()+interval '5 minutes'
        and (observed_at is null or observed_at<=to_timestamp((p#>>'{reading,current,time}')::double precision));
    end if;
    return jsonb_build_object('saved',found);
  when 'current' then
    return (select coalesce(jsonb_agg(to_jsonb(w) order by w.name),'[]'::jsonb)
      from farm_ops.weather_now w where p->>'target' is null or w.target=p->>'target');
  else raise exception 'Unknown weather operation';
  end case;
end $$;
revoke all on function public.tiltich_weather(text,jsonb) from public,anon,authenticated;
grant execute on function public.tiltich_weather(text,jsonb) to service_role;

-- Run independently of other farm processing. No network calls until a site is enabled.
create function farm_ops.weather_tick() returns bigint
language plpgsql security invoker set search_path='' as $$
declare runner text;
begin
  if not exists (select from farm_ops.weather_sites where enabled
    and (attempted_at is null or attempted_at < now()-interval '12 minutes')) then return null; end if;
  select decrypted_secret into strict runner from vault.decrypted_secrets where name='tiltich_ops_internal';
  return net.http_post(
    url:='https://bwtlgsdlayafxletkvja.supabase.co/functions/v1/tiltich-operations',
    headers:=jsonb_build_object('Content-Type','application/json','X-Tiltich-Runner',runner),
    body:='{"action":"weather"}'::jsonb,timeout_milliseconds:=75000);
end $$;
revoke all on function farm_ops.weather_tick() from public,anon,authenticated,service_role;
select cron.schedule('tiltich-weather','2,17,32,47 * * * *','select farm_ops.weather_tick();');
