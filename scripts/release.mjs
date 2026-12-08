#!/usr/bin/env node
// Sürüm çıkar: kontrol → sürüm yaz → imzala → paketle → commit+tag → release → main'i it.
//
//   npm run release -- [patch|minor|major|X.Y.Z] [--dry-run]
//
// Ayar sormaz; her şey src/manifest.json'dan okunur:
//   gecko.id, gecko.update_url  → depo (owner/repo) ve dal (raw.githubusercontent.com/<o>/<r>/<dal>/updates.json)
// Gerekenler: `gh auth login` + AMO anahtarı (WEB_EXT_API_KEY/SECRET ya da AMO_JWT_ISSUER/SECRET).
//
// SIRA BİLİNÇLİ: updates.json yayındaki kurulumlara "güncelle" der, bu yüzden EN SON (main push'u ile)
// canlıya çıkar. Release'in dosyaları ondan önce hazır olur; tersi, Firefox'a olmayan dosyayı gösterirdi.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MANIFEST = join(ROOT, 'src/manifest.json');
const UPDATES = join(ROOT, 'updates.json');
// install.html ve "latest" linkleri bu adları bekler — değiştirme.
const XPI_LATEST = 'ulak-ekran-goruntusu.xpi';
const CHROME_ZIP = 'ulak-chrome.zip';
const xpiName = (v) => `ulak-ekran-goruntusu-${v}.xpi`;

export function nextVersion(cur, arg = 'patch') {
  if (/^\d+\.\d+\.\d+$/.test(arg)) return arg;
  const [a, b, c] = cur.split('.').map(Number);
  if (arg === 'major') return `${a + 1}.0.0`;
  if (arg === 'minor') return `${a}.${b + 1}.0`;
  if (arg === 'patch') return `${a}.${b}.${c + 1}`;
  throw new Error(`Bilinmeyen sürüm argümanı: ${arg} (patch|minor|major|X.Y.Z)`);
}

export function repoFromUpdateUrl(url) {
  const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/updates\.json$/);
  if (!m) throw new Error(`update_url GitHub raw adresi değil: ${url}`);
  return { repo: m[1], branch: m[2] };
}

export const updatesJson = (id, version, link) =>
  JSON.stringify({ addons: { [id]: { updates: [{ version, update_link: link }] } } }, null, 2) + '\n';

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8' }).trim();
const ok = (cmd, args) => { try { out(cmd, args); return true; } catch { return false; } };

