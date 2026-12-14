import { parseDocument } from 'htmlparser2';

export type FaqToken =
  | { type: 'text' | 'break'; text: string }
  | { type: 'strong' | 'em'; text: string; children?: FaqToken[] }
  | {
      type: 'link';
      text: string;
      href: string;
      external: boolean;
      children?: FaqToken[];
    };

// A paragraph is a sequence of inline tokens. List items can contain paragraphs and lists.
export type FaqBlock = FaqToken[] | { type: 'ul' | 'ol'; items: FaqBlock[][] };

function link(text: string, href: string): FaqToken {
  // Mirror isSafeEditorialUrl without bundling the editorial catalogs in the island.
  const external = /^https?:\/\//i.test(href);
  if (
    /[\\\s<>"'\p{Cc}]|%0[ad]/iu.test(href) ||
    !(external
      ? /^https?:\/\/[^/]/i.test(href) && URL.canParse(href)
      : /^(?:\/(?!\/)|(?:mailto:|tel:|#).)/i.test(href))
  ) {
    return { type: 'text', text };
  }
  return { type: 'link', text, href, external };
}

function trimBareUrl(value: string): string {
  // Keep balanced parentheses in paths and brackets in IPv6 hosts.
  let parentheses = 0;
  let brackets = 0;
  for (const char of value) {
    if (char === '(') parentheses++;
    if (char === ')') parentheses--;
    if (char === '[') brackets++;
    if (char === ']') brackets--;
  }
  let end = value.length;
  while (end > 0) {
    const char = value[end - 1];
    if (char === ')' && parentheses < 0) parentheses++;
    else if (char === ']' && brackets < 0) brackets++;
    else if (!/[.,;:!?'’]/.test(char)) break;
    end--;
  }
  return value.slice(0, end);
}

// Match links before emphasis so asterisks inside a destination stay literal.
// A destination can include parenthesized text, including in rejected links.
const links =
  /\[([^[\]\r\n]+)\]\(((?:[^()]|\([^()]*\))*)\)|\bhttps?:\/\/[^\s<>"“”]+/gi;
// Leave arithmetic such as "2 * 3 * 4" alone.
const formatting = /(\*{1,2})(?!\s)([^*\r\n]+)(?<!\s)\1|(?:\r\n?|\n)+/g;

function appendFormattedText(tokens: FaqToken[], value: string) {
  let start = 0;
  for (const match of value.matchAll(formatting)) {
    const [raw, marker, text] = match;
    if (match.index > start) {
      tokens.push({ type: 'text', text: value.slice(start, match.index) });
    }
    if (marker) {
      tokens.push({ type: marker === '**' ? 'strong' : 'em', text });
    } else {
      tokens.push({ type: 'break', text: raw });
    }
    start = match.index + raw.length;
  }
  if (start < value.length)
    tokens.push({ type: 'text', text: value.slice(start) });
}

function tokenize(value: string): FaqToken[] {
  const tokens: FaqToken[] = [];
  let start = 0;
  for (const match of value.matchAll(links)) {
    const [raw, label, href] = match;
    appendFormattedText(tokens, value.slice(start, match.index));
    if (label) {
      tokens.push(link(label, href));
      start = match.index + raw.length;
    } else {
      const url = trimBareUrl(raw);
      tokens.push(link(url, url));
      start = match.index + url.length;
    }
  }
  appendFormattedText(tokens, value.slice(start));
  return tokens;
}

type Nodes = ReturnType<typeof parseDocument>['children'];

function inline(nodes: Nodes, inLink = false, depth = 0): FaqToken[] {
  if (depth > 32) return [];
  const tokens: FaqToken[] = [];
  for (const node of nodes) {
    if (node.type === 'text') {
      // A URL in a link label must never create a nested anchor.
      if (inLink) appendFormattedText(tokens, node.data);
      else tokens.push(...tokenize(node.data));
      continue;
    }
    if (node.type !== 'tag') continue;
    const tag = node.name;
    if (['iframe', 'template', 'svg', 'math', 'object'].includes(tag)) continue;
    if (tag === 'br') {
      tokens.push({ type: 'break', text: '\n' });
      continue;
    }
    const children = inline(node.children, inLink || tag === 'a', depth + 1);
    if (!children.length) continue;
    const text = children.map((child) => child.text).join('');
    const nested =
      children.length === 1 && children[0].type === 'text' ? {} : { children };
    if (tag === 'a' && !inLink) {
      const token = link(text, node.attribs.href ?? '');
      if (token.type === 'link') tokens.push({ ...token, ...nested });
      else tokens.push(...children);
    } else if (['strong', 'b', 'em', 'i'].includes(tag)) {
      tokens.push({
        type: tag === 'strong' || tag === 'b' ? 'strong' : 'em',
        text,
        ...nested,
      });
    } else {
      tokens.push(...children);
    }
  }
  return tokens;
}

function paragraphs(tokens: FaqToken[]): FaqToken[][] {
  const result: FaqToken[][] = [];
  let paragraph: FaqToken[] = [];
  for (const token of tokens) {
    if (token.type === 'break' && !/^(?:\r\n?|\n)$/.test(token.text)) {
      if (paragraph.length) result.push(paragraph);
      paragraph = [];
    } else {
      paragraph.push(token);
    }
  }
  if (paragraph.length) result.push(paragraph);
  return result;
}

function blocks(nodes: Nodes, depth = 0): FaqBlock[] {
  if (depth > 32) return [];
  const result: FaqBlock[] = [];
  let pending: Nodes = [];
  function flush() {
    for (const paragraph of paragraphs(inline(pending))) {
      if (paragraph.some((token) => token.text.trim())) result.push(paragraph);
    }
    pending = [];
  }
  for (const node of nodes) {
    if (node.type === 'tag' && (node.name === 'ul' || node.name === 'ol')) {
      flush();
      const items: FaqBlock[][] = [];
      for (const item of node.children) {
        if (item.type === 'tag' && item.name === 'li') {
          const content = blocks(item.children, depth + 1);
          if (content.length) items.push(content);
        }
      }
      if (items.length) result.push({ type: node.name, items });
    } else if (node.type === 'tag' && ['p', 'li', 'div'].includes(node.name)) {
      flush();
      result.push(...blocks(node.children, depth + 1));
    } else {
      pending.push(node);
    }
  }
  flush();
  return result;
}

const markup = /<\/?[a-z!]|&(?:#\w+|[a-z]\w*);/i;

export function parseFaqAnswer(value: string): FaqBlock[] {
  if (!markup.test(value)) return paragraphs(tokenize(value));
  // Drop markup inside Markdown destinations before it can split the link's text node.
  const html = value.replace(links, (raw, label, href) =>
    href?.includes('<') ? '[' + label + ']()' : raw
  );
  return blocks(parseDocument(html).children);
}

function plainText(content: FaqBlock[]): string {
  return content
    .map((block) =>
      Array.isArray(block)
        ? block.map((token) => token.text).join('')
        : block.items.map(plainText).join('\n')
    )
    .join('\n\n');
}

export function faqAnswerToPlainText(value: string): string {
  if (markup.test(value)) return plainText(parseFaqAnswer(value));
  return tokenize(value)
    .map((token) => token.text)
    .join('');
}
