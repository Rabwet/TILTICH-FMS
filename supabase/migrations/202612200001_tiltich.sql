-- Access through the server gateway only. The client key has no privileges on farm data.
create table public.farm_log (
  seq bigint primary key,
  mutation text unique not null,
  actor text not null,
  target text not null,
  body jsonb not null,
  recorded bigint not null,
  receipt_path text
);
create index farm_latest on public.farm_log(target,seq desc);
create table public.worker_passes (
  slot smallint primary key check(slot between 1 and 5),
  id uuid unique not null default gen_random_uuid(),
  name text not null check(length(name) between 1 and 60),
  verifier text not null,
  created bigint not null,
  failures integer not null default 0,
  blocked_until timestamptz
);
create table public.farm_members (
  uid uuid primary key references auth.users(id) on delete cascade,
  contact text not null,
  approved boolean not null default false,
  requested timestamptz not null default now()
);
create table public.farm_sessions (
  digest text primary key,
  worker uuid references public.worker_passes(id) on delete cascade,
  member uuid references public.farm_members(uid) on delete cascade,
  expires timestamptz not null default now()+interval '30 days',
  check((worker is null) <> (member is null))
);
create index farm_session_worker on public.farm_sessions(worker);
create index farm_session_member on public.farm_sessions(member);
alter table public.farm_log enable row level security;
alter table public.worker_passes enable row level security;
alter table public.farm_members enable row level security;
alter table public.farm_sessions enable row level security;
revoke all on public.farm_log,public.worker_passes,public.farm_members,public.farm_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.farm_log,public.worker_passes,public.farm_members,public.farm_sessions to service_role;

create function public.tiltich_api(op text,p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  w public.worker_passes;
  a public.farm_members;
  v bigint;
  person text;
  data jsonb;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  case op
  when 'info' then
    return jsonb_build_object('records',(select count(distinct target) from public.farm_log),
        'revision',(select coalesce(max(seq),0) from public.farm_log));
  when 'manage' then
    return jsonb_build_object('workers',coalesce((select jsonb_agg(jsonb_build_object(
      'slot',slot,'name',name,'id',id,'created',created,'locked',coalesce(blocked_until>now(),false)
    ) order by slot) from public.worker_passes),'[]'::jsonb),
    'members',case when p->>'primary'='true' then coalesce((select jsonb_agg(jsonb_build_object(
      'uid',uid,'contact',contact,'approved',approved) order by requested desc)
      from public.farm_members),'[]'::jsonb) else '[]'::jsonb end);
  when 'worker' then
    if p ? 'revoke' then
      delete from public.worker_passes where id=(p->>'revoke')::uuid;
    elsif p ? 'reset' then
      update public.worker_passes set verifier=p->>'verifier',failures=0,blocked_until=null
        where id=(p->>'reset')::uuid and slot=(p->>'slot')::int returning * into w;
      if not found then return '{"conflict":true}'::jsonb; end if;
      delete from public.farm_sessions where worker=w.id;
    else
      insert into public.worker_passes(slot,name,verifier,created)
        values((p->>'slot')::int,p->>'name',p->>'verifier',stamp)
        on conflict(slot) do nothing;
      if not found then return '{"conflict":true}'::jsonb; end if;
    end if;
    return '{"ok":true}'::jsonb;
  when 'pin' then
    select * into w from public.worker_passes where slot=(p->>'slot')::int for update;
    if not found or w.blocked_until>now() then return '{}'::jsonb; end if;
    if w.verifier is distinct from (p->>'verifier') then
      update public.worker_passes set failures=failures+1,
        blocked_until=case when failures>=4 then now()+interval '15 minutes' end where id=w.id;
      return '{}'::jsonb;
    end if;
    update public.worker_passes set failures=0,blocked_until=null where id=w.id;
    delete from public.farm_sessions where expires<=now();
    insert into public.farm_sessions(digest,worker) values(p->>'digest',w.id);
    return '{"ok":true}'::jsonb;
  when 'account' then
    insert into public.farm_members(uid,contact) values((p->>'uid')::uuid,p->>'contact')
      on conflict(uid) do update set contact=excluded.contact,
        approved=public.farm_members.approved and public.farm_members.contact=excluded.contact
      returning * into a;
    if not a.approved then
      delete from public.farm_sessions where member=a.uid;
      return '{"pending":true}'::jsonb;
    end if;
    delete from public.farm_sessions where expires<=now();
    insert into public.farm_sessions(digest,member) values(p->>'digest',a.uid);
    return '{"ok":true}'::jsonb;
  when 'authorize' then
    if p->>'approve'='true' then
      update public.farm_members set approved=true where uid=(p->>'uid')::uuid and contact=p->>'contact';
    else
      delete from public.farm_members where uid=(p->>'uid')::uuid;
    end if;
    if not found then return '{"conflict":true}'::jsonb; end if;
    return '{"ok":true}'::jsonb;
  when 'logout' then
    delete from public.farm_sessions where digest=p->>'digest';
    return '{}'::jsonb;
  when 'session' then
    select case when s.worker is not null then jsonb_build_object('role','Worker','name',u.name,'actor',u.id)
      else jsonb_build_object('role','Owner','name','Farm owner','actor','Owner','account',true) end ||
      jsonb_build_object('expires',floor(extract(epoch from s.expires)*1000))
      into data from public.farm_sessions s left join public.worker_passes u on u.id=s.worker
      left join public.farm_members m on m.uid=s.member
      where s.digest=p->>'digest' and s.expires>now() and (u.id is not null or m.approved);
    return coalesce(data,'{}'::jsonb);
  when 'read' then
    select coalesce(max(seq),0) into v from public.farm_log;
    if p->>'since'=v::text then return jsonb_build_object('rev',v); end if;
    select jsonb_agg(t.body order by t.seq) into data from
      (select distinct on (target) body,seq from public.farm_log where seq<=v order by target,seq desc) t;
    return jsonb_build_object('rev',v,'rows',coalesce(data,'[]'::jsonb),
      'seen',(select actor from public.farm_log where mutation=p->>'id'));
  when 'append' then
    perform pg_advisory_xact_lock(78429674);
    if p ? 'digest' then
      select coalesce(worker::text,'Owner') into person from public.farm_sessions
        where digest=p->>'digest' and expires>now() for share;
      if person is distinct from (p->>'actor') then return '{"expired":true}'::jsonb; end if;
    elsif p->>'actor' is distinct from 'Owner' then return '{"expired":true}'::jsonb;
    end if;
    select coalesce(max(seq),0) into v from public.farm_log;
    if v<>(p->>'rev')::bigint then return '{"retry":true}'::jsonb; end if;
    insert into public.farm_log(seq,mutation,actor,target,body,recorded,receipt_path)
      values(v+1,p->>'id',p->>'actor',p->'row'->>'id',p->'row',stamp,p->>'path')
      on conflict(mutation) do nothing;
    return jsonb_build_object('ok',found);
  when 'photo' then
    return jsonb_build_object('path',(select receipt_path from public.farm_log where mutation=p->>'id'));
  else raise exception 'Invalid operation';
  end case;
end $$;
revoke all on function public.tiltich_api(text,jsonb) from public,anon,authenticated;
grant execute on function public.tiltich_api(text,jsonb) to service_role;
