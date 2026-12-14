import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { blogSchema } from '../../../packages/content/src/schemas.ts';
import { pageDefinitions, pageSchemas } from '../../../packages/content/src/editorial.ts';
import { parsePageYoastSeo, resolvePageMetadata } from '../../../packages/content/src/seo.ts';
import sharedRoutes from '../../../packages/content/editorial/routes.json' with { type: 'json' };
import conceptA from '../../../packages/content/editorial/concept-a-routes.json' with { type: 'json' };

const plugin = (file) => readFileSync(new URL('../wp-content/plugins/bdk-content/' + file, import.meta.url), 'utf8');
const script = plugin('editor.js');

// Run the shipped script with just the WordPress and DOM surfaces used by the editor.
function editor({ blog = true, saveError } = {}) {
  const fields = [
    { name: 'bdk_copy[description]', value: 'First summary' },
    { name: 'bdk_copy[author]', value: 'Author' },
    { name: 'bdk_copy[category]', value: 'Security' },
    { name: 'bdk_copy[tags]', value: '  MSP\n\nCloud ' },
    { name: 'bdk_copy[seo][noindex]', type: 'hidden', value: '0' },
    { name: 'bdk_copy[seo][noindex]', type: 'checkbox', checked: true, value: '1' },
  ];
  const nodes = {};
  const requests = [];
  const filters = {};
  const wp = {
    hooks: { addFilter(name, namespace, callback) { filters[name] = callback; } },
    data: { select: () => ({
      getCurrentPostType: () => 'post',
      getEditedPostAttribute: () => 'New title',
      getEditedPostContent: () => 'Unsaved body',
    }) },
  };
  const context = {
    URL,
    wp,
    bdkPreview: { postId: 42, endpoint: '/preview' },
    window: {
      wp, addEventListener() {},
      bdkEditorial: {
        postId: '42', isBlog: blog, isFixedPublished: !blog,
        fieldTypes: { tags: 'strings', seo: 'group', 'seo.noindex': 'boolean', faqs: 'list', 'faqs.*.answer': 'richtext' },
        workingCopy: '/working-copy', deployStatus: '/status',
      },
    },
    document: {
      querySelectorAll: (selector) => selector.startsWith('[name') ? fields : [],
      getElementById: (id) => nodes[id] ??= {
        classList: { toggle() {} }, querySelectorAll: () => [],
        value: 'current', addEventListener(name, callback) { this[name] = callback; },
      },
    },
    jQuery: () => ({ on() {}, serialize: () => 'bdk_copy%5Bdescription%5D=Current' }),
    async fetch(url, options) {
      const body = options.body && JSON.parse(options.body);
      if (body) requests.push({ url, ...body });
      const fail = body?.action === 'save' && saveError;
      return {
        ok: fail !== 'rejected',
        async json() {
          if (fail === 'html') throw new SyntaxError();
          if (fail) return { message: 'Save failed' };
          if (url === '/status') return { state: 'not configured' };
          if (url === '/preview') return { url: '/snapshot' };
          return { working: { data: body?.data } };
        },
      };
    },
  };
  runInNewContext(script, context);
  return { fields, nodes, requests, save: filters['editor.preSavePost'], preview: context.bdkRequestPreview, richLink: context.bdkRichLink };
}

test('all fixed routes accept legacy records and partial video groups', () => {
  for (const key of Object.keys({ ...sharedRoutes, ...conceptA.routes })) {
    const { fields, defaults } = pageDefinitions[key];
    assert.equal(fields.video.optional, true, key);
    assert.ok(Object.values(fields.video.fields).every(field => field.optional), key);
    const schema = pageSchemas[key];
    assert.equal(schema.parse(defaults).video, undefined, key);
    const url = 'https://vimeo.com/12345';
    const video = schema.parse({ ...defaults, video: { url } }).video;
    assert.equal(video.url, url);
    assert.equal(video.placement, 'before-cta');
    assert.equal(schema.safeParse({ ...defaults, video: { placement: 'invalid' } }).success, false);
  }
});

test('blank Yoast fields retain generated defaults and editorial copy', () => {
  const defaults = { title: 'Default', description: 'Description', ogTitle: 'Share', ogDescription: 'Preview', image: '/social.png' };
  const blank = parsePageYoastSeo({ title: '  ', description: '', image: '', noindex: false }, 'cms.test');
  assert.equal(blank, undefined);
  assert.deepEqual(resolvePageMetadata({}, defaults, undefined, blank), defaults);
  const editorial = { title: 'Seeded' };
  assert.equal(resolvePageMetadata(editorial, defaults, undefined, blank).title, 'Seeded');
  const custom = parsePageYoastSeo({ title: 'Manual' }, 'cms.test');
  assert.equal(resolvePageMetadata(editorial, defaults, undefined, custom).title, 'Manual');
  const ui = plugin('editor-ui.php');
  assert.match(ui, /defined\('WPSEO_VERSION'\) && in_array\(\$post->post_type, \['bdk_page', 'post'\], true\)/);
  assert.match(ui, /if \(\$yoast\) \{ unset\(\$fields\['seo'\], \$fields\['metadata'\]\); \}/);
  assert.match(plugin('bdk-content.php'), /return \$seo \?: null;/);
});

