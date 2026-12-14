import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pageDefinitions, pageSchemas } from '@bdkinc/content/editorial';
import { conceptAPagePaths } from '@bdkinc/content/routes';

const managedKey = 'service-ibm-i-managed-services';
const managedPath = '/ibm-power-servers/ibm-solutions/ibm-i-managed-services';
const { defaults, fields } = pageDefinitions['service-ibm-power'];
const schema = pageSchemas['service-ibm-power'];
const destinations = {
  storage: conceptAPagePaths['service-ibm-storage'],
  watsonx: conceptAPagePaths['service-ibm-watsonx'],
  ibmiManaged: managedPath,
};

test('IBM i Managed Services has four features and a registered Concept A route', () => {
  const page = pageDefinitions[managedKey];
  assert.equal(page.key, managedKey);
  assert.equal(page.kind, 'page');
  assert.equal(page.title, 'IBM i Managed Services');
  assert.equal(conceptAPagePaths[managedKey], managedPath);
  assert.deepEqual(pageSchemas[managedKey].parse(page.defaults), page.defaults);
  assert.equal(Object.keys(page.defaults.features.items).length, 4);
});

test('IBM Power defaults link all four child pages and enable the portfolio links', () => {
  assert.deepEqual(schema.parse(defaults), defaults);
  assert.deepEqual(
    defaults.relatedServices.map(({ href }) => href.replace(/\/$/, '')),
    [conceptAPagePaths['service-ibm-power-systems'], ...Object.values(destinations)]
  );
  for (const [key, href] of Object.entries(destinations)) {
    assert.equal(defaults[key].enabled, true);
    assert.ok(defaults[key].buttonText.trim());
    assert.equal(defaults[key].buttonHref, href);
  }
});

test('legacy records keep their portfolio copy without introducing new links', () => {
  const legacy = structuredClone(defaults);
  delete legacy.customBlocks;
  legacy.relatedServices.pop();
  legacy.storage.heading = 'Existing storage heading';
  for (const key of Object.keys(destinations)) {
    for (const name of ['enabled', 'buttonText', 'buttonHref']) {
      assert.equal(fields[key].fields[name].optional, true);
      delete legacy[key][name];
    }
  }
  const parsed = schema.parse(legacy);
  assert.deepEqual(parsed.relatedServices, legacy.relatedServices);
  assert.deepEqual(parsed.customBlocks, []);
  for (const key of Object.keys(destinations)) {
    assert.deepEqual(parsed[key], {
      ...legacy[key], enabled: true, buttonText: '', buttonHref: '',
    });
  }
  delete legacy.storage;
  assert.equal(schema.parse(legacy).storage, undefined);
});

test('saved visibility and custom block order survive parsing and links use URL validation', () => {
  const copy = structuredClone(defaults);
  copy.watsonx.enabled = false;
  copy.customBlocks = [
    { heading: 'Updates', body: 'Plan your maintenance window.' },
    { heading: 'Backups', body: 'Review your backup schedule.', eyebrow: 'Recovery',
      buttonText: 'Contact BDK', buttonHref: '/contact-us/' },
  ];
  const parsed = schema.parse(copy);
  assert.equal(parsed.watsonx.enabled, false);
  assert.deepEqual(parsed.customBlocks, [
    { ...copy.customBlocks[0], eyebrow: '', buttonText: '', buttonHref: '' },
    copy.customBlocks[1],
  ]);
  for (const block of [copy.customBlocks[0], copy.ibmiManaged]) {
    block.buttonHref = 'javascript:alert(1)';
    assert.throws(() => schema.parse(copy), /Unsafe URL/);
    block.buttonHref = '';
  }
});

test('IBM Power filters disabled blocks and renders editable custom blocks with complete links only', async () => {
  const source = await readFile(new URL('../src/pages/ibm-power-servers.astro', import.meta.url), 'utf8');
  assert.match(source, /block\.enabled !== false && block\.heading\.trim\(\)/);
  assert.match(source, /customBlocks[^;]*= copy\.customBlocks/);
  assert.match(source, /customBlocks\.length > 0 && \(\s*<EditSection record="service-ibm-power" section="customBlocks">/);
  for (const list of ['portfolio', 'customBlocks']) {
    const start = source.indexOf(list + '.map(');
    assert.ok(start >= 0);
    const loop = source.slice(start, source.indexOf('</article>', start));
    assert.match(loop, /buttonText\.trim\(\) && buttonHref\.trim\(\) && \(\s*<a [^>]*href=\{buttonHref\.trim\(\)\}>\s*\{buttonText\.trim\(\)\}/);
  }
});
