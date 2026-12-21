-- The farm app keeps its existing data contract. This schema is not in the Data API.
create schema farm_ops;
revoke all on schema farm_ops from public, anon, authenticated;
grant usage on schema farm_ops to service_role;
alter default privileges in schema farm_ops revoke execute on functions from public;
create view farm_ops.live with (security_invoker=true) as
select seq, target as id, body as b, receipt_path from
 (select distinct on(target) * from public.farm_log order by target,seq desc) h
where not coalesce((body->>'void')::boolean,false) and body->>'review' is null;

create view farm_ops.herd with (security_invoker=true) as
with today as (select (now() at time zone 'Africa/Nairobi')::date d),
samples as (
  select y->>'cow' id,(b->>'date')::date as day,b->>'session' as session,(y->>'litres')::numeric litres
  from farm_ops.live cross join lateral jsonb_array_elements(b->'yields') y
  where b->>'kind'='milk'
),
sessions as (
  select id,session,max(day) last_seen,count(*) filter(where day between d-7 and d-1) n,
    count(*) filter(where day between d-14 and d-8) prior_n,
    round(avg(litres) filter(where day between d-7 and d-1),2) recent,
    round(avg(litres) filter(where day between d-14 and d-8),2) prior
  from samples cross join today group by id,session
), yields as (
  select id,max(last_seen) last_yield,
    jsonb_object_agg(session,jsonb_build_object('last_7d_mean_l',recent,'previous_7d_mean_l',prior,'samples',n,'previous_samples',prior_n)) summary,
    bool_or(n>=4 and prior_n>=4 and prior>0 and recent<prior*0.85) falling
  from sessions group by id
)
select c.id,c.b->>'name' cow,c.b->>'status' registered_status,ev.b->>'event' last_event,
  ev.b->>'date' event_date,
  case when c.b->>'status'='Pregnant' and coalesce(ev.b->>'event','')<>'Calving' then 'Registered pregnant'
    when ev.b->>'event' in ('Insemination','Bull service') then 'Served, confirmation outstanding'
    when ev.b->>'event'='Calving' then 'Calving recorded'
    when ev.b->>'event'='Pregnancy check' then 'Review recorded check result'
    else 'No recent breeding evidence' end breeding,
  ev.b->>'check' check_date,ev.b->>'due' estimated_due,
  case when ev.b->>'event' in ('Insemination','Bull service') and nullif(ev.b->>'check','')::date<=today.d
    then 'Verify the scheduled pregnancy check with the herd manager.' end follow_up,
  y.last_yield,coalesce(y.summary,'{}'::jsonb) session_yields,
  case when c.b->>'status' in ('Dry','Heifer','Calf') then 'Confirm life stage and review the appropriate care plan.'
    when y.last_yield is null then 'Confirm whether this cow is milking. Record measured AM and PM litres by cow if applicable.'
    when y.last_yield<today.d-1 then 'Reconcile missing milking sessions before comparing output.'
    when y.falling then 'Check like sessions for entry errors, feed and water access, comfort and health. Refer persistent changes to the vet.'
    else 'Review AM and PM separately. Continue measured entries and check for gaps.' end next_step
from farm_ops.live c cross join today left join yields y on y.id=c.id
left join lateral (select e.b from farm_ops.live e where e.b->>'kind'='event' and e.b->>'cow'=c.id
  and e.b->>'event' in ('Insemination','Bull service','Calving','Pregnancy check')
  order by e.b->>'date' desc,e.seq desc limit 1) ev on true where c.b->>'kind'='cow';

-- One row per original harvest, including unpriced quantities. No second cash entry.
create view farm_ops.harvest_accounts with (security_invoker=true) as
select id,seq,b->>'date' as day,b->>'enterprise' enterprise,b->>'product' product,
  coalesce(b->>'plot',b->>'hive') as source,(b->>'sold')::numeric sold,(b->>'home')::numeric home,
  case when (b->>'sold')::numeric=0 then 0 else round((b->>'sold')::numeric*(b->>'price')::numeric,2) end sales_kes,
  case when (b->>'home')::numeric=0 then 0 else round((b->>'home')::numeric*(b->>'homePrice')::numeric,2) end home_kes,
  case when (b->>'sold')::numeric>0 and b->>'price' is null then 'Awaiting sale price' else 'Recorded' end state
