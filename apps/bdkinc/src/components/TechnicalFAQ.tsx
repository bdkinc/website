import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  cn,
} from '@bdkinc/design-system';
import {
  parseFaqAnswer,
  type FaqBlock,
  type FaqToken,
} from '@/lib/faq-rich-text';

interface FAQItem {
  question: string;
  answer: string;
}

interface TechnicalFAQProps {
  faqs: FAQItem[];
}

const hover = '@media (hover: hover)';
const colorTransition =
  'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to';
const open = '[data-state="open"]';
const styles = stylex.create({
  list: { marginInline: 'auto', maxWidth: '48rem' },
  gap: { marginBottom: '1rem' },
  // Restates the item's bottom border because a shorthand cannot override the primitive's longhands.
  item: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 'var(--radius)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderColor: {
      default: 'var(--border)',
      [hover]: {
        default: 'var(--border)',
        ':hover': 'color-mix(in oklab, var(--primary) 30%, transparent)',
      },
      [open]: 'color-mix(in oklab, var(--primary) 40%, transparent)',
    },
    borderBottomColor: {
      default: 'var(--border)',
      [hover]: {
        default: 'var(--border)',
        ':hover': 'color-mix(in oklab, var(--primary) 30%, transparent)',
      },
      [open]: 'color-mix(in oklab, var(--primary) 40%, transparent)',
    },
    backgroundColor: {
      default: 'color-mix(in oklab, var(--card) 40%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--card) 40%, transparent)',
        ':hover': 'color-mix(in oklab, var(--card) 60%, transparent)',
      },
      [open]: 'color-mix(in oklab, var(--card) 60%, transparent)',
    },
    '--faq-scanlines-opacity': {
      default: 0.03,
      [hover]: { default: 0.03, ':hover': 0.05 },
    },
    backdropFilter: 'blur(12px)',
    transitionProperty: colorTransition,
    transitionDuration: '200ms',
    transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
  },
  scanlines: {
    opacity: 'var(--faq-scanlines-opacity)',
    transitionProperty: 'opacity',
    transitionDuration: '200ms',
    transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
  circuit: { opacity: 0.02 },
  trigger: {
    position: 'relative',
    zIndex: 10,
    alignItems: 'center',
    paddingBlock: '1.25rem',
    paddingInline: '1.5rem',
    color: 'var(--foreground)',
    fontSize: '1rem',
    lineHeight: '1.5rem',
    fontWeight: 600,
    boxShadow: {
      default: 'none',
      ':focus-visible': '0 0 0 2px var(--background), 0 0 0 4px var(--ring)',
    },
  },
  content: {
    position: 'relative',
    zIndex: 10,
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: 'color-mix(in oklab, var(--border) 60%, transparent)',
    paddingTop: '1rem',
    paddingBottom: '1.5rem',
    paddingInline: '1.5rem',
    color: 'var(--muted-foreground)',
    lineHeight: 1.625,
  },
  paragraph: {
    marginBottom: 0,
    marginTop: { default: '0.875rem', ':first-child': 0 },
    overflowWrap: 'anywhere',
  },
  bullets: { listStyleType: 'disc', paddingInlineStart: '1.5rem' },
  numbers: { listStyleType: 'decimal', paddingInlineStart: '1.5rem' },
  listItem: { marginBlock: '0.25rem' },
  link: {
    color: {
      default: 'color-mix(in oklab, var(--primary) 65%, var(--foreground))',
      ':hover': 'var(--foreground)',
    },
    textDecorationLine: 'underline',
    textUnderlineOffset: '0.18em',
    boxShadow: {
      default: 'none',
      ':focus-visible': '0 0 0 2px var(--background), 0 0 0 4px var(--ring)',
    },
  },
  strong: { fontWeight: 700, color: 'var(--foreground)' },
  emphasis: { fontStyle: 'italic' },
});

function renderToken(token: FaqToken, index: number): ReactNode {
  switch (token.type) {
    case 'text':
      return token.text;
    case 'break':
      return <br key={index} />;
    case 'strong':
      return (
        <strong key={index} {...stylex.props(styles.strong)}>
          {token.children?.map(renderToken) ?? token.text}
        </strong>
      );
    case 'em':
      return (
        <em key={index} {...stylex.props(styles.emphasis)}>
          {token.children?.map(renderToken) ?? token.text}
        </em>
      );
    case 'link':
      return (
        <a
          key={index}
          href={token.href}
          target={token.external ? '_blank' : undefined}
          rel={token.external ? 'noopener noreferrer' : undefined}
          aria-label={
            token.external ? `${token.text} (opens in a new tab)` : undefined
          }
          {...stylex.props(styles.link)}
        >
          {token.children?.map(renderToken) ?? token.text}
        </a>
      );
  }
}

function renderBlock(block: FaqBlock, index: number): ReactNode {
  if (Array.isArray(block)) {
    return (
      <p key={index} {...stylex.props(styles.paragraph)}>
        {block.map(renderToken)}
      </p>
    );
  }
  const List = block.type;
  return (
    <List
      key={index}
      {...stylex.props(
        styles.paragraph,
        List === 'ol' ? styles.numbers : styles.bullets
      )}
    >
      {block.items.map((item, itemIndex) => (
        <li key={itemIndex} {...stylex.props(styles.listItem)}>
          {item.map(renderBlock)}
        </li>
      ))}
    </List>
  );
}

export default function TechnicalFAQ({ faqs }: TechnicalFAQProps) {
  return (
    <Accordion type="multiple" {...stylex.props(styles.list)}>
      {faqs.map((faq, index) => (
        <AccordionItem
          key={index}
          value={`faq-${index + 1}`}
          xstyle={[styles.item, index < faqs.length - 1 && styles.gap]}
        >
          {/* Scanline overlay */}
          {/* Markers: `scanlines` and `circuit-overlay` supply their CSS rules. */}
          <div
            className={cn(
              stylex.props(styles.overlay, styles.scanlines).className,
              'scanlines'
            )}
          />
          <div
            className={cn(
              stylex.props(styles.overlay, styles.circuit).className,
              'circuit-overlay'
            )}
          />

          <AccordionTrigger xstyle={styles.trigger}>
            {faq.question}
          </AccordionTrigger>

          <AccordionContent xstyle={styles.content}>
            {parseFaqAnswer(faq.answer).map(renderBlock)}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
