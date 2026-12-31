-- V18. Additive private support tables. Existing log, identities, verifiers and files stay in place.
create schema farm_secure;
revoke all on schema farm_secure from public,anon,authenticated;
grant usage on schema farm_secure to service_role;
create table farm_secure.treatment_audit(
 mutation text primary key references public.farm_log(mutation),
 record_id text not null, edited_by text not null, edited_at timestamptz not null default clock_timestamp(),
 reason text not null check(length(btrim(reason)) between 1 and 500),
 previous_values jsonb not null,new_values jsonb not null
);
create table farm_secure.withdrawal_conflicts(
 treatment_id text not null,milk_id text not null,cow_id text not null,milk_date date not null,
 litres numeric not null,sold_litres numeric not null,primary key(treatment_id,milk_id)
);
create index withdrawal_milk on farm_secure.withdrawal_conflicts(milk_id);
create table farm_secure.tea_rates(
 id text primary key,buying_centre text not null check(buying_centre in ('KTDA','Green leaf')),
 rate_per_kg numeric(7,2) not null check(rate_per_kg>0 and rate_per_kg<=10000),
 effective_from date not null,updated_by text not null,unique(buying_centre,effective_from)
);
insert into farm_secure.tea_rates values ('seed-ktda','KTDA',10,'1900-01-01','Initial rate'),('seed-green','Green leaf',8,'1900-01-01','Initial rate');
create table farm_secure.pin_attempts(
 slot smallint not null check(slot between 1 and 5),client_hash text not null,
 failures int not null default 0,blocked_until timestamptz, touched timestamptz not null default now(),
 primary key(slot,client_hash)
);
alter table farm_secure.treatment_audit enable row level security;
alter table farm_secure.withdrawal_conflicts enable row level security;
alter table farm_secure.tea_rates enable row level security;
alter table farm_secure.pin_attempts enable row level security;
revoke all on all tables in schema farm_secure from public,anon,authenticated,service_role;
grant select,insert on farm_secure.treatment_audit,farm_secure.tea_rates to service_role;
grant select,insert,delete on farm_secure.withdrawal_conflicts to service_role;
grant select,insert,update,delete on farm_secure.pin_attempts to service_role;

create function farm_secure.no_edits() returns trigger language plpgsql security invoker set search_path='' as $block$
begin raise exception 'Append-only history'; end
$block$;
create trigger audit_no_edits before update or delete or truncate on farm_secure.treatment_audit
 for each statement execute function farm_secure.no_edits();
create trigger rates_no_edits before update or delete or truncate on farm_secure.tea_rates
 for each statement execute function farm_secure.no_edits();
revoke all on function farm_secure.no_edits() from public,anon,authenticated;

-- Serialize by slot, including a currently empty slot. A different source cannot bypass the slot lock.
create function farm_secure.pin(p jsonb) returns jsonb language plpgsql security invoker set search_path='' as $pin$
declare
 n smallint := (p->>'slot')::smallint;
 client text := coalesce(nullif(p->>'client_hash',''),'unknown');
 stop_at timestamptz;
 w public.worker_passes;
 ok boolean := false;
 attempts int;
begin
 if n is null or n not between 1 and 5 or client='*' or coalesce(p->>'verifier','') !~ '^[a-f0-9]{64}$' then return '{}'::jsonb; end if;
 perform pg_advisory_xact_lock(78429675,n::integer);
 select * into w from public.worker_passes where slot=n for update;
 delete from farm_secure.pin_attempts where slot=n and ((blocked_until is not null and blocked_until<=now()) or
   (client_hash<>'*' and touched<now()-interval '1 day' and blocked_until is null));
 select greatest(w.blocked_until,max(blocked_until)) into stop_at from farm_secure.pin_attempts
   where slot=n and client_hash in ('*',client);
 if stop_at>now() then
   return jsonb_build_object('retry_after',greatest(1,ceil(extract(epoch from stop_at-now()))::int));
 end if;
 if w.id is not null then
   if left(w.verifier,1)='$' then
     ok:=extensions.crypt(p->>'verifier',w.verifier)=w.verifier;
   else
     -- Upgrade a valid legacy peppered verifier without resetting the PIN or sessions.
     ok:=w.verifier=p->>'verifier';
   end if;
 end if;
 if not coalesce(ok,false) then
   insert into farm_secure.pin_attempts(slot,client_hash,failures)
    values(n,'*',case when w.blocked_until is null then coalesce(w.failures,0) else 0 end),(n,client,0)
    on conflict do nothing;
   update farm_secure.pin_attempts set failures=failures+1,touched=now(),
    blocked_until=case when failures>=4 then now()+interval '15 minutes' end
    where slot=n and client_hash in ('*',client);
   select max(blocked_until),max(failures) filter(where client_hash='*') into stop_at,attempts
    from farm_secure.pin_attempts where slot=n and client_hash in ('*',client);
   update public.worker_passes set failures=attempts, blocked_until=stop_at where id=w.id;
   if stop_at is not null then return jsonb_build_object('retry_after',900);end if;
   return '{}'::jsonb;
 end if;
 delete from farm_secure.pin_attempts where slot=n and client_hash in ('*',client);
 update public.worker_passes set failures=0,blocked_until=null,
   verifier=case when left(w.verifier,1)='$' then w.verifier else extensions.crypt(w.verifier,extensions.gen_salt('bf',10)) end
   where id=w.id;
 delete from public.farm_sessions where expires<=now();
 insert into public.farm_sessions(digest,worker) values(p->>'digest',w.id);
 return '{"ok":true}'::jsonb;