from farm_ops.live where b->>'kind'='harvest';

create table farm_ops.jobs (
  id uuid primary key default gen_random_uuid(),
  topic text not null check(topic in ('receipt','invoice','research','task','herd','crops','accounting','alerts','clickup','tracking','directory','compliance')),
  dedupe text not null unique, payload jsonb not null default '{}',
  state text not null default 'ready' check(state in ('ready','running','done','review','rejected','failed')),
  attempts int not null default 0, token uuid, started timestamptz, created timestamptz not null default now(),
  finished timestamptz, result jsonb, error text, available timestamptz not null default now()
);
create index jobs_ready on farm_ops.jobs(topic,available,created) where state='ready';
create table farm_ops.postings(
 job uuid primary key references farm_ops.jobs(id), fingerprint text unique, reference text unique, record_id text unique not null,
 amount_kes numeric, created timestamptz default now()
);
create table farm_ops.task_links(
 farm_id text primary key, external_id text unique not null, synced timestamptz default now(), closed boolean default false
);
create table farm_ops.worker_links(
 worker_id uuid primary key references public.worker_passes(id) on delete cascade, clickup_id bigint not null unique
);
create table farm_ops.routines(
 name text primary key, enterprise text not null, instructions text not null,
 worker_id uuid references public.worker_passes(id) on delete set null, starts date, repeat_days int check(repeat_days>0), enabled boolean default false
);
insert into farm_ops.routines(name,enterprise,instructions,repeat_days) values
 ('Daily field walk','Crops','Inspect the plot, record problems and check open actions.',1),
 ('Irrigation check','Crops','Read the gauge, check the line for leaks and log field conditions before irrigation.',1),
 ('Seasonal maintenance','Crops','Check drains, clean filters, inspect fittings and list repairs before the next season.',null);
create table farm_ops.sensors(
 sensor text primary key, plot text not null, low_pct numeric not null check(low_pct between 0 and 100),
 reset_pct numeric not null check(reset_pct>low_pct and reset_pct<=100), enabled boolean default false,
 low boolean default false, last_seen timestamptz, last_pct numeric
);
create table farm_ops.readings(
 sensor text references farm_ops.sensors(sensor), observed timestamptz, pct numeric not null check(pct between 0 and 100), primary key(sensor,observed)
);
create table farm_ops.crop_plans(
 plot text primary key, crop text not null, stages jsonb not null check(jsonb_typeof(stages)='array'),
 latitude numeric check(latitude between -90 and 90), longitude numeric check(longitude between -180 and 180),
 approved boolean default false
);
create table farm_ops.harvest_ledger(id text primary key, seq bigint not null, details jsonb not null, updated timestamptz default now());
create table farm_ops.care_notes(key text primary key, day date not null, details jsonb not null, updated timestamptz default now());
create table farm_ops.evidence(id uuid primary key default gen_random_uuid(), activity text not null, day date not null, lot text not null, source text, quantity text);
create table farm_ops.vendor_links(farm_id text primary key, page_id text unique not null, updated timestamptz default now());
create function farm_ops.enqueue(t text,k text,p jsonb) returns void language sql security invoker set search_path='' as $$
  insert into farm_ops.jobs(topic,dedupe,payload) values(t,t||':'||k,p) on conflict(dedupe) do nothing;
