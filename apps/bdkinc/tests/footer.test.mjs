import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { settingsDefinition, settingsSchema } from '@bdkinc/content/editorial';

const source = await readFile(
  new URL('../src/components/Footer.astro', import.meta.url),
  'utf8'
);

test('legacy settings backfill all five optional footer labels', () => {
  const { defaults } = settingsDefinition;
  const { footer } = settingsSchema.parse(defaults);
  assert.deepEqual(footer, defaults.footer);

  const legacy = structuredClone(defaults);
  const labels = {
    hostedERP: 'Hosted ERP',
    ediSolutions: 'EDI Solutions',
    businessAnalytics: 'Business Analytics',
    applicationDevelopment: 'Application Development',
    artificialIntelligence: 'Artificial Intelligence',
  };
  for (const [key, label] of Object.entries(labels)) {
    assert.equal(footer[key], label);
    assert.equal(settingsDefinition.fields.footer.fields[key].optional, true);
    delete legacy.footer[key];
  }
  assert.deepEqual(settingsSchema.parse(legacy).footer, footer);
});

test('Expertise uses all nine canonical paths and editable labels', () => {
  const [, links] = source.match(/const expertiseLinks\s*=\s*(\[[\s\S]*?\]);/);
  const settings = structuredClone(settingsDefinition.defaults);
  settings.footer.hostedERP = 'Custom ERP';
  settings.footer.ediSolutions = 'Custom EDI';
  settings.footer.businessAnalytics = 'Custom Analytics';
  settings.footer.applicationDevelopment = 'Custom Development';
  settings.footer.artificialIntelligence = 'Custom AI';
  const { footer: copy } = settingsSchema.parse(settings);
  assert.deepEqual(structuredClone(runInNewContext(links, { copy })), [
    { href: '/managed-cybersecurity/', label: copy.cybersecurity },
    { href: '/managed-it/', label: copy.managedIT },
    { href: '/cloud-services/', label: copy.cloudHosting },
    { href: '/ibm-power-servers/', label: copy.ibmPower },
    { href: '/hosted-erp/', label: 'Custom ERP' },
    { href: '/electronic-data-interchange-edi/', label: 'Custom EDI' },
    { href: '/business-analytics/', label: 'Custom Analytics' },
    { href: '/services/application-development', label: 'Custom Development' },
    { href: '/services/artificial-intelligence', label: 'Custom AI' },
  ]);
  assert.match(
    source,
    /expertiseLinks\.map\([\s\S]*?<a href=\{href\} class=\{linkClass\}>\s*\{label\}/
  );
});

test('Contact links the two-line organization address to Google Maps', () => {
  const [, address] = source.match(/<address\b[^>]*>([\s\S]*?)<\/address>/);
  const [, link] = address.match(/(<a\s+href=\{mapsHref\}[\s\S]*?<\/a>)/);
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.match(
    link,
    /aria-label=\{[^]*?\$\{hqAddress\} on Google Maps \(opens in a new tab\)/
  );
  assert.match(link, /class=\{linkClass\}/);
  assert.match(
    link,
    /\{organization\.streetAddress\}\s*<br\s*\/>\s*\{cityStateZip\}/
  );

  const [mapSetup] = source.match(
    /const \{[^}]*organization[^}]*\} = settings;[\s\S]*?const mapsHref = [^;]+;/
  );
  const settings = settingsSchema.parse(settingsDefinition.defaults);
  const href = () => runInNewContext(mapSetup + '\nmapsHref', { settings });
  assert.equal(
    href(),
    'https://www.google.com/maps/search/?api=1&query=29515%20Canvasback%20Drive%2C%20Easton%2C%20MD%2021601'
  );

  Object.assign(settings.organization, {
    streetAddress: '1 Main & First',
    addressLocality: 'Dover',
    addressRegion: 'DE',
    postalCode: '19901',
  });
  assert.equal(
    new URL(href()).searchParams.get('query'),
    '1 Main & First, Dover, DE 19901'
  );
});
