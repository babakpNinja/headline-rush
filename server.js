'use strict';
const express = require('express');
const path = require('path');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// --- tiny https GET helper (returns string) ---
function fetchText(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'HeadlineRush/1.0', ...headers } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetchText(res.headers.location, headers));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode + ' for ' + url)); }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timeout ' + url)));
  });
}
const fetchJson = async (url, headers) => JSON.parse(await fetchText(url, headers));

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}
const decode = (s) => s
  .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
  .replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').trim();

// --- Source 1: Google News RSS (general world headlines + source) ---
async function googleNews() {
  const xml = await fetchText('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en');
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const out = [];
  for (const it of items) {
    const tm = it.match(/<title>([\s\S]*?)<\/title>/);
    const sm = it.match(/<source[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/source>/);
    if (!tm || !sm) continue;
    let title = decode(tm[1]);
    const sourceName = decode(sm[2]);
    const domain = domainOf(sm[1]);
    // strip " - Source" suffix so the answer isn't given away
    title = title.replace(new RegExp('\\s*[-–—]\\s*' + sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$'), '').trim();
    if (title.length > 12 && domain) out.push({ title, sourceName, domain });
  }
  return out;
}

// --- Source 2: Hacker News (titles + scores for higher/lower) ---
async function hackerNews() {
  const ids = await fetchJson('https://hacker-news.firebaseio.com/v0/topstories.json');
  const pick = ids.slice(0, 40);
  const stories = await Promise.all(pick.map((id) =>
    fetchJson('https://hacker-news.firebaseio.com/v0/item/' + id + '.json').catch(() => null)));
  return stories.filter((s) => s && s.title && typeof s.score === 'number')
    .map((s) => ({ title: decode(s.title), score: s.score, domain: s.url ? domainOf(s.url) : 'news.ycombinator.com' }));
}

// --- offline fallback so the game never breaks ---
const FALLBACK_SOURCES = [
  { title: 'Central bank holds interest rates steady amid cooling inflation', sourceName: 'Reuters', domain: 'reuters.com' },
  { title: 'New telescope captures sharpest image yet of a distant galaxy', sourceName: 'BBC', domain: 'bbc.com' },
  { title: 'Major tech firm unveils next-generation AI chip', sourceName: 'The Verge', domain: 'theverge.com' },
  { title: 'Election officials report record early voter turnout', sourceName: 'AP News', domain: 'apnews.com' },
  { title: 'Scientists develop battery that charges in under five minutes', sourceName: 'Nature', domain: 'nature.com' },
  { title: 'Global markets rally as trade tensions ease', sourceName: 'Bloomberg', domain: 'bloomberg.com' },
  { title: 'City unveils plan to plant one million trees by 2030', sourceName: 'The Guardian', domain: 'theguardian.com' },
  { title: 'Underdog team clinches championship in overtime thriller', sourceName: 'ESPN', domain: 'espn.com' },
];
const FALLBACK_HN = [
  { title: 'Show HN: I built a tiny database in 500 lines of C', score: 412, domain: 'github.com' },
  { title: 'The hidden cost of microservices', score: 287, domain: 'martinfowler.com' },
  { title: 'A new open-source font designed for code', score: 156, domain: 'github.com' },
  { title: 'How we cut our cloud bill by 80%', score: 534, domain: 'example.com' },
  { title: 'Understanding the Raft consensus algorithm', score: 201, domain: 'raft.github.io' },
  { title: 'Why I switched back to a static site', score: 98, domain: 'bearblog.dev' },
];

const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function buildRounds(sources, hn) {
  const rounds = [];
  // Mode A: Guess the Source
  const domains = [...new Set(sources.map((s) => s.domain))];
  const usableSrc = shuffle(sources.filter((s) => domains.length >= 4));
  for (const s of usableSrc) {
    if (rounds.filter((r) => r.type === 'source').length >= 6) break;
    const distract = shuffle(domains.filter((d) => d !== s.domain)).slice(0, 3);
    if (distract.length < 3) continue;
    rounds.push({ type: 'source', headline: s.title, correct: s.domain, options: shuffle([s.domain, ...distract]) });
  }
  // Mode B: Higher or Lower (Hacker News upvotes)
  const hnShuf = shuffle(hn.filter((s) => s.score > 0));
  for (let i = 0; i + 1 < hnShuf.length && rounds.filter((r) => r.type === 'higherlower').length < 5; i += 2) {
    const a = hnShuf[i], b = hnShuf[i + 1];
    if (a.score === b.score) continue;
    rounds.push({ type: 'higherlower', a: { title: a.title, score: a.score, domain: a.domain }, b: { title: b.title, score: b.score, domain: b.domain } });
  }
  return shuffle(rounds).slice(0, 10);
}

let cache = { at: 0, rounds: null, live: false };
async function getGame() {
  if (cache.rounds && Date.now() - cache.at < 5 * 60 * 1000) return { rounds: cache.rounds, cached: true, live: cache.live };
  let sources = FALLBACK_SOURCES, hn = FALLBACK_HN, live = false;
  try { const g = await googleNews(); if (g.length >= 8) { sources = g; live = true; } } catch (e) { console.error('gnews', e.message); }
  try { const h = await hackerNews(); if (h.length >= 6) { hn = h; live = true; } } catch (e) { console.error('hn', e.message); }
  const rounds = buildRounds(sources, hn);
  cache = { at: Date.now(), rounds, live };
  return { rounds, live };
}

app.get('/api/game', async (req, res) => {
  try {
    const { rounds, live, cached } = await getGame();
    res.json({ ok: true, live: !!live, cached: !!cached, count: rounds.length, rounds, fetchedAt: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Headline Rush listening on ' + PORT));
