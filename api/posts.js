// The homepage's Field Notes notebook asks this for the three newest Substack posts.
// Browsers are not allowed to read Substack's feed from another site, so the site fetches it here instead.
// Answers are cached at the edge for 30 minutes, and an old answer keeps being served for a week if Substack is unreachable.
const FEED = 'https://aigenx.substack.com/feed';
const HOW_MANY = 3;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

function field(item, tag) {
  const m = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  if (!m) return '';
  const raw = m[1].trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return (cdata ? cdata[1] : decode(raw)).replace(/\s+/g, ' ').trim();
}

export function parseFeed(xml) {
  const posts = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = field(item, 'title');
    const url = field(item, 'link').split('?')[0];
    const date = new Date(field(item, 'pubDate'));
    if (!title || Number.isNaN(date.getTime()) || !/^https:\/\/aigenx\.substack\.com\/p\/[\w-]+$/.test(url)) continue;
    posts.push({ title, url, date: date.toISOString() });
    if (posts.length === HOW_MANY) break;
  }
  return posts;
}

export async function GET() {
  try {
    const res = await fetch(FEED, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; aiforgenxpodcast.com homepage)',
        accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`feed answered ${res.status}`);
    const posts = parseFeed(await res.text());
    if (posts.length < HOW_MANY) throw new Error('feed had fewer posts than expected');
    return Response.json({ posts }, {
      headers: { 'cache-control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=604800' },
    });
  } catch (err) {
    return Response.json({ posts: [], error: String(err && err.message || err) }, {
      status: 502,
      headers: { 'cache-control': 'no-store' },
    });
  }
}
