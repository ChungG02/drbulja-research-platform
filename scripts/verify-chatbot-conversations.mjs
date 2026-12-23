/** Local SQLite integration test for the D1 storage module. No network or production writes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beginConversationTurn, finishConversationTurn, parseConversationId, serializeConversationSources } from '../src/queries/chatbot/conversations.ts';

const sql = readFileSync(new URL('../migrations/0005_chatbot_conversations.sql', import.meta.url), 'utf8');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys = ON; CREATE TABLE existing_content (id INTEGER PRIMARY KEY, title TEXT); INSERT INTO existing_content VALUES (1, \'preserve\');');
sqlite.exec(sql);
const db = {
  prepare(query) { return { bind(...params) { return { query, params }; } }; },
  async batch(statements) {
    sqlite.exec('BEGIN');
    try {
      for (const {query, params} of statements) sqlite.prepare(query).run(...params);
      sqlite.exec('COMMIT');
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
const get = (query, ...args) => sqlite.prepare(query).get(...args);
const id = parseConversationId(undefined);
assert.equal(parseConversationId(id.toUpperCase()), id);
assert.throws(() => parseConversationId('bad'));
assert.throws(() => parseConversationId(null));
const turn = await beginConversationTurn(db, { conversationId: id, locale: 'en', question: 'What is SIW? 你好' });
assert.equal(get('SELECT status FROM chatbot_conversation_turns WHERE id=?', turn.id).status, 'pending');
const answer = 'A scientific answer. $$P=100$$';
await finishConversationTurn(db, turn, { status:'answered', answer, sources:[{id:1,title:'Research',url:'https://example.com/article',excerpt:'not persisted'}, {url:'javascript:alert(1)'}], model:'gpt-test', degraded:false, incomplete:false });
const row = get('SELECT * FROM chatbot_conversation_turns WHERE id=?',turn.id);
assert.equal(row.answer, answer);
assert.equal(row.question, 'What is SIW? 你好');
assert.equal(row.status,'answered');
assert.equal(row.http_status,200);
assert.equal(JSON.parse(row.sources_json).length,1);
assert.equal(JSON.parse(row.sources_json)[0].excerpt,undefined);
await finishConversationTurn(db,turn,{status:'error',httpStatus:502});
assert.equal(get('SELECT answer FROM chatbot_conversation_turns WHERE id=?',turn.id).answer,answer);
const next = await beginConversationTurn(db,{conversationId:id,locale:'en',question:'Follow up'});
await finishConversationTurn(db,next,{status:'error',httpStatus:504});
assert.equal(get('SELECT status FROM chatbot_conversation_turns WHERE id=?',next.id).status,'error');
assert.equal(get('SELECT COUNT(*) AS n FROM chatbot_conversations').n,1);
const other = await beginConversationTurn(db,{conversationId:parseConversationId(undefined),locale:'en',question:'New chat'});
await finishConversationTurn(db,other,{status:'answered',answer:'Fallback',sources:[],model:'extractive-fallback',degraded:true,incomplete:false});
assert.equal(get('SELECT degraded FROM chatbot_conversation_turns WHERE id=?',other.id).degraded,1);
await beginConversationTurn(db,{conversationId:id,locale:'ja',question:'日本語の質問'});
assert.equal(get('SELECT COUNT(*) AS n FROM chatbot_conversations').n,3);
assert.equal(get('SELECT COUNT(*) AS n FROM chatbot_conversation_turns').n,4);
// Rerunning the migration is safe and does not alter existing content or history.
sqlite.exec(sql);
assert.equal(get('SELECT COUNT(*) AS n FROM chatbot_conversation_turns').n,4);
assert.equal(get('SELECT title FROM existing_content').title,'preserve');
assert.equal(serializeConversationSources(null),'[]');
assert.throws(()=>sqlite.prepare('INSERT INTO chatbot_conversation_turns (id,conversation_id,locale,question) VALUES (?,?,?,?)').run('invalid','unknown','en','x'));
const route=readFileSync(new URL('../src/pages/api/chatbot/ask.ts',import.meta.url),'utf8');
assert.ok(route.indexOf('storedTurn = await beginConversationTurn') > route.indexOf('const verifiedResponse ='));
assert.match(route,/await internalAnswer\(/);
assert.match(route,/await persistOutcome\(\{\s*status: "answered"/);
assert.match(route,/persistOutcome\(\{ status: "error", httpStatus \}\)/);
const frontend=readFileSync(new URL('../src/site/components/DrBuljaChatbot.astro',import.meta.url),'utf8');
assert.match(frontend,/conversationHistory = \[\];\s*conversationId = crypto.randomUUID\(\)/);
assert.match(frontend,/history: conversationContext,\s*conversationId,/);
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
assert.equal(pkg.scripts.deploy,'pnpm build && pnpm chatbot:migrate:conversations && wrangler deploy');
assert.match(pkg.scripts['chatbot:migrate:conversations'],/d1 execute drbulja --remote --config wrangler.jsonc --file migrations\/0005_chatbot_conversations.sql/);
console.log('PASS: UUID validation, atomic question insert, answer and citation persistence, error, fallback, conversation grouping, locale isolation, idempotent migration, existing content preservation, route/frontend/deploy wiring.');
sqlite.close();
