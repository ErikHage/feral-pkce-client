// Packs the package as npm would publish it, installs the tarball into a
// scratch project, and imports it as a consumer would. The package is ESM only,
// so this is the check that its exports map, its types and its one entry are
// all in the tarball, and that nothing it imports is missing.
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'pkce-client-'));
// npm's own CLI, run under this Node, so no shell is needed: on Windows `npm`
// is a .cmd, and a shell given an argument list warns DEP0190. Run from an npm
// script, npm says where its CLI is. Run directly, use the npm that came with
// this Node: beside it on Windows, under lib/ elsewhere. Without either, run
// `npm`, which needs no shell outside Windows
const npmCli =
  process.env.npm_execpath ??
  [
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].find((path) => existsSync(path));
if (npmCli === undefined && process.platform === 'win32') {
  throw new Error(
    "npm's CLI isn't beside this Node. Run this script with npm, as `npm run`, which says where it is",
  );
}
// Under `npm publish --dry-run`, npm passes npm_config_dry_run down to this
// script, and the pack and install below would inherit it, writing and
// installing nothing
const env = { ...process.env };
delete env.npm_config_dry_run;
const npm = (args, cwd) =>
  npmCli === undefined
    ? execFileSync('npm', args, { cwd, env, encoding: 'utf8' })
    : execFileSync(process.execPath, [npmCli, ...args], { cwd, env, encoding: 'utf8' });

// Node has the same Web Crypto, fetch and btoa as a browser. Storage and
// navigation are given, as a test would give them
const probe = `import { PkceSignOnError, challengeFor, createPkceClient } from '@feral-auth/pkce-client';

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

// RFC 7636, Appendix B
const challenge = await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
if (challenge !== 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM') {
  fail('wrong challenge for the RFC 7636 verifier: ' + challenge);
}

const stored = new Map();
let sentTo;
const client = createPkceClient({
  applicationId: 'check',
  redirectUri: 'http://app.invalid/callback',
  authorizeUrl: 'http://auth.invalid/authorize',
  tokenUrl: 'http://auth.invalid/token',
  revokeUrl: 'http://auth.invalid/revoke',
  storage: {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: (key) => stored.delete(key),
  },
  // Node has no localStorage
  tokenStorage: {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  },
  fetch: async () => new Response(null, { status: 503 }),
  navigate: (url) => {
    sentTo = new URL(url);
  },
});

if ((await client.getAccessToken()) !== null) {
  fail('getAccessToken gave a token before any sign-on');
}
await client.signOut();

await client.startSignOn();
if (sentTo?.searchParams.get('code_challenge_method') !== 'S256') {
  fail('startSignOn did not send the tab to /authorize with an S256 challenge: ' + sentTo);
}

const answer = new URLSearchParams({ code: 'a-code', state: sentTo.searchParams.get('state') });
try {
  await client.completeSignOn(answer);
  fail('signed on although feral answered 503');
} catch (error) {
  if (!(error instanceof PkceSignOnError) || error.reason !== 'unavailable') {
    fail('expected a PkceSignOnError for unavailable, got: ' + error);
  }
}`;

try {
  // Built already by whatever ran this, so --ignore-scripts. npm 10 runs
  // `prepare` regardless, and its output lands on stdout, so what was packed is
  // read from the tarball rather than from npm's output.
  npm(['pack', '--ignore-scripts', '--pack-destination', work], root);
  const [tarball, ...others] = readdirSync(work).filter((file) => file.endsWith('.tgz'));
  if (tarball === undefined || others.length > 0) {
    throw new Error(
      `expected npm pack to write one tarball, found: ${readdirSync(work).join(', ')}`,
    );
  }
  // Windows has had bsdtar since 10; it reads .tgz like GNU tar does
  const files = execFileSync('tar', ['-tzf', tarball], { cwd: work, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path !== '')
    .map((path) => path.replace(/^package\//, ''));
  console.log(`packed ${tarball}: ${files.join(', ')}`);

  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'check', private: true }));
  npm(['install', '--no-audit', '--no-fund', join(work, tarball)], work);

  writeFileSync(join(work, 'check.mjs'), probe);
  execFileSync(process.execPath, ['check.mjs'], { cwd: work, stdio: 'inherit' });
  console.log('import: ok');
} finally {
  rmSync(work, { recursive: true, force: true });
}
