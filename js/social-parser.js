/**
 * Public Web & Social URL Classifier
 * Identifies Instagram and other social profiles from public URLs returned by
 * authorized visual search APIs (Google Cloud Vision Web Detection / SerpApi Google Lens).
 */

const INSTAGRAM_NON_PROFILE_PREFIXES = new Set([
  'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct',
  'about', 'developer', 'legal', 'privacy', 'terms', 'directory', 'tags',
  'locations', 'share', 'challenge', 'oauth',
]);

const SOCIAL_HOSTS = [
  { match: /(^|\.)instagram\.com$/i, platform: 'Instagram', category: 'Instagram' },
  { match: /(^|\.)(twitter|x)\.com$/i, platform: 'X / Twitter', category: 'Social' },
  { match: /(^|\.)linkedin\.com$/i, platform: 'LinkedIn', category: 'Social' },
  { match: /(^|\.)tiktok\.com$/i, platform: 'TikTok', category: 'Social' },
  { match: /(^|\.)facebook\.com$/i, platform: 'Facebook', category: 'Social' },
  { match: /(^|\.)youtube\.com$/i, platform: 'YouTube', category: 'Social' },
  { match: /(^|\.)reddit\.com$/i, platform: 'Reddit', category: 'Social' },
  { match: /(^|\.)threads\.net$/i, platform: 'Threads', category: 'Social' },
  { match: /(^|\.)github\.com$/i, platform: 'GitHub', category: 'Social' },
];

const IMAGE_PLATFORM_HOSTS = /(^|\.)(pinterest\.|flickr\.com|unsplash\.com|pexels\.com|imgur\.com|behance\.net|dribbble\.com|wikimedia\.org|istockphoto\.com|shutterstock\.com|gettyimages\.com|deviantart\.com)/i;
const NEWS_BLOG_HOSTS = /(^|\.)(medium\.com|substack\.com|wordpress\.com|blogspot\.com|forbes\.com|bbc\.|nytimes\.com|theguardian\.com|reuters\.com|apnews\.com|ndtv\.com|thehindu\.com|indianexpress\.com|hindustantimes\.com|techcrunch\.com|theverge\.com|wikipedia\.org)/i;

/**
 * Safely parse a URL and return structured platform, category, domain, and optional @handle.
 */
export function classifyPublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { domain: 'unknown', platform: 'Web', category: 'Web', handle: null, isProfile: false };
    }
  } catch {
    return { domain: 'unknown', platform: 'Web', category: 'Web', handle: null, isProfile: false };
  }

  const host = parsed.hostname.replace(/^www\./i, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  for (const rule of SOCIAL_HOSTS) {
    if (rule.match.test(host)) {
      const info = extractHandle(rule.platform, segments);
      return {
        domain: host,
        platform: rule.platform,
        category: rule.category,
        handle: info.handle,
        isProfile: info.isProfile,
      };
    }
  }

  if (IMAGE_PLATFORM_HOSTS.test(host)) {
    return { domain: host, platform: 'Image Platform', category: 'Image Platforms', handle: null, isProfile: false };
  }
  if (NEWS_BLOG_HOSTS.test(host)) {
    return { domain: host, platform: 'News & Blog', category: 'News & Blogs', handle: null, isProfile: false };
  }
  return { domain: host, platform: 'Web', category: 'Web', handle: null, isProfile: false };
}

