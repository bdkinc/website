import assert from 'node:assert/strict';
import test from 'node:test';
import { parseVideoEmbedUrl } from '@bdkinc/content/video';

const id = 'AbcD-1_2345';
const youtube = {
  provider: 'youtube',
  id,
  embedUrl: 'https://www.youtube-nocookie.com/embed/' + id,
  watchUrl: 'https://www.youtube.com/watch?v=' + id,
  defaultTitle: 'YouTube video',
};

test('YouTube links produce only canonical HTTPS watch and privacy-enhanced embed URLs', () => {
  for (const url of [
    'https://youtube.com/watch?v=' + id,
    'http://www.youtube.com/watch?list=playlist&v=' + id + '&autoplay=1',
    'https://m.youtube.com/shorts/' + id,
    'https://youtu.be/' + id + '?si=tracking',
    'https://www.youtu.be/' + id,
    'https://www.youtube.com/embed/' + id,
    'https://youtube.com/live/' + id,
    'https://youtube-nocookie.com/embed/' + id,
    '  https://www.youtube-nocookie.com/embed/' + id + '/  ',
  ]) {
    assert.deepEqual(parseVideoEmbedUrl(url), youtube, url);
  }
});

test('YouTube start and t are converted to integer seconds only on embeds', () => {
  for (const [param, seconds] of [
    ['start=45', 45], ['t=1m30s', 90], ['t=90s', 90], ['t=1h2m3s', 3723],
    ['t=0015', 15], ['start=0', 0], ['start=60&t=30', 60],
  ]) {
    for (const url of [youtube.watchUrl + '&' + param, 'https://youtu.be/' + id + '?' + param]) {
      assert.deepEqual(parseVideoEmbedUrl(url), { ...youtube, embedUrl: youtube.embedUrl + '?start=' + seconds });
    }
  }
});

test('invalid timestamps and unrelated player options are discarded', () => {
  for (const time of ['', '-1', '1.5', '1m2h', '1e3', '60sXYZ', '9007199254740992']) {
    assert.deepEqual(parseVideoEmbedUrl(youtube.watchUrl + '&autoplay=1&t=' + time), youtube);
  }
});

const vimeo = {
  provider: 'vimeo',
  id: '123456789',
  embedUrl: 'https://player.vimeo.com/video/123456789?dnt=1',
  watchUrl: 'https://vimeo.com/123456789',
  defaultTitle: 'Vimeo video',
};

test('Vimeo direct, channel, group, showcase and player links always enable DNT', () => {
  for (const url of [
    'https://vimeo.com/123456789',
    'http://www.vimeo.com/123456789/',
    'https://vimeo.com/channels/staff-picks/123456789',
    'https://vimeo.com/groups/our_group/videos/123456789',
    'https://vimeo.com/showcase/567/video/123456789',
    'https://player.vimeo.com/video/123456789?autoplay=1&dnt=0',
  ]) {
    assert.deepEqual(parseVideoEmbedUrl(url), vimeo, url);
  }
});

test('unlisted Vimeo links preserve the case-sensitive hash in both URLs', () => {
  for (const url of [
    'https://vimeo.com/123456789/aBc123?share=copy',
    'https://player.vimeo.com/video/123456789?h=aBc123&autoplay=1',
  ]) {
    assert.deepEqual(parseVideoEmbedUrl(url), {
      ...vimeo,
      embedUrl: 'https://player.vimeo.com/video/123456789?h=aBc123&dnt=1',
      watchUrl: 'https://vimeo.com/123456789/aBc123',
    });
  }
});

test('blank, malformed, unsafe, credentialed and off-domain URLs are rejected', () => {
  for (const url of [
    '', '   ', 'not a URL', '//vimeo.com/1', 'https:vimeo.com/1', 'https:///vimeo.com/1',
    'javascript:alert(1)', 'data:text/html,video', 'ftp://vimeo.com/1',
    'https://evil.com/watch?v=' + id, 'https://youtube.com.evil.com/embed/' + id,
    'https://evil.vimeo.com/1', 'https://user:pass@youtube.com/watch?v=' + id,
    'https://evil.com@vimeo.com/1', 'https://vimeo.com@evil.com/1',
    'https://vimeo.com:8080/1', 'https://vimeo.com/unexpected/../1',
    'https://vim\neo.com/1', 'https://vimeo.com\\1',
  ]) {
    assert.equal(parseVideoEmbedUrl(url), null, url);
  }
});

test('invalid IDs, hashes and unsupported provider paths are rejected', () => {
  for (const url of [
    'https://youtube.com/watch', 'https://youtube.com/watch?v=short',
    'https://youtu.be/' + id + 'x', 'https://youtube.com/live/1234567890!',
    'https://youtube.com/embed/' + id + '/extra', 'https://youtube.com/' + id,
    'https://vimeo.com/abc', 'https://vimeo.com/123/bad-hash',
    'https://vimeo.com/123/hash/more', 'https://vimeo.com/showcase/name/video/123',
    'https://player.vimeo.com/123', 'https://player.vimeo.com/video/123?h=',
    'https://player.vimeo.com/video/123?h=abc%26dnt%3D0',
  ]) {
    assert.equal(parseVideoEmbedUrl(url), null, url);
  }
});
