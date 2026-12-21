-- SQL-only bookkeeping and optional outbound worker dispatch. No client credentials here.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
do $init$ begin
 if not exists(select from vault.secrets where name='tiltich_ops_internal') then
   perform vault.create_secret(encode(extensions.gen_random_bytes(48),'hex'),'tiltich_ops_internal','Internal server runner. Keep private.');
 end if;
end $init$;
create table farm_ops.dispatch (
 topic text primary key, enabled boolean not null default false, last_request bigint, last_requested timestamptz
);
alter table farm_ops.dispatch enable row level security;
revoke all on farm_ops.dispatch from anon, authenticated,public;
insert into farm_ops.dispatch(topic,enabled) values ('crops',true),('task',true),('receipt',false),('invoice',false),('research',false),('alerts',false),('directory',false),('compliance',false),('clickup',false),('tracking',false);
create function farm_ops.tick() returns void language plpgsql security invoker set search_path='' as $$
declare topic_name text; secret_key text; request bigint;
begin
 perform farm_ops.refresh();
 for topic_name in select d.topic from farm_ops.dispatch d where d.enabled and exists
 (select 1 from farm_ops.jobs j where j.topic=d.topic and j.state='ready' and j.available<=now())
 loop
   select decrypted_secret into strict secret_key from vault.decrypted_secrets where name='tiltich_ops_internal';
   select net.http_post(url:='https://bwtlgsdlayafxletkvja.supabase.co/functions/v1/tiltich-operations',
     headers:=jsonb_build_object('Content-Type','application/json','X-Tiltich-Runner',secret_key),
     body:=jsonb_build_object('action',topic_name),timeout_milliseconds:=90000) into request;
   update farm_ops.dispatch set last_request=request,last_requested=now() where topic=topic_name;
 end loop;
end $$;
revoke all on function farm_ops.tick() from public,anon,authenticated;
-- Administrator-only requests. Inputs are reviewed by owners before assignment in the existing Tasks screen.
create function farm_ops.request_task(request_key text,task_name text,enterprise text,due date,slot_number integer,details text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare worker uuid;
begin
 select id into strict worker from public.worker_passes where slot=slot_number;
 if request_key is null or length(trim(request_key))=0 or length(task_name)>180 or enterprise not in ('Dairy','Tea','Apiary','Crops')
    or due<(now() at time zone 'Africa/Nairobi')::date then raise exception 'Check details'; end if;
 perform farm_ops.enqueue('task',request_key,jsonb_build_object('worker',worker,'enterprise',enterprise,'name',task_name,'date',due,'notes',details));
end $$;
revoke all on function farm_ops.request_task(text,text,text,date,integer,text) from public,anon,authenticated;
select cron.schedule('tiltich-records','*/15 * * * *','select farm_ops.tick();');