function extractHandle(platform, segments) {
  if (!segments.length) return { handle: null, isProfile: false };
  const first = segments[0];

  if (platform === 'Instagram') {
    if (INSTAGRAM_NON_PROFILE_PREFIXES.has(first.toLowerCase())) {
      return { handle: null, isProfile: false };
    }
    if (/^[a-zA-Z0-9._]{1,30}$/.test(first)) {
      return { handle: `@${first}`, isProfile: segments.length === 1 };
    }
    return { handle: null, isProfile: false };
  }

  if (platform === 'Threads' || platform === 'TikTok' || platform === 'YouTube') {
    if (first.startsWith('@') && first.length > 1) {
      return { handle: first, isProfile: true };
    }
    return { handle: null, isProfile: false };
  }

  if (platform === 'LinkedIn' && first.toLowerCase() === 'in' && segments[1]) {
    return { handle: segments[1], isProfile: true };
  }

  if (platform === 'Reddit' && ['user', 'u'].includes(first.toLowerCase()) && segments[1]) {
    return { handle: `u/${segments[1]}`, isProfile: true };
  }

  if (platform === 'X / Twitter') {
    const blocked = new Set(['home', 'explore', 'search', 'hashtag', 'i', 'intent', 'share']);
    if (!blocked.has(first.toLowerCase()) && /^[a-zA-Z0-9_]{1,15}$/.test(first)) {
      return { handle: `@${first}`, isProfile: segments.length === 1 };
    }
    return { handle: null, isProfile: false };
  }

  if (platform === 'GitHub') {
    const blocked = new Set(['features', 'topics', 'explore', 'orgs', 'search', 'marketplace', 'pricing']);
    if (!blocked.has(first.toLowerCase())) {
      return { handle: `@${first}`, isProfile: segments.length === 1 };
    }
  }

  return { handle: null, isProfile: false };
}

/**
 * Normalize raw API matches from Google Vision or SerpApi into Sherlock UI cards.
 */
export function normalizeLiveMatches(rawMatches = []) {
  const seen = new Set();
  const normalized = [];

  for (let i = 0; i < rawMatches.length; i++) {
    const m = rawMatches[i];
    if (!m?.url || seen.has(m.url)) continue;
    seen.add(m.url);

    const meta = classifyPublicUrl(m.url);
    const score = typeof m.score === 'number'
      ? Math.max(0, Math.min(100, Math.round(m.score)))
      : Math.max(40, 96 - i * 4);

    normalized.push({
      id: `live-${i}-${Date.now()}`,
      title: m.title || (meta.handle ? `${meta.platform} (${meta.handle})` : meta.domain),
      sourceDomain: meta.domain,
      platform: meta.platform,
      category: meta.category,
      handle: meta.handle,
      isProfile: meta.isProfile,
      captured: m.matchType || 'Live web match',
      note: m.snippet || `Returned from authorized public web visual search (${m.provider || 'API'}).`,
      src: m.thumbnail || m.imageUrl || './assets/sample-studio.jpg',
      url: m.url,
      isLive: true,
      isSample: false,
      dHash: 'live-api',
      scores: {
        overall: score,
        dHashSimilarity: score,
        aHashSimilarity: score,
        colorSimilarity: score,
        lightingSimilarity: score,
        compositionSimilarity: score,
        hammingDistance: null,
        faceSimilarity: null,
        faceDistance: null,
      },
    });
  }

  return normalized.sort((a, b) => {
    // Boost exact Instagram / profile hits cleanly at comparable scores
    const boostA = a.category === 'Instagram' && a.isProfile ? 4 : 0;
    const boostB = b.category === 'Instagram' && b.isProfile ? 4 : 0;
    return (b.scores.overall + boostB) - (a.scores.overall + boostA);
  });
}

/**
 * Build explicit public-web search links from an optional user-supplied name/username clue.
 */
export function buildSocialPivotLinks(clue = '') {
  const clean = clue.trim();
  if (!clean) return [];
  return [
    {
      name: 'Instagram via Google',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:instagram.com "${clean}"`)}`,
    },
    {
      name: 'Instagram via Bing',
      url: `https://www.bing.com/search?q=${encodeURIComponent(`site:instagram.com "${clean}"`)}`,
    },
    {
      name: 'LinkedIn via Google',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in "${clean}"`)}`,
    },
    {
      name: 'X / Twitter via Google',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:x.com OR site:twitter.com "${clean}"`)}`,
    },
  ];
}
