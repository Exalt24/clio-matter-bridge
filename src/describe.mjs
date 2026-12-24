import { readFileSync } from 'node:fs';
import { describeMatter, fetchMatter, ollamaChat } from './lib/matter-model.mjs';

// node src/describe.mjs --id <matterId>          reads the matter from Clio
// node src/describe.mjs --file <matter.json>     reads a saved record, no account

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};

const file = option('--file');
const id = option('--id');
if (!file === !id) {
  console.error('usage: node src/describe.mjs (--id <matterId> | --file <matter.json>) [--model <ollama model>]');
  process.exit(2);
}

let matter;
if (file) {
  matter = JSON.parse(readFileSync(file, 'utf8'));
} else {
  const { loadConfig } = await import('./lib/config.mjs');
  const { ClioClient } = await import('./lib/clio-client.mjs');
  matter = await fetchMatter(new ClioClient(loadConfig()), Number(id));
}

const model = option('--model') || process.env.OLLAMA_MODEL || 'qwen3.5:4b';
const { reply, sent, audit } = await describeMatter(matter, ollamaChat({ model, host: process.env.OLLAMA_URL }));
console.log(`model:  ${model}`);
console.log(`sent:   ${sent}`);
console.log(`audit:  ${JSON.stringify(audit)}`);
console.log(`reply:  ${reply}`);
