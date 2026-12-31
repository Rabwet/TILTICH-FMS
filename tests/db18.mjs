import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync} from 'node:fs'
export async function startV18(){
 const db=new PGlite({extensions:{pgcrypto}})
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);create schema extensions;create extension pgcrypto with schema extensions;grant usage on schema extensions to service_role;")
 await db.exec(readFileSync('supabase/migrations/202612200001_tiltich.sql','utf8'))
 for(const name of ['20261229203045_tiltich_v18','20261230085809_owner_approval_email_notifications','20261230092535_private_web_push_subscriptions'])
   await db.exec(readFileSync('supabase/migrations/'+name+'.sql','utf8'))
 return db
}