test('rich-text controls validate links and submit ordered FAQ sources without omitted SEO', async () => {
  const { fields, nodes, requests, richLink } = editor({ blog: false });
  for (const href of ['https://example.org', 'http://example.org', '/', '#faq', 'tel:+123', 'mailto:a@b.com']) {
    assert.equal(richLink(href), true, href);
  }
  for (const href of ['//other', '/\\other', 'data:text/html,x', 'javascript:alert(1)', 'https://', '/a\nb']) {
    assert.equal(richLink(href), false, href);
  }
  fields.splice(0, fields.length,
    { name: 'bdk_copy[faqs][__present]', value: '1' },
    { name: 'bdk_copy[faqs][1][answer]', value: '**Help**' },
    { name: 'bdk_copy[faqs][0][answer]', value: '<p><b>First</b></p>' });
  await nodes['bdk-save-draft'].click();
  assert.deepEqual(requests[0].data, { faqs: [{ answer: '<p><b>First</b></p>' }, { answer: '**Help**' }] });
});

test('direct Gutenberg publish submits typed fields before the classic form', () => {
  const { save } = editor();
  const edits = { id: 42, status: 'publish', title: 'Native', content: 'Body' };
  const result = save(edits);
  assert.equal(edits.bdk_data, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    ...edits,
    bdk_data: {
      description: 'First summary', author: 'Author', category: 'Security',
      tags: ['MSP', 'Cloud'], seo: { noindex: true },
    },
  });
  const data = { ...result.bdk_data, title: edits.title, pubDate: new Date() };
  assert.ok(blogSchema.safeParse(data).success);
  for (const invalid of [{ description: undefined }, { author: null }, { category: 'Other' }, { pubDate: false }]) {
    assert.equal(blogSchema.safeParse({ ...data, ...invalid }).success, false);
  }
});

test('draft, schedule and update read current fields, autosaves and unrelated records are untouched', () => {
  const { fields, save } = editor();
  assert.equal(save({ id: 42, status: 'draft' }).bdk_data.description, 'First summary');
  fields[0].value = 'Edited';
  fields.at(-1).checked = false;
  for (const status of ['future', 'publish', undefined]) {
    const { bdk_data } = save({ id: 42, status });
    assert.equal(bdk_data.description, 'Edited');
    assert.equal(bdk_data.seo.noindex, false);
  }
  assert.equal(save({ id: 42 }, { isAutosave: true }).bdk_data, undefined);
  assert.equal(save({ id: 43 }).bdk_data, undefined);
  fields.length = 0;
  assert.equal(save({ id: 42 }).bdk_data, undefined);
});

test('preview sends unsaved Gutenberg content and form to the snapshot endpoint alone', async () => {
  const { preview, requests } = editor();
  assert.equal(await preview(), '/snapshot');
  assert.deepEqual(requests, [{
    url: '/preview', postId: 42, form: 'bdk_copy%5Bdescription%5D=Current',
    target: 'current', title: 'New title', content: 'Unsaved body',
  }]);
});

test('fixed publication saves first and reports manual deployment when no hook is configured', async () => {
  const { nodes, requests, save } = editor({ blog: false });
  assert.equal(save, undefined);
  await nodes['bdk-publish-now'].click();
  await new Promise(setImmediate);
  assert.deepEqual(requests.map(r => r.action), ['save', 'publish']);
  assert.equal(requests[0].data.description, 'First summary');
  assert.match(nodes['bdk-deploy-status'].textContent, /manual rebuild/);
});

test('rejected or non-JSON working-copy save never publishes the previous draft', async () => {
  for (const saveError of ['rejected', 'html']) {
    const { nodes, requests } = editor({ blog: false, saveError });
    await nodes['bdk-publish-now'].click();
    assert.deepEqual(requests.map(r => r.action), ['save']);
  }
});

// Source checks for the server contracts when the WP Docker service is unavailable.
test('REST draft exception is blog-only and publication still checks effective copy before insert', () => {
  const php = plugin('editorial.php');
  const preflight = php.slice(php.indexOf("add_filter('rest_pre_insert_"), php.indexOf("add_filter('rest_request_after_callbacks'"));
  assert.match(preflight, /\$type === 'post' && !\$request->has_param\('bdk_data'\)\s*&& in_array\(\$post->post_status, \['auto-draft', 'draft', 'pending'\], true\)/);
  assert.match(preflight, /bdk_effective_copy\(\$input, \$post\);\s*if \(is_wp_error\(\$result\)\) \{ return \$result; \}\s*\$GLOBALS\['bdk_preinsert_copy'\]/);
  assert.match(php, /get_post_time\('c', true, \$post\) \?: get_post_time\('c', false, \$post\)/);
  assert.match(php, /get_param\('bdk_managed'\).*'_bdk_data'.*'EXISTS'/);
});

test('fixed publication checks the write before discarding, and live metadata still triggers dispatch', () => {
  const php = plugin('lifecycle.php');
  const publish = php.slice(php.indexOf('function bdk_publish_working_copy'), php.indexOf('function bdk_schedule_working_copy'));
  assert.match(publish, /bdk_commit_copy\(\$post, \$data\);\s*if \(is_wp_error\(\$result\)\) \{ return \$result; \}\s*bdk_cancel_copy_schedule/);
  assert.match(php, /update_post_meta\(.*\) === false && get_post_meta\(.*\) !== \$value/);
  const deploy = plugin('deployment.php');
  assert.match(deploy, /'added_post_meta', 'updated_post_meta', 'deleted_post_meta'/);
  assert.match(deploy, /\$key === '_bdk_data'.*bdk_queue_deployment\(\)/);
  assert.match(deploy, /is_wp_error\(\$event\) \|\| !\$event\) \{\s*\$status\['state'\] = 'failed'/);
});
