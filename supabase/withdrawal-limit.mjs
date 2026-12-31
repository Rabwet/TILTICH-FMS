// SQL is a snapshot. To tune the shared limit, change domain.mjs and pipe this
// script's --next output to a new migration. Never edit an applied migration.
import {maxWithdrawalDays} from '../domain.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const sql=readFileSync(new URL('./migrations/20261229203045_tiltich_v18.sql',import.meta.url),'utf8')
const fn=sql.match(/create function farm_secure\.after_entry\(\)[\s\S]*?end \$entry\$;/)?.[0]
assert(fn && Number.isInteger(maxWithdrawalDays) && maxWithdrawalDays>0)
const pattern=/not between 0 and \d+ then raise exception 'Check the withdrawal date\.'/
assert(pattern.test(fn))
const tuned=fn.replace(pattern,"not between 0 and "+maxWithdrawalDays+" then raise exception 'Check the withdrawal date.'")
if(process.argv.includes('--next')) console.log(tuned.replace('create function','create or replace function'))
else assert.equal(fn,tuned,'Regenerate the withdrawal guard from maxWithdrawalDays.')