end $pin$;
revoke all on function farm_secure.pin(jsonb) from public,anon,authenticated;
grant execute on function farm_secure.pin(jsonb) to service_role;

-- Run inside the existing optimistic, advisory-locked append transaction.
create function farm_secure.after_entry() returns trigger language plpgsql security invoker set search_path='' as $entry$
declare
 b jsonb:=new.body; before_row jsonb; k text:=b->>'kind';
begin
 if k='teaRate' then
  if new.actor<>'Owner' or b ? 'void' then raise exception 'Owner required';end if;
  insert into farm_secure.tea_rates values(new.target,b->>'centre',(b->>'rate_per_kg')::numeric,(b->>'effective_from')::date,b->>'updated_by');
 elsif k in ('event','milk') then
  if k='event' then
   select body into before_row from public.farm_log where target=new.target and seq<new.seq order by seq desc limit 1;
   if before_row->>'until' is not null then
    if new.actor<>'Owner' or b ? 'void' or b->>'until' is null or b->>'cow' is distinct from before_row->>'cow'
      or b->>'event' is distinct from before_row->>'event' or nullif(btrim(b->>'correction_reason'),'') is null
      or (b->>'version')::int is distinct from coalesce((before_row->>'version')::int,0)+1 then
      raise exception 'Audited correction required'; end if;
    insert into farm_secure.treatment_audit(mutation,record_id,edited_by,reason,previous_values,new_values)
     values(new.mutation,new.target,b->>'edited_by',b->>'correction_reason',
       jsonb_build_object('date',before_row->'date','until',before_row->'until','product',before_row->'product','notes',before_row->'notes'),
       jsonb_build_object('date',b->'date','until',b->'until','product',b->'product','notes',b->'notes'));
   end if;
   if b->>'until' is null then return new;end if;
   if (b->>'until')::date-(b->>'date')::date not between 0 and 90 then raise exception 'Check the withdrawal date.';end if;
  end if;
  delete from farm_secure.withdrawal_conflicts where treatment_id=new.target or milk_id=new.target;
  if b ? 'void' then return new; end if;
  insert into farm_secure.withdrawal_conflicts(treatment_id,milk_id,cow_id,milk_date,litres,sold_litres)
  with latest as (select distinct on (target) target,body from public.farm_log order by target,seq desc),
  pairs as (
    select case when k='event' then b else body end tr,case when k='milk' then b else body end milk
    from latest where body->>'kind'=case when k='event' then 'milk' else 'event' end and not(body ? 'void') and not(body ? 'review')
  )
  select tr->>'id',milk->>'id',tr->>'cow',(milk->>'date')::date,sum((y->>'litres')::numeric),coalesce((milk->>'sold')::numeric,0)
   from pairs cross join lateral jsonb_array_elements(milk->'yields') y
   where tr->>'until' is not null and (milk->>'date') between (tr->>'date') and (tr->>'until')
     and y->>'cow'=tr->>'cow' and (y->>'litres')::numeric>0 group by tr,milk;
 end if;
 return new;
