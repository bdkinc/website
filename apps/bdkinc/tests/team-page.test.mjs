import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { transform } from '@astrojs/compiler-rs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { createContentClient } from '@bdkinc/content/client';
import { pageDefinitions, pageSchemas } from '@bdkinc/content/editorial';
import { cn } from '../../../packages/design-system/src/lib/cn.ts';

const key = 'the-bdk-team';
const { defaults, fields } = pageDefinitions[key];
const schema = pageSchemas[key];
const rosters = ['leadership', 'managers', 'clientSuccess'];

test('roster headshots are optional media fields with empty defaults', () => {
  assert.deepEqual(schema.parse(defaults), defaults);
  for (const section of rosters) {
    assert.deepEqual(fields[section].fields.people.fields.photo, {
      type: 'media',
      label: 'Headshot',
      optional: true,
      default: '',
    });
    for (const person of defaults[section].people) assert.equal(person.photo, '');
  }
});

test('legacy roster entries receive an empty headshot without changing their copy', () => {
  const legacy = structuredClone(defaults);
  for (const section of rosters) {
    for (const person of legacy[section].people) delete person.photo;
  }
  assert.deepEqual(schema.parse(legacy), defaults);
});

test('each roster accepts proxy and HTTPS headshots and rejects unsafe URLs', () => {
  for (const section of rosters) {
    const copy = structuredClone(defaults);
    const person = copy[section].people[0];
    for (const url of ['/api/cms-media/photo.jpg', 'https://images.example.org/photo.jpg']) {
      person.photo = url;
      assert.equal(schema.parse(copy)[section].people[0].photo, url);
    }
    person.photo = 'javascript:alert(1)';
    assert.throws(() => schema.parse(copy), /Unsafe URL/);
  }
});

test('the content client proxies WordPress uploads nested in roster lists', () => {
  const url = 'https://cms.example.org';
  const client = createContentClient({ url });
  const copy = structuredClone(defaults);
  for (const section of rosters) {
    copy[section].people[0].photo = url + '/wp-content/uploads/2026/photo.jpg';
    copy[section].people[1].photo = 'https://images.example.org/photo.jpg';
  }
  const page = client.preview.mapPage(key, { bdk_data: copy });
  for (const section of rosters) {
    assert.equal(page[section].people[0].photo, '/api/cms-media/2026/photo.jpg');
    assert.equal(page[section].people[1].photo, copy[section].people[1].photo);
  }
});

test('leadership bios and LinkedIn URLs default to empty strings for new and legacy records', () => {
  const profile = fields.leadership.fields.people.fields;
  assert.deepEqual(profile.bio, { type: 'textarea', label: 'Short bio (optional)', optional: true, default: '' });
  assert.deepEqual(profile.linkedin, { type: 'url', label: 'LinkedIn URL (optional)', optional: true, default: '' });
  const legacy = structuredClone(defaults);
  for (const person of legacy.leadership.people) {
    assert.equal(person.bio, '');
    assert.equal(person.linkedin, '');
    delete person.bio;
    delete person.linkedin;
  }
  assert.deepEqual(schema.parse(legacy), defaults);
});

test('leadership profiles reject unsafe LinkedIn URLs', () => {
  const copy = structuredClone(defaults);
  copy.leadership.people[0].linkedin = 'javascript:alert(1)';
  assert.throws(() => schema.parse(copy), /Unsafe URL/);
});

async function renderCards(copy) {
  const source = await readFile(new URL('../src/pages/about/the-bdk-team.astro', import.meta.url), 'utf8');
  // Render the actual Astro template without booting the site, WordPress, or the React renderer.
  const template = source.replace(/^(?:import .+\r?\n)+/m, `
    const { cn } = Astro.props;
    const LegacyFixedPage = 'div', EditSection = 'div', CTAButton = 'button';
    const PiCheck = 'svg', PiLinkedinLogo = 'svg';
  `);
  const { code } = await transform(template, {
    internalURL: import.meta.resolve('astro/runtime/server/index.js'),
    resolvePath: (path) => path,
  });
  const { default: Page } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const container = await AstroContainer.create();
  const html = await container.renderToString(Page, { props: { cn, reader: { getPage: () => copy } } });
  return html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g).filter((item) => item.includes('<h3'));
}

test('the roster loop only renders a headshot before the name for a nonblank photo', async () => {
  const copy = structuredClone(defaults);
  copy.leadership.people[1].photo = '/api/cms-media/edwina.jpg';
  copy.managers.people[0].photo = '   ';
  copy.team.members[0].photo = '';
  const cards = await renderCards(copy);
  const people = [...rosters.flatMap((section) => copy[section].people), ...copy.team.members];
  assert.equal(cards.length, people.length);
  for (const [index, { photo }] of people.entries()) {
    const card = cards[index];
    assert.match(card, /aspect-\[4\/5\]/);
    if (photo.trim()) {
      assert.ok(card.includes(`src="${photo}"`));
      assert.match(card, /<img\b[^>]*object-cover object-top[^>]*>[\s\S]*<h3/);
      assert.doesNotMatch(card, /aria-hidden="true"/);
    } else {
      assert.doesNotMatch(card, /<img\b/);
      assert.match(card, /aria-hidden="true"[^>]*>\s*[A-Z]{2}\s*<\/div>/);
    }
  }
  assert.match(cards[0], />\s*BK\s*<\/div>[\s\S]*Bruce Kimball/);
  assert.match(cards[4], />\s*JO\s*<\/div>[\s\S]*Joe O/);
});

test('leadership bios and accessible LinkedIn links render independently only when populated', async () => {
  const copy = structuredClone(defaults);
  const [first, second] = copy.leadership.people;
  first.bio = 'Leads the company.';
  second.linkedin = 'https://www.linkedin.com/in/example';
  const page = schema.parse(copy);
  page.leadership.people[2].bio = '   ';
  page.leadership.people[2].linkedin = '   ';
  const [bio, link, blank, empty] = await renderCards(page);
  assert.match(bio, /<p\b[^>]*>\s*Leads the company\.\s*<\/p>/);
  assert.ok(link.includes(`href="${second.linkedin}"`));
  assert.match(link, /target="_blank" rel="noopener noreferrer"/);
  assert.match(link, /aria-label="[^"]*Edwina Kimball[^"]*LinkedIn[^"]*"[^>]*>\s*<svg/);
  for (const card of [bio, blank, empty]) assert.doesNotMatch(card, /<a\b/);
  for (const card of [link, blank, empty]) assert.equal(card.match(/<p\b/g).length, 1);
});
