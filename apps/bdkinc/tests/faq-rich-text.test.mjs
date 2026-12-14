import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeEditorialUrl } from '@bdkinc/content/editorial';
import {
  faqAnswerToPlainText,
  parseFaqAnswer,
} from '../src/lib/faq-rich-text.ts';
import { faqPageSchema } from '../src/lib/schema.ts';

const text = (text) => ({ type: 'text', text });
const link = (text, href, external) => ({ type: 'link', text, href, external });

test('Markdown links follow editorial URL rules and only HTTP(S) opens a new tab', () => {
  for (const [href, external] of [
    ['/managed-it/', false],
    ['#support', false],
    ['mailto:support@example.com', false],
    ['tel:+15551234567', false],
    ['https://example.com/MSSP_(security)', true],
    ['HTTP://example.com/', true],
  ]) {
    assert.equal(isSafeEditorialUrl(href), true);
    assert.deepEqual(parseFaqAnswer('[Details](' + href + ')'), [
      [link('Details', href, external)],
    ]);
  }
});

test('unsafe link destinations disappear, leaving only the literal label', () => {
  for (const href of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.com',
    '/\\evil.com',
    'https://example.com\\evil',
    '/\t/evil.com',
    '/\n/evil.com',
    '/\u0000/evil.com',
    '#bad\u007f',
  ]) {
    assert.equal(isSafeEditorialUrl(href), false);
    const input = '[Details](' + href + ')';
    assert.deepEqual(parseFaqAnswer(input), [[text('Details')]], href);
    assert.equal(faqAnswerToPlainText(input), 'Details');
  }
  for (const href of ['', 'https://', 'https://bad host']) {
    assert.deepEqual(parseFaqAnswer('[Details](' + href + ')'), [
      [text('Details')],
    ]);
  }
});

test('bare URLs keep balanced delimiters and leave sentence punctuation outside', () => {
  for (const url of [
    'https://example.com/a_(b)',
    'http://[::1]',
    'http://example.com',
  ]) {
    for (const ending of ['.', ',', ';', ':', ')', ']', ']).', '!', '?']) {
      const input = 'See ' + url + ending;
      assert.deepEqual(parseFaqAnswer(input), [
        [text('See '), link(url, url, true), text(ending)],
      ]);
      assert.equal(faqAnswerToPlainText(input), input);
    }
  }
});

test('emphasis is local and leaves URL underscores and asterisks intact', () => {
  const url = 'https://example.com/a_b/*c*/**d**';
  assert.deepEqual(
    parseFaqAnswer('**MSP** or *RMSP* at ' + url + ' [info](' + url + ')'),
    [
      [
        { type: 'strong', text: 'MSP' },
        text(' or '),
        { type: 'em', text: 'RMSP' },
        text(' at '),
        link(url, url, true),
        text(' '),
        link('info', url, true),
      ],
    ]
  );
});

test('single line breaks and blank lines create distinct tokens and paragraphs', () => {
  for (const newline of ['\n', '\r\n']) {
    const input = ['one', 'two', '', '', 'three'].join(newline);
    assert.deepEqual(parseFaqAnswer(input), [
      [text('one'), { type: 'break', text: newline }, text('two')],
      [text('three')],
    ]);
    assert.equal(faqAnswerToPlainText(input), input);
  }
});

test('plain strings and malformed Markdown stay text', () => {
  for (const input of [
    '  We manage IT & cybersecurity 24/7.  ',
    '2 * 3 * 4',
    '[unfinished](/path and *unmatched',
    'https://example.com\\bad',
  ]) {
    assert.deepEqual(parseFaqAnswer(input), [[text(input)]]);
    assert.equal(faqAnswerToPlainText(input), input);
  }
});

test('rich answers mix semantic HTML, entities, lists and Markdown', () => {
  const answer =
    '<p>R&amp;D <b>support</b><br>See <a href="/help?a=1&amp;b=2"><i>details</i></a></p>\n' +
    '<ul><li>**One**</li><li><a href="https://example.org">https://example.org</a></li></ul>' +
    '<ol><li><strong>Two</strong> and <em>three</em></li></ol>';
  assert.deepEqual(parseFaqAnswer(answer), [
    [
      text('R&D '),
      { type: 'strong', text: 'support' },
      { type: 'break', text: '\n' },
      text('See '),
      {
        ...link('details', '/help?a=1&b=2', false),
        children: [{ type: 'em', text: 'details' }],
      },
    ],
    {
      type: 'ul',
      items: [
        [[{ type: 'strong', text: 'One' }]],
        [[link('https://example.org', 'https://example.org', true)]],
      ],
    },
    {
      type: 'ol',
      items: [
        [
          [
            { type: 'strong', text: 'Two' },
            text(' and '),
            { type: 'em', text: 'three' },
          ],
        ],
      ],
    },
  ]);
  const plain =
    'R&D support\nSee details\n\nOne\nhttps://example.org\n\nTwo and three';
  assert.equal(faqAnswerToPlainText(answer), plain);
  assert.equal(
    faqPageSchema([{ question: 'Why?', answer }]).mainEntity[0].acceptedAnswer
      .text,
    plain
  );
});

test('HTML cannot introduce executable markup, nested links, or unsafe destinations', () => {
  for (const href of [
    'javascript:alert(1)',
    'java&#x73;cript:alert(1)',
    'data:text/html,x',
    '&#47;/evil.test',
    '/&#9;/evil.test',
    '/\\evil.test',
    'https://bad host',
    'mailto:x%0abcc:y',
  ]) {
    const answer = '<a href="' + href + '" onclick="alert(1)">Details</a>';
    assert.deepEqual(parseFaqAnswer(answer), [[text('Details')]], href);
  }
  assert.deepEqual(
    parseFaqAnswer('<img src=x onerror=alert(1)><script>alert(1)</script>'),
    []
  );
  assert.deepEqual(
    faqPageSchema([{ question: 'Empty?', answer: '<p><br></p>' }]).mainEntity,
    []
  );
  assert.deepEqual(
    parseFaqAnswer(
      '<a href="#call" target="_parent" style="color:red">Call</a>'
    ),
    [[link('Call', '#call', false)]]
  );
  assert.equal(faqAnswerToPlainText('<p>&lt;b&gt; is text</p>'), '<b> is text');
});

test('FAQPage uses readable labels, line breaks and plain text', () => {
  const plain = 'Our team supports businesses of all sizes.';
  const schema = faqPageSchema([
    {
      question: 'What is included?',
      answer:
        'See [Managed IT](/managed-it/) for **details**.\n*Call* us.\n\n[Help](javascript:alert(1))',
    },
    { question: 'Who can use it?', answer: plain },
  ]);
  assert.equal(schema['@type'], 'FAQPage');
  assert.deepEqual(
    schema.mainEntity.map((item) => item.acceptedAnswer.text),
    ['See Managed IT for details.\nCall us.\n\nHelp', plain]
  );
});