end $entry$;
revoke all on function farm_secure.after_entry() from public,anon,authenticated;
grant execute on function farm_secure.after_entry() to service_role;
create trigger tiltich_v18_entry after insert on public.farm_log for each row execute function farm_secure.after_entry();

create or replace function public.tiltich_api(op text,p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  w public.worker_passes;
  a public.farm_members;
  v bigint;
  person text;
  data jsonb;
  rate farm_secure.tea_rates;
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
    if p ? 'verifier' then
      if p->>'verifier' !~ '^[a-f0-9]{64}$' then raise exception 'Invalid pass verifier'; end if;
      p:=p||jsonb_build_object('verifier',extensions.crypt(p->>'verifier',extensions.gen_salt('bf',10)));
    end if;
    if p ? 'revoke' then
      delete from farm_secure.pin_attempts where slot=(select slot from public.worker_passes where id=(p->>'revoke')::uuid);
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
    if p ? 'slot' then delete from farm_secure.pin_attempts where slot=(p->>'slot')::int;end if;
    return '{"ok":true}'::jsonb;
  when 'pin' then return farm_secure.pin(p);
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
      else jsonb_build_object('role','Owner','name','Farm owner','actor','Owner','account',true,'uid',s.member) end ||
      jsonb_build_object('expires',floor(extract(epoch from s.expires)*1000))
      into data from public.farm_sessions s left join public.worker_passes u on u.id=s.worker
      left join public.farm_members m on m.uid=s.member
      where s.digest=p->>'digest' and s.expires>now() and (u.id is not null or m.approved);
    return coalesce(data,'{}'::jsonb);
  when 'audit' then
    return coalesce((select jsonb_agg(to_jsonb(au) order by au.edited_at desc) from farm_secure.treatment_audit au),'[]'::jsonb);
  when 'read' then
    select coalesce(max(seq),0) into v from public.farm_log;
    if p->>'since'=v::text then return jsonb_build_object('rev',v); end if;
    select jsonb_agg(t.body order by t.seq) into data from
      (select distinct on (target) body,seq from public.farm_log where seq<=v order by target,seq desc) t;
    if coalesce(p->>'v18','')<>'true' then
      return jsonb_build_object('rev',v,'rows',coalesce(data,'[]'::jsonb),'seen',(select actor from public.farm_log where mutation=p->>'id'));
    end if;
    select coalesce(jsonb_agg(case when f.milk_id is null then x else x||jsonb_build_object('withdrawal_conflict',true,'treatment_ids',f.ids) end order by n),'[]'::jsonb) into data
     from jsonb_array_elements(data) with ordinality q(x,n)
     left join (select milk_id,jsonb_agg(treatment_id order by treatment_id) ids from farm_secure.withdrawal_conflicts group by milk_id) f on f.milk_id=x->>'id'
     where (x->>'kind') is distinct from 'teaRate';
    return jsonb_build_object('rev',v,'rows',data || (select jsonb_agg(jsonb_build_object(
       'kind','teaRate','id',id,'centre',buying_centre,'rate_per_kg',rate_per_kg,'effective_from',effective_from,
       'updated_by',updated_by) order by effective_from,buying_centre) from farm_secure.tea_rates),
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
    -- Older receipt imports also use append. Only price a new delivery, never an edit or void.
    if p->'row'->>'kind'='plucking' and p->'row'->>'id'=p->>'id' and not (p->'row' ? 'void') then
      select * into strict rate from farm_secure.tea_rates
       where lower(buying_centre)=lower(btrim(p->'row'->>'centre'))
       and effective_from<=(p->'row'->>'date')::date order by effective_from desc limit 1;
      data:=(p->'row')||jsonb_build_object('centre',rate.buying_centre,'rate_per_kg',rate.rate_per_kg);
      if jsonb_typeof(data->'pluckers')='array' and (p->'row'->>'rate_per_kg')::numeric is distinct from rate.rate_per_kg then
        select data||jsonb_build_object('pluckers',coalesce(jsonb_agg(elem||jsonb_build_object(
          'rate_per_kg',rate.rate_per_kg,'wage',round((elem->>'kg')::numeric*rate.rate_per_kg,2)) order by n),'[]'::jsonb),
          'total_wages',coalesce(sum(round((elem->>'kg')::numeric*rate.rate_per_kg,2)),0)) into data
          from jsonb_array_elements(data->'pluckers') with ordinality list(elem,n);
      end if;
      p:=jsonb_set(p,'{row}',data);
    end if;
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
