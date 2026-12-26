-- Tiltich owner queries. The statements above the example section are read only.
select * from farm_ops.herd order by check_date nulls last, id;
select * from farm_ops.care_notes where day=(now() at time zone 'Africa/Nairobi')::date order by key;
select * from farm_ops.harvest_accounts order by day desc;
select * from farm_ops.harvest_ledger order by updated desc limit 50;
select topic, state, count(*) from farm_ops.jobs group by 1,2 order by 1,2;
select id,topic,created,payload,result,error from farm_ops.jobs where state in ('review','failed') order by created;
select id,created,payload->>'mode' as mode,result from farm_ops.jobs where topic='research' order by created desc limit 15;
select * from farm_ops.postings order by created desc limit 30;
select * from farm_ops.routines;
select slot,id,name from public.worker_passes order by slot;
select topic,enabled,last_requested from farm_ops.dispatch order by topic;
select id,b->>'name' as plot,b->>'variety' as variety,b->>'kind' as type from farm_ops.live where b->>'kind' in ('plot','block');
select name,kind,status,observed_at at time zone 'Africa/Nairobi' as weather_time_eat,
       fetched_at at time zone 'Africa/Nairobi' as received_eat,conditions,forecast,source
from farm_ops.weather_now order by name;
select r.status,r.start_time,r.end_time,r.return_message from cron.job_run_details r join cron.job j on j.jobid=r.jobid where j.jobname='tiltich-records' order by r.start_time desc limit 10;

-- EXAMPLES ONLY. Select a single example after replacing the placeholders and removing its leading comments.
-- Use a different stable request key for each new request. Repeating a key is harmless.
-- Never put a password or provider token into this file.

-- Register privately in SQL Editor after permission to send this point to Open-Meteo.
-- Use a farm record ID for a linked block or plot. Use null for an independent farm.
-- New locations use the free non-commercial service without a key.
-- insert into farm_ops.weather_sites(name,kind,target,latitude,longitude,enabled)
-- values ('Site name','block','replace-with-farm-record-id',<latitude>,<longitude>,true);
-- select farm_ops.weather_tick();
-- update farm_ops.weather_sites set enabled=false where id='<site-uuid>';

-- Owner task request. Use the actual worker slot. A draft still needs owner approval.
-- select farm_ops.request_task('unique-request-key','Check the irrigation line','Crops',(now() at time zone 'Africa/Nairobi')::date,1,'Record leaks and report the gauge reading.');

-- Research jobs require XAI_API_KEY and either the n8n research workflow or the private dispatch flag.
-- select farm_ops.enqueue('research','web-example-1',jsonb_build_object('mode','web','question','Find the latest dated Kenya Meteorological Department Nakuru outlook. Cite the official bulletin.'));
-- select farm_ops.enqueue('research','x-example-1',jsonb_build_object('mode','x','question','Find recent published tea buying centre notices for Nakuru. Label unverified reports.'));
-- select farm_ops.enqueue('research','math-example-1',jsonb_build_object('mode','code','question','Calculate the weighted average rate for sample lots of 50 kg at 26 KES/kg and 75 kg at 28 KES/kg. Show the calculation.'));
-- Optional draft from a report. Keep its task title, assignment and enterprise under owner control.
-- select farm_ops.enqueue('research','field-proposal-1',jsonb_build_object('mode','web','question','Find a current Nakuru field forecast and cite its validity dates.','propose',true,'enterprise','Crops','worker',(select id from public.worker_passes where slot=1),'name','Check drainage against the county outlook','date',(now() at time zone 'Africa/Nairobi')::date+1));

-- Receipt review. First inspect the original and compare every extracted field with the image.
-- select id,payload,result,error from farm_ops.jobs where topic in ('invoice','receipt') and state='review';
-- To approve verified values, replace the UUID and the empty object with only the corrections required.
-- Keep identifiers as strings. Do not invent values absent from the source. Never replay a linked document.
-- update farm_ops.jobs set payload=payload||jsonb_build_object('corrected',(result->'fields')||'{}'::jsonb), state='ready',error=null,available=now()
-- where id='<review job UUID>' and state='review' and topic in ('receipt','invoice') and not(payload?'existing') and result?'fields';
-- update farm_ops.jobs set state='rejected' where id='<review job UUID>' and state='review';
-- Check both the remote provider and the local record before reopening a job with an uncertain result.
-- update farm_ops.jobs set state='ready',error=null,available=now() where id='<verified safe job UUID>' and state='review';

-- Optional private runner without n8n. Only activate topics once the corresponding credentials and spending have been approved.
-- update farm_ops.dispatch set enabled=true where topic in ('research','receipt');
-- update farm_ops.dispatch set enabled=false where topic in ('research','receipt');

-- ClickUp worker mapping and routine. Only use an actual worker and a verified workspace member.
-- insert into farm_ops.worker_links(worker_id,clickup_id) select id,<numeric ClickUp user ID> from public.worker_passes where slot=<slot>;
-- update farm_ops.routines set worker_id=(select id from public.worker_passes where slot=<slot>),starts='<YYYY-MM-DD>',enabled=true where name='Irrigation check';
-- Seasonal maintenance runs once on starts unless repeat_days is set.
-- insert into farm_ops.task_links(farm_id,external_id) values('<verified Tiltich task UUID>','<verified existing ClickUp task ID>');

-- Plot-specific plan. Choose actual offsets relative to planting, harvest or pruning. These are decision prompts.
-- insert into farm_ops.crop_plans(plot,crop,latitude,longitude,approved,stages)
-- values('<registered plot ID>','<exact variety or Tea>',<latitude>,<longitude>,true,jsonb_build_array(
--   jsonb_build_object('from','planting','offset',<verified offset>,'action','Review establishment and plant gaps'),
--   jsonb_build_object('from','planting','offset',<verified offset>,'action','Check growth stage and approved top dressing plan'),
--   jsonb_build_object('from','harvest','offset',<verified negative offset>,'action','Confirm maturity and harvest clearance')));
-- Tea uses the last pruning date when from is pruning. Confirm fertiliser and pruning actions against local guidance.

-- Record actual evidence for the private Notion compliance book. Attach original supporting files there.
-- insert into farm_ops.evidence(activity,day,lot,source,quantity) values('<operation>','<YYYY-MM-DD>','<lot or field>','<input or supplier>','<quantity and unit>');

-- Enable calibrated sensor ingestion only after field configuration. Sending remains separately gated.
-- insert into farm_ops.sensors(sensor,plot,low_pct,reset_pct,enabled) values('<sensor ID>','<plot ID>',<approved low %>,<approved reset %>,true);
-- select sensor,plot,last_seen,last_pct,low from farm_ops.sensors;
