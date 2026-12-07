// Supprime toutes les clés du KV licences (nettoyage après les tests). Usage : node purge-test-keys.mjs
import { execSync } from 'node:child_process';
const NS = '--namespace-id 6e64b0556a4f4c34a5ef8b979b6ac3f7 --remote';
const keys = JSON.parse(execSync('npx wrangler kv key list ' + NS, { encoding: 'utf8' }));
for (const k of keys) {
  execSync('npx wrangler kv key delete ' + NS + ' "' + k.name + '"', { stdio: 'ignore' });
  console.log('supprimée : ' + k.name.split(':')[0] + ':…');
}
console.log(keys.length + ' clé(s) supprimée(s).');