$$;
create function farm_ops.refresh() returns void language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'Africa/Nairobi')::date;
begin
  perform pg_advisory_xact_lock(106127882);
  update farm_ops.jobs set state='review',error='Interrupted execution. Reconcile before retry.',token=null
    where state='running' and started<now()-interval '15 minutes';
  insert into farm_ops.harvest_ledger(id,seq,details)
    select h.id,h.seq,to_jsonb(h) from farm_ops.harvest_accounts h
    on conflict(id) do update set seq=excluded.seq,details=excluded.details,updated=now() where farm_ops.harvest_ledger.seq<>excluded.seq;
  update farm_ops.harvest_ledger l set details=details||'{"state":"Voided","sales_kes":null,"home_kes":null}',updated=now()
    where not exists(select from farm_ops.harvest_accounts a where a.id=l.id) and details->>'state'<>'Voided';
  insert into farm_ops.care_notes(key,day,details)
    select 'cow:'||id||':'||d,d,to_jsonb(h) from farm_ops.herd h
    on conflict(key) do update set details=excluded.details,updated=now() where farm_ops.care_notes.details is distinct from excluded.details;
  perform farm_ops.enqueue('receipt',o.name,jsonb_build_object('path',o.name))
    from storage.objects o where o.bucket_id='tiltich-receipts' and o.name ~ '^inbox/[a-zA-Z0-9_-]{1,100}[.](png|jpg|jpeg|webp)$';
  perform farm_ops.enqueue('receipt',l.receipt_path,jsonb_build_object('path',l.receipt_path,'existing',l.id))
    from farm_ops.live l where l.receipt_path is not null and l.b->>'kind' in ('expense','plucking','milk')
    and l.receipt_path not like 'inbox/%';
  perform farm_ops.enqueue('task',r.name||':'||d,jsonb_build_object('name',r.name,'date',d,'enterprise',r.enterprise,'notes',r.instructions,'worker',w.id))
    from farm_ops.routines r join public.worker_passes w on w.id=r.worker_id where r.enabled and d>=r.starts
    and (r.starts=d or (r.repeat_days is not null and (d-r.starts)%r.repeat_days=0));
  perform farm_ops.enqueue('clickup',l.id,jsonb_build_object('target',l.id))
    from farm_ops.live l where l.b->>'kind'='task' and l.b->>'done' is null and l.b->>'assigned' is not null;
  perform farm_ops.enqueue('tracking',farm_id||':'||floor(extract(epoch from now())/3600),jsonb_build_object('target',farm_id,'external',external_id))
    from farm_ops.task_links where not closed and not exists(select 1 from farm_ops.jobs j where j.topic='tracking' and j.payload->>'target'=farm_id and j.state in ('ready','running'));
  perform farm_ops.enqueue('directory',id||':'||seq,jsonb_build_object('target',id))
    from farm_ops.live where b->>'kind'='contact' and b->>'role' in ('A.I. Provider','Co-op / A.I. Provider','A.I. & Vet Dealer','Supplier','Dairy Co-op Supplier');
  perform farm_ops.enqueue('compliance',id::text,to_jsonb(e)) from farm_ops.evidence e;
  perform farm_ops.enqueue('crops',id||':'||d,jsonb_build_object('target',id,'date',d))
    from farm_ops.live where b->>'kind' in ('plot','block') and (b->>'harvest' is null or b->>'harvest'>=d::text);
