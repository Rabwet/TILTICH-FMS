import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const url = 'https://bwtlgsdlayafxletkvja.supabase.co/functions/v1/tiltich-operations'
const flows = [
  [
    '01',
    'Receipt and invoice review',
    10,
    [
      ['refresh', 'Find new farm documents'],
      ['receipt', 'Check weights, prices and duplicates'],
      ['invoice', 'Route supplier bills for owner review'],
      ['accounting', 'Reconcile approved records'],
    ],
  ],
  [
    '02',
    'Harvest accounting',
    30,
    [
      ['refresh', 'Read current harvest revisions'],
      ['accounting', 'Reconcile sold and home quantities'],
    ],
  ],
  [
    '03',
    'Daily herd and field care',
    60,
    [
      ['herd', 'Refresh cow health and session summaries'],
      ['crops', 'Review crop stage and forecast'],
      ['task', 'Queue assigned work for owner review'],
    ],
  ],
  [
    '04',
    'Field task sync',
    15,
    [
      ['refresh', 'Find approved assignments'],
      ['clickup', 'Create mapped ClickUp task'],
      ['tracking', 'Reconcile closed work in both systems'],
    ],
  ],
  [
    '05',
    'Moisture alerts',
    5,
    [
      ['refresh', 'Refresh sensor and plot state'],
      ['alerts', 'Check freshness and approved sender'],
    ],
  ],
  [
    '06',
    'Knowledge and compliance',
    60,
    [
      ['refresh', 'Find supplier and evidence updates'],
      ['directory', 'Update limited supplier fields'],
      ['compliance', 'Route evidence to compliance log'],
    ],
  ],
  [
    '07',
    'Research and follow-up',
    30,
    [
      ['research', 'Run the selected research tool'],
      ['task', 'Route separately requested work to owner'],
    ],
  ],
]
mkdirSync('automation/n8n', { recursive: true })
for (const [serial, title, interval, actions] of flows) {
  const schedule = {
    name: 'Nairobi schedule',
    id: randomUUID(),
    type: 'n8n-nodes-base.scheduleTrigger',
    typeVersion: 1.2,
    position: [0, 0],
    parameters: {
      rule: {
        interval: [
          interval === 60
            ? { field: 'hours', hoursInterval: 1 }
            : { field: 'minutes', minutesInterval: interval },
        ],
      },
    },
  }
  const nodes = [schedule],
    connections = {}
  let prev = schedule.name
  const connect = (a, b) => {
    connections[a] = { main: [[{ node: b, type: 'main', index: 0 }]] }
  }
  for (const [action, name] of actions) {
    nodes.push({
      name,
      id: randomUUID(),
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [nodes.length * 270, 0],
      parameters: {
        method: 'POST',
        url,
        authentication: 'genericCredentialType',
        genericAuthType: 'httpHeaderAuth',
        sendBody: true,
        specifyBody: 'json',
        jsonBody: JSON.stringify({ action }),
        options: { timeout: 100000, redirect: { redirect: { followRedirects: false } } },
      },
      retryOnFail: false,
      notes: 'Select the private Tiltich header credential. Never enter an API key in a workflow field.',
    })
    connect(prev, name)
    prev = name
  }
  const report = 'Check workflow outcomes'
  nodes.push({
    name: report,
    id: randomUUID(),
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [nodes.length * 270, 0],
    parameters: {
      jsCode:
        'const results = ' +
        JSON.stringify(actions.map((x) => x[1])) +
        ".map(name => ({step:name, state:$(name).first().json.state, count:$(name).first().json.processed || 0}));\nreturn [{json:{results, needsReview:results.some(r=>r.state==='review'), inactive:results.filter(r=>r.state==='disabled').map(r=>r.step)}}]",
    },
  })
  connect(prev, report)
  const flow = {
    name: 'Tiltich • ' + title,
    nodes,
    connections,
    active: false,
    settings: {
      executionOrder: 'v1',
      timezone: 'Africa/Nairobi',
      saveDataSuccessExecution: 'none',
      saveManualExecutions: false,
    },
    pinData: {},
  }
  writeFileSync(
    'automation/n8n/' + serial + '-' + title.toLowerCase().replaceAll(' ', '-') + '.json',
    JSON.stringify(flow, null, 2) + '\n',
  )
}
