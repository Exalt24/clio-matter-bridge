import { ok, eq, throws, report } from './_assert.mjs';
import { ClioClient } from '../src/lib/clio-client.mjs';
import {
  MATTER_FIELDS,
  SYSTEM_PROMPT,
  buildMessages,
  describeMatter,
  fetchMatter,
  ollamaChat,
} from '../src/lib/matter-model.mjs';

const matter = {
  id: 42,
  status: 'Open',
  open_date: '2026-08-01',
  billable: true,
  description: 'Smith v. Jones, residential purchase',
  client: { id: 7, name: 'Harriet Okonkwo-Fairbanks' },
  custom_field_added_later: 'Robert Jones',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// ---------- what reaches the model, checked on the wire ----------
const wire = [];
const chat = ollamaChat({
  model: 'stand-in',
  fetchImpl: async (url, init) => {
    wire.push({ url, body: init.body });
    return json({ message: { content: '  The matter is open.  ' } });
  },
});
const result = await describeMatter(matter, chat);
eq(result.reply, 'The matter is open.', 'CONTROL the reply is returned, trimmed');
eq(wire.length, 1, 'one model call');
eq(wire[0].url, 'http://127.0.0.1:11434/api/chat', 'the default host is this machine');
for (const secret of ['Smith', 'Jones', 'Harriet', 'Okonkwo', 'Robert', 'residential']) {
  ok(!wire[0].body.includes(secret), `request body does not contain ${secret}`);
}
const sent = JSON.parse(wire[0].body);
eq(sent.messages.length, 2, 'a system prompt and the record, nothing else');
eq(sent.messages[0].content, SYSTEM_PROMPT, 'the system prompt is fixed text');
eq(JSON.parse(sent.messages[1].content), { id: 42, status: 'Open', open_date: '2026-08-01', billable: true },
  'the user message is exactly the allowlisted record');
eq(sent.stream, false, 'no streaming');
eq(result.sent, sent.messages[1].content, 'the returned "sent" is what went out');
ok(result.audit.fields_withheld.includes('description'), 'audit names the withheld fields');

// ---------- an identifier inside an allowed field stops the call ----------
let calls = 0;
await throws(
  () => describeMatter({ id: 1, matter_stage: { name: 'Call jane@example.invalid' } }, async () => { calls += 1; }),
  /Fix the allowlist/,
  'an identifier in an allowlisted field raises'
);
eq(calls, 0, 'and the model is never called');
eq(buildMessages({ id: 1, matter_stage: { name: 'Discovery' } }).messages.length, 2, 'CONTROL a plain stage name passes');

// ---------- model errors surface ----------
await throws(
  () => ollamaChat({ model: 'x', fetchImpl: async () => json({}, 404) })([]),
  /Ollama returned 404/,
  'an HTTP error is raised'
);
await throws(
  () => ollamaChat({ model: 'x', fetchImpl: async () => json({ message: { content: '' } }) })([]),
  /empty reply/,
  'an empty reply is raised'
);

// ---------- reading the matter through the real client, against a stand-in Clio ----------
const requested = [];
const client = new ClioClient(
  { region: { apiBase: 'https://clio.invalid/api/v4' } },
  {
    minIntervalMs: 0,
    sleepImpl: async () => {},
    tokenProvider: async () => ({ accessToken: 'stand-in-token' }),
    fetchImpl: async (url) => {
      requested.push(new URL(url));
      return json({ data: matter });
    },
  }
);
const fetched = await fetchMatter(client, 42);
eq(fetched.id, 42, 'CONTROL the matter is returned');
eq(requested[0].pathname, '/api/v4/matters/42', 'one matter by id');
eq(requested[0].searchParams.get('fields'), MATTER_FIELDS, 'only the boundary fields are requested');
ok(!/description|client/.test(MATTER_FIELDS), 'description and client are never requested');
await throws(() => fetchMatter(client, Number('abc')), /positive integer/, 'a non numeric id is refused');
eq(requested.length, 1, 'and no request is made for it');

report('matter-model');
