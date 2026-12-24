import { prepareForModel, MATTER_ALLOWLIST } from './confidentiality.mjs';

// The model client. A matter reaches a model only as the `outbound` string that
// prepareForModel returns. There is no free-text question argument on purpose:
// text typed by a user can name a party and would go around the boundary.

export const MATTER_FIELDS =
  'id,status,open_date,close_date,billable,practice_area{id,name},matter_stage{id,name}';

export const SYSTEM_PROMPT =
  'You describe the administrative state of one law firm matter from a JSON record. ' +
  'Use only the values in the record. Do not guess names, parties or facts. ' +
  'Answer in at most three plain sentences.';

export async function fetchMatter(client, id) {
  if (!Number.isInteger(id) || id <= 0) throw new TypeError('matter id must be a positive integer');
  const res = await client.request(`/matters/${id}`, { fields: MATTER_FIELDS });
  if (!res?.data) throw new Error(`Clio returned no matter for id ${id}`);
  return res.data;
}

export function buildMessages(matter) {
  const { outbound, audit } = prepareForModel(matter, { allowlist: MATTER_ALLOWLIST });
  return {
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: outbound },
    ],
    audit,
  };
}

export function ollamaChat({ model, host = 'http://127.0.0.1:11434', fetchImpl = fetch }) {
  return async (messages) => {
    const res = await fetchImpl(`${host}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false, think: false, options: { temperature: 0 } }),
    });
    if (!res.ok) throw new Error(`Ollama returned ${res.status} for model ${model}`);
    const reply = (await res.json())?.message?.content?.trim();
    if (!reply) throw new Error(`Ollama returned an empty reply from model ${model}`);
    return reply;
  };
}

export async function describeMatter(matter, chat) {
  const { messages, audit } = buildMessages(matter);
  return { reply: await chat(messages), sent: messages[1].content, audit };
}
