import { readFileSync } from 'node:fs';
import { agentFor, analyse, fileLines, parseRobots, targetOf, vendorNotes, verdictSentence } from '../src/index.ts';

const robots = parseRobots(readFileSync(new URL('./robots.txt', import.meta.url), 'utf8'));
const agents = ['GPTBot', 'Googlebot', 'Applebot', 'ChatGPT-User'].map(agentFor);
const targets = ['https://shop.example.com/drafts/published/kettle', 'shop.example.com/cart/help', '/tmp/export.csv']
  .map(targetOf)
  .filter((target) => target !== undefined);

for (const row of analyse(robots, targets, agents)) {
  for (const pair of row) {
    console.log(verdictSentence(pair));
    for (const note of vendorNotes(pair, robots).filter((note) => note.status === 'warn'))
      console.log(`  ${note.title}`);
  }
  console.log();
}

for (const line of fileLines(robots, undefined).filter((line) => line.note)) {
  console.log(`line ${line.number}, ${line.text}\n  ${line.note}`);
}