function main(argv) {
  const dry = argv.includes('--dry-run');
  const arg = argv.find((a) => !a.startsWith('--')) ?? 'patch';

  const manifestText = readFileSync(MANIFEST, 'utf8');
  const m = JSON.parse(manifestText);
  const { id, update_url } = m.browser_specific_settings.gecko;
  const { repo, branch } = repoFromUpdateUrl(update_url);
  const version = nextVersion(m.version, arg);
  const tag = `v${version}`;
  const key = process.env.WEB_EXT_API_KEY ?? process.env.AMO_JWT_ISSUER;
  const secret = process.env.WEB_EXT_API_SECRET ?? process.env.AMO_JWT_SECRET;

  // --- ön kontrol: hiçbir şey değişmeden önce, hepsini birden raporla ---
  const problems = [];
  if (out('git', ['branch', '--show-current']) !== branch) problems.push(`'${branch}' dalında değilsin`);
  if (out('git', ['status', '--porcelain'])) problems.push('çalışma ağacı temiz değil (commit et ya da sakla)');
  if (!ok('git', ['fetch', '--quiet', 'origin', branch])) problems.push(`origin'e ulaşılamadı (git fetch) — push da düşerdi`);
  else if (out('git', ['rev-list', '--count', `HEAD..origin/${branch}`]) !== '0') problems.push(`origin/${branch} ileride — önce pull`);
  if (ok('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]) || ok('git', ['ls-remote', '--exit-code', '--tags', 'origin', tag]))
    problems.push(`${tag} etiketi zaten var`);
  if (!ok('gh', ['auth', 'status'])) problems.push('gh oturumu yok → gh auth login');
  if (!key || !secret) problems.push('AMO anahtarı yok → export AMO_JWT_ISSUER=... AMO_JWT_SECRET=...');

  console.log(`${m.version} → ${version}  (${repo}, dal ${branch})`);
  if (dry) {
    problems.forEach((p) => console.log(`  ✗ ${p}`));
    console.log(problems.length ? `--dry-run: ${problems.length} engel var.` : '--dry-run: yayına hazır.');
    return;
  }
  if (problems.length) {
    problems.forEach((p) => console.error(`  ✗ ${p}`));
    console.error('DURDU — hiçbir şey değişmedi.');
    process.exit(1);
  }
  run('npm', ['run', 'check']);

  // --- sürümü yaz + imzala: imza düşerse manifest eski haline döner ---
  const bumped = manifestText.replace(`"version": "${m.version}"`, `"version": "${version}"`);
  if (JSON.parse(bumped).version !== version) throw new Error('manifestte "version" satırı bulunamadı — biçim değişmiş, durdu');
  writeFileSync(MANIFEST, bumped);
  const tmp = mkdtempSync(join(tmpdir(), 'ulak-release-'));
  try {
    // Anahtarlar argüman değil ortam değişkeni: argümanlar `ps` çıktısında herkese görünür.
    run('npx', ['--yes', 'web-ext', 'sign', '--source-dir', 'src', '--artifacts-dir', tmp, '--channel=unlisted'],
      { env: { ...process.env, WEB_EXT_API_KEY: key, WEB_EXT_API_SECRET: secret } });
  } catch (e) {
    writeFileSync(MANIFEST, manifestText);
    console.error('İmza başarısız — manifest geri alındı.');
    throw e;
  }
  // AMO bu sürümü artık tüketti: buradan sonra hata olursa aynı sürüm yeniden imzalanamaz,
  // dosyalar publish/'de kalır ve elle tamamlanır (aşağıdaki mesajlar ne yapılacağını söyler).
  const pub = join(ROOT, 'publish');
  mkdirSync(pub, { recursive: true });
  const signed = readdirSync(tmp).find((f) => f.endsWith('.xpi'));
  if (!signed) throw new Error(`web-ext sign başarılı döndü ama ${tmp} içinde .xpi yok — AMO panelinden indir`);
  copyFileSync(join(tmp, signed), join(pub, xpiName(version)));
  copyFileSync(join(tmp, signed), join(pub, XPI_LATEST));
  run('npx', ['--yes', 'web-ext', 'build', '--source-dir', 'src', '--artifacts-dir', pub,
    `--filename=${CHROME_ZIP}`, '--overwrite-dest']);

  const link = `https://github.com/${repo}/releases/download/${tag}/${xpiName(version)}`;
  writeFileSync(UPDATES, updatesJson(id, version, link));

  const assets = [xpiName(version), XPI_LATEST, CHROME_ZIP].map((f) => join(pub, f));
  try {
    run('git', ['add', 'src/manifest.json', 'updates.json']);
    run('git', ['commit', '-m', tag]);
    run('git', ['tag', tag]);
    run('git', ['push', 'origin', tag]);
    run('gh', ['release', 'create', tag, ...assets, '--repo', repo, '--verify-tag',
      '--title', `Ulak ${version}`, '--notes', `Sürüm ${tag}`]);
    run('git', ['push', 'origin', branch]); // updates.json burada canlıya çıkar
  } catch (e) {
    console.error(`\nYARIDA KALDI — ${tag} AMO'da imzalı. Dosyalar: ${pub}`);
    console.error(`Kaldığın yerden: git push origin ${tag} && gh release create ${tag} ${assets.join(' ')} --verify-tag && git push origin ${branch}`);
    throw e;
  }
  console.log(`\n✓ ${tag} yayında: https://github.com/${repo}/releases/tag/${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
