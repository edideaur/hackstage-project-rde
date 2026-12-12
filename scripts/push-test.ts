// Sends a test push to one member's devices: `bun run push:test <memberId> [type]`.
// Needs VAPID_* env vars and the same database the server uses (stop the server first if it
// runs on a PGlite directory; only one process can open it).
import {closeDatabase, ensureDatabase} from '../src/server/db';
import {sendToMember} from '../src/server/push';
import {isPushType, pushTypes} from '../src/server/push-logic';

const [memberId, rawType = 'summary_published'] = Bun.argv.slice(2);
if (!memberId || !isPushType(rawType)) {
  console.error(`Usage: bun run push:test <memberId> [${pushTypes.join('|')}]`);
  process.exit(1);
}

const db = await ensureDatabase();
const result = await sendToMember(memberId, rawType, {
  title: 'Notificare de test',
  body: 'Dacă vezi mesajul acesta, notificările Quorum funcționează pe dispozitivul tău.',
  url: '/members/push',
  tag: 'push-test',
}, {db, ignoreQuietHours: true});
console.log(JSON.stringify(result));
await closeDatabase();
