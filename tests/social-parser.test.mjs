import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPublicUrl,
  normalizeLiveMatches,
  buildSocialPivotLinks,
} from '../js/social-parser.js';

test('classifyPublicUrl extracts Instagram profile handles and skips posts/reels', () => {
  const profile = classifyPublicUrl('https://www.instagram.com/example.user/');
  assert.equal(profile.category, 'Instagram');
  assert.equal(profile.handle, '@example.user');
  assert.equal(profile.isProfile, true);

  const post = classifyPublicUrl('https://instagram.com/p/Cx123456789/');
  assert.equal(post.category, 'Instagram');
  assert.equal(post.handle, null);
  assert.equal(post.isProfile, false);

  const reel = classifyPublicUrl('https://www.instagram.com/reel/AbCdEf/');
  assert.equal(reel.category, 'Instagram');
  assert.equal(reel.handle, null);
});

test('classifyPublicUrl detects other social, news, and image platforms', () => {
  const li = classifyPublicUrl('https://www.linkedin.com/in/jane-doe/');
  assert.equal(li.category, 'Social');
  assert.equal(li.handle, 'jane-doe');
  assert.equal(li.isProfile, true);

  const x = classifyPublicUrl('https://x.com/sherlock_dev');
  assert.equal(x.category, 'Social');
  assert.equal(x.handle, '@sherlock_dev');

  const news = classifyPublicUrl('https://www.bbc.com/news/technology-123');
  assert.equal(news.category, 'News & Blogs');

  const img = classifyPublicUrl('https://unsplash.com/photos/portrait-123');
  assert.equal(img.category, 'Image Platforms');
});

test('classifyPublicUrl handles invalid or non-http URLs safely', () => {
  assert.equal(classifyPublicUrl('javascript:alert(1)').domain, 'unknown');
  assert.equal(classifyPublicUrl('not-a-url').category, 'Web');
});

test('normalizeLiveMatches deduplicates and prioritizes Instagram profiles cleanly', () => {
  const normalized = normalizeLiveMatches([
    { url: 'https://example.org/photo', title: 'Generic', score: 80, provider: 'Google Vision' },
    { url: 'https://www.instagram.com/real_handle/', title: 'Profile', score: 78, provider: 'Google Vision' },
    { url: 'https://example.org/photo', title: 'Duplicate', score: 99, provider: 'Google Vision' },
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].category, 'Instagram');
  assert.equal(normalized[0].handle, '@real_handle');
  assert.equal(normalized[0].isLive, true);
});

test('buildSocialPivotLinks generates site:instagram.com public search links', () => {
  const links = buildSocialPivotLinks('Aarav Mehta');
  assert.ok(links.length >= 3);
  assert.ok(links[0].url.includes('site%3Ainstagram.com'));
  assert.deepEqual(buildSocialPivotLinks('   '), []);
});
