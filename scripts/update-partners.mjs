// Rebuilds data/partners.json from PAYBACK's public sitemap (no login needed).
//
//   node scripts/update-partners.mjs [--input sitemap.xml] [--output partners.json] [--summary summary.md]
//
// Exits with an error, leaving the file untouched, if the download fails or
// the result looks incomplete.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const SITEMAP_URL = 'https://www.payback.de/onsflows/sitemap.xml';
const MIN_ENTRIES = { partners: 300, giftCards: 30 };
const MIN_RATIO = 0.8; // fail if a list shrinks by more than 20 %

// Partners that only sell gift cards; keep in sync with GIFT_CARD_PARTNER_RE in the userscript
const GIFT_CARD_PARTNER_RE = /everywish|gutschein/;

const { values: args } = parseArgs({
  options: {
    input: { type: 'string' },
    output: { type: 'string', default: 'data/partners.json' },
    summary: { type: 'string' },
  },
});

async function loadSitemap() {
  if (args.input) return readFileSync(args.input, 'utf8');
  const res = await fetch(SITEMAP_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; partner-list-updater)' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Sitemap request failed: HTTP ${res.status}`);
  return res.text();
}

const slugs = (paths, re) =>
  [...new Set(paths.map((p) => p.match(re)?.[1]).filter(Boolean))].sort();

const xml = await loadSitemap();
const paths = [...xml.matchAll(/<loc>\s*https:\/\/www\.payback\.de(\/[^<\s]*)/g)].map((m) => m[1]);
const found = {
  partners: slugs(paths, /^\/shop\/([a-z0-9-]+)\/?$/),
  // "/praemien/ikea-gutschein" and "/praemien/produkt/ikea-gutschein-wert-10-euro_123" are both "ikea"
  giftCards: slugs(
    paths.map((p) => p.replace(/^\/praemien\/produkt\/([a-z0-9-]+?)-wert-.*$/, '/praemien/$1')),
    /^\/praemien\/([a-z0-9-]*gutschein)\/?$/
  ).map((s) => s.replace(/-gutschein$/, '')),
};
found.giftCards = [...new Set(found.giftCards)].sort();

const previous = existsSync(args.output)
  ? JSON.parse(readFileSync(args.output, 'utf8'))
  : { partners: [], giftCards: [] };

for (const key of ['partners', 'giftCards']) {
  const min = Math.max(MIN_ENTRIES[key], Math.ceil(previous[key].length * MIN_RATIO));
  if (found[key].length < min) {
    throw new Error(`Only ${found[key].length} ${key} found, expected at least ${min}; keeping the old list`);
  }
}

const today = new Date().toISOString().slice(0, 10);
const summary = [
  '## Summary',
  '',
  "Automatic update of `data/partners.json` from PAYBACK's public sitemap.",
  '',
  '**Before merging:** review the added partners, then approve the pending CI run below. GitHub holds back CI on pull requests opened by a workflow.',
  '',
];

function merge(key, extra = () => ({})) {
  const known = new Map(previous[key].map((e) => [e.slug, e]));
  const current = new Set(found[key]);
  const added = found[key].filter((s) => !known.has(s));
  const removed = [...known.keys()].filter((s) => !current.has(s));
  const list = (items) => items.map((s) => `\`${s}\``).join(', ') || 'none';
  console.log(`${key}: ${found[key].length} (+${added.length} / -${removed.length})`);
  summary.push(`### ${key}: ${found[key].length}`, '', `- Added: ${list(added)}`, `- Removed: ${list(removed)}`, '');
  return found[key].map((slug) => ({ slug, ...extra(slug), firstSeen: known.get(slug)?.firstSeen ?? today }));
}

const result = {
  source: SITEMAP_URL,
  partners: merge('partners', (slug) => ({ giftCardPartner: GIFT_CARD_PARTNER_RE.test(slug) })),
  giftCards: merge('giftCards'),
};

// One entry per line keeps diffs readable
const lines = (entries) => entries.map((e) => `    ${JSON.stringify(e)}`).join(',\n');
writeFileSync(
  args.output,
  `{\n  "source": ${JSON.stringify(result.source)},\n  "partners": [\n${lines(result.partners)}\n  ],\n  "giftCards": [\n${lines(result.giftCards)}\n  ]\n}\n`
);
if (args.summary) writeFileSync(args.summary, summary.join('\n'));