end $$;
create function public.tiltich_automation(op text,p jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j farm_ops.jobs; s farm_ops.sensors; observed_at timestamptz; moisture numeric; a jsonb; r jsonb; w uuid;
begin
  case op
  when 'refresh' then
    perform farm_ops.refresh();
    return jsonb_build_object('cows',(select count(*) from farm_ops.herd),'harvests',(select count(*) from farm_ops.harvest_accounts));
  when 'sensor' then
    select * into s from farm_ops.sensors where sensor=p->>'sensor' and enabled for update;
    if not found then return '{"error":"Unknown or disabled sensor"}'; end if;
    observed_at:=(p->>'observed')::timestamptz;
    moisture:=(p->>'pct')::numeric;
    if observed_at is null or observed_at>now()+interval '2 minutes' or observed_at<now()-interval '30 minutes'
      or moisture is null or moisture not between 0 and 100 then return '{"error":"Invalid measurement"}'; end if;
    if observed_at<=s.last_seen then return '{"ignored":true}'; end if;
    insert into farm_ops.readings values(s.sensor,observed_at,moisture);
    if not s.low and moisture<s.low_pct then
      perform farm_ops.enqueue('alerts',s.sensor||':'||observed_at,jsonb_build_object('sensor',s.sensor,'plot',s.plot,'pct',moisture,'observed',observed_at,'limit',s.low_pct));
    end if;
    update farm_ops.sensors set last_pct=moisture,last_seen=observed_at,
      low=(moisture<s.low_pct or (s.low and moisture<s.reset_pct)) where sensor=s.sensor;
    return '{"accepted":true}';
  when 'claim' then
    select * into j from farm_ops.jobs where topic=p->>'topic' and state='ready' and available<=now()
      order by created,id for update skip locked limit 1;
    if not found then return '{}'; end if;
    update farm_ops.jobs set state='running',attempts=attempts+1,started=now(),token=gen_random_uuid() where id=j.id returning * into j;
    r:=jsonb_build_object('id',j.id,'payload',j.payload,'token',j.token,'topic',j.topic,'attempt',j.attempts);
    if j.topic in ('clickup','tracking','directory','crops') then
      r:=r||jsonb_build_object('item',(select b from farm_ops.live where id=j.payload->>'target'));
    end if;
    if j.topic='clickup' then
      r:=r||jsonb_build_object('assignee',(select case when count(*)=1 then min(m.clickup_id) end from public.worker_passes u left join farm_ops.worker_links m on u.id=m.worker_id where u.name=r->'item'->>'assigned'));
    elsif j.topic='task' or j.topic='research' then
      r:=r||jsonb_build_object('worker',(select name from public.worker_passes where id::text=j.payload->>'worker'));
    elsif j.topic='alerts' then
      r:=r||jsonb_build_object('active',exists(select from farm_ops.sensors where sensor=j.payload->>'sensor' and enabled and low and last_seen>=now()-interval '30 minutes'));
    elsif j.topic='directory' then
      r:=r||jsonb_build_object('page',(select page_id from farm_ops.vendor_links where farm_id=j.payload->>'target'));
    elsif j.topic='crops' then
      r:=r||jsonb_build_object('plan',(select to_jsonb(c) from farm_ops.crop_plans c where plot=j.payload->>'target' and approved),
      'last_pluck',(select max(b->>'date') from farm_ops.live where b->>'kind'='plucking' and b->>'block'=j.payload->>'target'));
    end if;
    return r;
  when 'finish' then
    select * into j from farm_ops.jobs where id=(p->>'id')::uuid and state='running' and token=(p->>'token')::uuid for update;
    if not found then return '{"expired":true}'; end if;
    r:=p->'result';
    if p->>'state'='done' then
      if p ? 'record' then
        if (p->'record'->'row'->>'kind') not in ('draft','expense','milk','plucking','task') then raise exception 'Unsupported operation'; end if;
        if exists (select from farm_ops.postings where fingerprint=p->>'fingerprint' or reference=p->>'reference') then
          return '{"duplicate":true}';
        end if;
        a:=public.tiltich_api('append',(p->'record')||jsonb_build_object('actor','Owner','id',j.id));
        if a->>'ok' is distinct from 'true' then return '{"conflict":true}'; end if;
        insert into farm_ops.postings(job,fingerprint,reference,record_id,amount_kes)
         values(j.id,p->>'fingerprint',p->>'reference',p->'record'->'row'->>'id',(r->>'amount_kes')::numeric);
      end if;
      if j.topic='clickup' and r ? 'external' then
        insert into farm_ops.task_links(farm_id,external_id) values(j.payload->>'target',r->>'external') on conflict(farm_id) do nothing;
      elsif j.topic='tracking' and r->>'closed'='true' then
        update farm_ops.task_links set closed=true,synced=now() where farm_id=j.payload->>'target';
      elsif j.topic='directory' and r ? 'page' then
        insert into farm_ops.vendor_links(farm_id,page_id) values(j.payload->>'target',r->>'page') on conflict(farm_id) do update set page_id=excluded.page_id,updated=now();
      elsif j.topic='crops' and r ? 'steps' then
        insert into farm_ops.care_notes(key,day,details) values(j.dedupe,(j.payload->>'date')::date,r) on conflict(key) do update set details=excluded.details,updated=now();
      end if;
    end if;
    update farm_ops.jobs set state=p->>'state',result=r,error=p->>'error',finished=now(),token=null,available=now()+interval '10 minutes' where id=j.id;
    return '{"ok":true}';
  else raise exception 'Unknown operation';
  end case;
end $$;
revoke execute on function public.tiltich_automation(text,jsonb) from public,anon,authenticated;
grant execute on function public.tiltich_automation(text,jsonb) to service_role;
revoke all on all tables in schema farm_ops from public,anon,authenticated;
revoke all on all functions in schema farm_ops from public,anon,authenticated;
grant execute on all functions in schema farm_ops to service_role;
grant select,insert,update on all tables in schema farm_ops to service_role;
do $secure$ declare t record;
begin
  for t in select tablename from pg_tables where schemaname='farm_ops' loop
    execute format('alter table farm_ops.%I enable row level security',t.tablename);
  end loop;
end $secure$;