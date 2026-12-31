BEGIN;
CREATE TABLE farm_secure.push_devices (
  hash text PRIMARY KEY CHECK (hash ~ '^[a-f0-9]{64}$'),
  endpoint text NOT NULL CHECK (length(endpoint) <= 2048 AND endpoint LIKE 'https://%'),
  session_digest text NOT NULL REFERENCES public.farm_sessions(digest) ON DELETE CASCADE,
  seen_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_attempt timestamptz,
  claim_id uuid,
  test_at timestamptz
);
ALTER TABLE farm_secure.push_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON farm_secure.push_devices FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON farm_secure.push_devices TO service_role;
CREATE OR REPLACE FUNCTION public.tiltich_api(op text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
        approved=public.farm_members.approved and public.farm_members.contact=excluded.contact,
        requested=case when public.farm_members.contact=excluded.contact then public.farm_members.requested else now() end,
        approval_notice_attempted_at=case when public.farm_members.contact=excluded.contact then public.farm_members.approval_notice_attempted_at else null end,
        approval_notice_sent_at=case when public.farm_members.contact=excluded.contact then public.farm_members.approval_notice_sent_at else null end,
        approval_notice_id=case when public.farm_members.contact=excluded.contact then public.farm_members.approval_notice_id else null end
      returning * into a;
    if not a.approved then
      delete from public.farm_sessions where member=a.uid;
      return '{"pending":true}'::jsonb;
    end if;
    delete from public.farm_sessions where expires<=now();
    insert into public.farm_sessions(digest,member) values(p->>'digest',a.uid);
    return '{"ok":true}'::jsonb;
  when 'claim_approval_notice' then
    -- Serialize notification claims and cap attempts across the whole private pilot.
    perform pg_advisory_xact_lock(78429675);
    select * into a from public.farm_members where uid=(p->>'uid')::uuid and contact=p->>'contact' and not approved for update;
    if not found then return '{"claimed":false}'::jsonb; end if;
    if a.approval_notice_sent_at is not null then return '{"claimed":false,"sent":true}'::jsonb; end if;
    if a.approval_notice_attempted_at > now() - interval '1 hour' or
       (select count(*) from public.farm_members where approval_notice_attempted_at > now()-interval '1 hour') >= 10
      then return '{"claimed":false}'::jsonb; end if;
    update public.farm_members set approval_notice_attempted_at=now() where uid=a.uid;
    return jsonb_build_object('claimed',true,'requested',a.requested);
  when 'mark_approval_notice' then
    update public.farm_members set approval_notice_sent_at=now(),approval_notice_id=p->>'id'
      where uid=(p->>'uid')::uuid and contact=p->>'contact' and requested=(p->>'requested')::timestamptz
        and not approved and length(p->>'id') between 1 and 200;
    return jsonb_build_object('ok',found);
  when 'push_register' then
    if p->>'hash' !~ '^[a-f0-9]{64}$' or length(p->>'endpoint')>2048 or p->>'endpoint' not like 'https://%' then raise exception 'Invalid push endpoint'; end if;
    if not exists(select 1 from public.farm_sessions s left join public.farm_members m on m.uid=s.member
      left join public.worker_passes wp on wp.id=s.worker where s.digest=p->>'digest' and s.expires>now() and (m.approved or wp.id is not null)) then
      return '{"ok":false}'::jsonb;
    end if;
    insert into farm_secure.push_devices(hash,endpoint,session_digest) values(p->>'hash',p->>'endpoint',p->>'digest')
      on conflict(hash) do update set endpoint=excluded.endpoint,session_digest=excluded.session_digest,
        seen_keys=case when farm_secure.push_devices.session_digest=excluded.session_digest then farm_secure.push_devices.seen_keys else '[]'::jsonb end,
        last_attempt=case when farm_secure.push_devices.session_digest=excluded.session_digest then farm_secure.push_devices.last_attempt else null end,
        claim_id=case when farm_secure.push_devices.session_digest=excluded.session_digest then farm_secure.push_devices.claim_id else null end;
    return '{"ok":true}'::jsonb;
  when 'push_status' then
    return jsonb_build_object('enabled',exists(select 1 from farm_secure.push_devices where session_digest=p->>'digest' and hash=p->>'hash'));
  when 'push_remove' then
    delete from farm_secure.push_devices where hash=p->>'hash' and session_digest=p->>'digest';
    return '{"ok":true}'::jsonb;
  when 'push_list' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'hash',x.hash,'endpoint',x.endpoint,'role',case when s.member is not null then 'Owner' else 'Worker' end,
      'contact',m.contact,'name',wp.name,'actor',wp.id))
      from farm_secure.push_devices x join public.farm_sessions s on s.digest=x.session_digest
      left join public.farm_members m on m.uid=s.member left join public.worker_passes wp on wp.id=s.worker
      where s.expires>now() and (m.approved or wp.id is not null)),'[]'::jsonb);
  when 'push_claim' then
    if jsonb_typeof(p->'keys') is distinct from 'array' or jsonb_array_length(p->'keys')>100 then raise exception 'Invalid alert keys'; end if;
    if exists(select 1 from jsonb_array_elements_text(p->'keys') k where k !~ '^[a-f0-9]{64}$') then raise exception 'Invalid alert key'; end if;
    perform pg_advisory_xact_lock(78429676);
    if not exists(select 1 from farm_secure.push_devices x join public.farm_sessions s on s.digest=x.session_digest
      left join public.farm_members m on m.uid=s.member left join public.worker_passes wp on wp.id=s.worker
      where x.hash=p->>'hash' and s.expires>now() and (m.approved or wp.id is not null))
      then return '{"claimed":false}'::jsonb;end if;
    if not exists(select 1 from farm_secure.push_devices x,jsonb_array_elements_text(p->'keys') k where x.hash=p->>'hash' and not(x.seen_keys ? k)) then
      update farm_secure.push_devices set seen_keys=p->'keys' where hash=p->>'hash' and claim_id is null;
      return '{"claimed":false}'::jsonb;
    end if;
    update farm_secure.push_devices set last_attempt=now(),claim_id=(p->>'claim')::uuid
      where hash=p->>'hash' and (last_attempt is null or last_attempt<now()-interval '5 minutes');
    return jsonb_build_object('claimed',found);
  when 'push_mark' then
    update farm_secure.push_devices set seen_keys=p->'keys',claim_id=null
      where hash=p->>'hash' and claim_id=(p->>'claim')::uuid;
    return jsonb_build_object('ok',found);
  when 'push_drop' then
    delete from farm_secure.push_devices where hash=p->>'hash' and claim_id=(p->>'claim')::uuid;
    return '{"ok":true}'::jsonb;
  when 'push_test_claim' then
    update farm_secure.push_devices set test_at=now() where hash=p->>'hash' and session_digest=p->>'digest'
      and (test_at is null or test_at<now()-interval '1 minute') returning endpoint into person;
    if not found then return '{"ok":false}'::jsonb;end if;
    return jsonb_build_object('ok',true,'endpoint',person);
  when 'authorize' then
    if p->>'approve'='true' then
      update public.farm_members set approved=true where uid=(p->>'uid')::uuid and contact=p->>'contact';
    else
      delete from public.farm_members where uid=(p->>'uid')::uuid and contact=p->>'contact';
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
end $function$
;
COMMIT;
