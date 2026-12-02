import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { cn } from '@bdkinc/design-system';
import { useIntersectionObserver } from '@/components/hooks/useIntersectionObserver';
import CircuitBoard from '@/components/CircuitBoard';
import React, { useEffect, useState, useCallback } from 'react';
import { PiCheck } from 'react-icons/pi';
import { iconMap } from '@/lib/icons';

const hover = '@media (hover: hover)';
const sm = '@media (min-width: 40rem)';
const lg = '@media (min-width: 64rem)';
const colorTransition =
  'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to';
const transition =
  'color, background-color, border-color, box-shadow, opacity, transform, width, gap, letter-spacing';
const easing = 'cubic-bezier(0.4, 0, 0.2, 1)';
const selectionWash =
  'linear-gradient(to bottom right in oklab, color-mix(in oklab, var(--primary) 10%, transparent), transparent, color-mix(in oklab, var(--secondary) 10%, transparent))';

// Mirrors tw-animate-css `enter` with fade-in + slide-in-from-bottom-8.
const enter = stylex.keyframes({
  from: {
    opacity: 0,
    transform: 'translate3d(0, 2rem, 0) scale3d(1, 1, 1) rotate(0)',
    filter: 'blur(0)',
  },
});

// Tailwind `focus-visible:ring-2 ring-primary/40 ring-offset-2 ring-offset-background`.
const focusRing = {
  default: null,
  ':focus-visible':
    '0 0 0 2px var(--background), 0 0 0 4px color-mix(in oklab, var(--primary) 40%, transparent)',
} as const;

const styles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: { default: 'column-reverse', [lg]: 'row' },
    alignItems: { default: null, [lg]: 'stretch' },
    justifyContent: { default: null, [lg]: 'space-between' },
    gap: { default: '1rem', [sm]: '1.25rem', [lg]: '2.5rem' },
    animationName: {
      default: enter,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '700ms',
    animationTimingFunction: 'ease',
    animationDelay: '0s',
    animationIterationCount: 1,
    animationDirection: 'normal',
    animationFillMode: 'none',
    transitionDuration: '700ms',
  },
  listColumn: {
    position: 'relative',
    width: '100%',
    maxWidth: { default: null, [lg]: '560px' },
  },
  list: {
    display: 'flex',
    flexDirection: { default: 'row', [lg]: 'column' },
    flexWrap: { default: 'wrap', [lg]: 'nowrap' },
    justifyContent: 'center',
    alignItems: 'center',
    gap: { default: '0.5rem', [sm]: '0.75rem', [lg]: '0.5rem' },
  },
  // `outline-hidden`: outline none, restored only in forced-colors mode.
  item: {
    position: 'relative',
    flex: { default: '1 1 44px', [lg]: 'none' },
    minWidth: { default: 44, [lg]: 0 },
    maxWidth: { default: '4.5rem', [lg]: 'none' },
    minHeight: { default: 44, [lg]: '140px' },
    aspectRatio: { default: '1 / 1', [lg]: 'auto' },
    width: { default: 'auto', [lg]: '100%' },
    overflow: 'hidden',
    borderRadius: {
      default: 'var(--radius)',
      [lg]: 'calc(var(--radius) + 4px)',
    },
    borderWidth: 1,
    borderStyle: 'solid',
    paddingInline: { default: 0, [lg]: '1.25rem' },
    paddingBlock: { default: 0, [lg]: '1.25rem' },
    textAlign: 'left',
    cursor: 'pointer',
    transitionProperty: colorTransition,
    transitionDuration: { default: '150ms', [lg]: '300ms' },
    transitionTimingFunction: easing,
    boxShadow: {
      default: null,
      ':focus-visible': '0 0 0 2px var(--background), 0 0 0 4px var(--primary)',
    },
    outlineStyle: {
      default: null,
      ':focus-visible': {
        default: 'none',
        '@media (forced-colors: active)': 'solid',
      },
    },
    outlineWidth: {
      default: null,
      ':focus-visible': { default: null, '@media (forced-colors: active)': 2 },
    },
    outlineColor: {
      default: null,
      ':focus-visible': {
        default: null,
        '@media (forced-colors: active)': 'transparent',
      },
    },
    outlineOffset: {
      default: null,
      ':focus-visible': { default: null, '@media (forced-colors: active)': 2 },
    },
  },
  titleOnlyItem: {
    minHeight: { default: 44, [lg]: 'auto' },
    paddingBlock: { default: 0, [lg]: '1rem' },
  },
  itemSelected: {
    borderColor: {
      default: 'var(--primary)',
      [lg]: 'color-mix(in oklab, var(--primary) 40%, transparent)',
    },
    backgroundImage: selectionWash,
  },
  itemIdle: {
    borderColor: {
      default: 'color-mix(in oklab, var(--border) 60%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--border) 60%, transparent)',
        ':hover': 'color-mix(in oklab, var(--primary) 30%, transparent)',
      },
    },
    backgroundColor: {
      default: 'color-mix(in oklab, var(--card) 20%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--card) 20%, transparent)',
        ':hover': 'color-mix(in oklab, var(--card) 40%, transparent)',
      },
    },
  },
  progress: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: '0.125rem',
    width: '100%',
    transformOrigin: 'left',
    animationName: 'autoplay-progress',
    animationDuration: '8s',
    animationTimingFunction: 'linear',
    animationFillMode: 'both',
    backgroundImage:
      'linear-gradient(to right in oklab, var(--primary), var(--secondary))',
  },
  progressPaused: { animationPlayState: 'paused' },
  row: {
    display: 'flex',
    alignItems: { default: 'center', [lg]: 'flex-start' },
    justifyContent: { default: 'center', [lg]: 'flex-start' },
    gap: { default: 0, [lg]: '1rem' },
  },
  titleOnlyRow: { alignItems: 'center' },
  iconBox: {
    marginTop: '0.125rem',
    display: { default: 'contents', [lg]: 'flex' },
    height: '2.5rem',
    width: '2.5rem',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius)',
    borderWidth: 1,
    borderStyle: 'solid',
    transitionProperty: colorTransition,
    transitionDuration: '300ms',
    transitionTimingFunction: easing,
  },
  iconBoxSelected: {
    borderColor: 'color-mix(in oklab, var(--secondary) 40%, transparent)',
    backgroundImage:
      'linear-gradient(to bottom right in oklab, color-mix(in oklab, var(--secondary) 20%, transparent), color-mix(in oklab, var(--secondary) 10%, transparent))',
  },
  iconBoxIdle: {
    borderColor: {
      default: 'color-mix(in oklab, var(--border) 60%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--border) 60%, transparent)',
        [stylex.when.ancestor(':hover')]:
          'color-mix(in oklab, var(--secondary) 25%, transparent)',
      },
    },
    backgroundColor: 'color-mix(in oklab, var(--card) 30%, transparent)',
  },
  icon: {
    height: { default: '1.5rem', [lg]: '1.25rem' },
    width: { default: '1.5rem', [lg]: '1.25rem' },
  },
  iconSelected: { color: 'var(--secondary)' },
  iconIdle: {
    color: {
      default: 'var(--muted-foreground)',
      [hover]: {
        default: 'var(--muted-foreground)',
        [stylex.when.ancestor(':hover')]: 'var(--secondary)',
      },
    },
  },
  textCol: {
    display: { default: 'none', [lg]: 'block' },
    minWidth: 0,
    flex: '1 1 0%',
  },
  titleRow: { display: 'flex', alignItems: 'center' },
  title: {
    fontFamily: 'var(--font-display)',
    fontSize: '1rem',
    lineHeight: 1.5,
    fontWeight: 700,
    letterSpacing: '-0.025em',
  },
  titleSelected: { color: 'var(--foreground)' },
  titleIdle: {
    color: 'color-mix(in oklab, var(--foreground) 90%, transparent)',
  },
  description: {
    marginTop: { default: '0.25rem', [lg]: '0.5rem' },
    color: 'var(--muted-foreground)',
    fontSize: '0.875rem',
    lineHeight: 1.625,
  },
  highlight: { color: 'var(--accent)', fontWeight: 600 },
  indicators: {
    pointerEvents: 'none',
    marginTop: '1.25rem',
    display: { default: 'none', [lg]: 'flex' },
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: '0.5rem',
  },
  titleOnlyIndicators: { marginTop: '0.75rem' },
  pip: {
    height: '0.5rem',
    width: '0.5rem',
    borderRadius: '9999px',
    transitionProperty: colorTransition,
    transitionDuration: '500ms',
    transitionTimingFunction: easing,
  },
  pipSelected: {
    backgroundColor: 'color-mix(in oklab, var(--primary) 40%, transparent)',
  },
  pipIdle: {
    backgroundColor: {
      default: 'color-mix(in oklab, var(--primary) 15%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--primary) 15%, transparent)',
        [stylex.when.ancestor(':hover')]:
          'color-mix(in oklab, var(--primary) 25%, transparent)',
      },
    },
  },
  pill: {
    height: '0.25rem',
    borderRadius: '9999px',
    transitionProperty: transition,
    transitionDuration: '500ms',
    transitionTimingFunction: easing,
  },
  pillSelected: {
    backgroundColor: 'color-mix(in oklab, var(--primary) 40%, transparent)',
    width: '3.5rem',
  },
  pillIdle: {
    backgroundColor: {
      default: 'color-mix(in oklab, var(--primary) 15%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--primary) 15%, transparent)',
        [stylex.when.ancestor(':hover')]:
          'color-mix(in oklab, var(--primary) 25%, transparent)',
      },
    },
    width: {
      default: '2.5rem',
      [hover]: {
        default: '2.5rem',
        [stylex.when.ancestor(':hover')]: '3rem',
      },
    },
  },
  panel: {
    position: 'relative',
    width: '100%',
    maxWidth: { default: 'none', [lg]: '680px' },
    flex: { default: 'none', [lg]: '1 1 0%' },
    overflow: 'hidden',
    borderRadius: '1rem',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--border)',
    backgroundColor: 'color-mix(in oklab, var(--card) 20%, transparent)',
    alignSelf: { default: null, [lg]: 'stretch' },
  },
  panelWash: {
    pointerEvents: 'none',
    position: 'absolute',
    inset: 0,
    backgroundImage:
      'linear-gradient(to bottom right in oklab, color-mix(in oklab, var(--primary) 5%, transparent), transparent, color-mix(in oklab, var(--secondary) 5%, transparent))',
  },
  circuit: { position: 'absolute', inset: 0 },
  circuitBoard: { opacity: 0.25 },
  panelBody: {
    position: 'relative',
    display: 'flex',
    height: '100%',
    flexDirection: 'column',
    justifyContent: 'space-between',
    padding: { default: '1.125rem', [sm]: '1.5rem', [lg]: '2rem' },
    minHeight: { default: null, [lg]: '100%' },
  },
  bigIcon: {
    marginBottom: { default: '0.875rem', [lg]: '1.5rem' },
    display: 'inline-flex',
    height: { default: '2.75rem', [lg]: '4rem' },
    width: { default: '2.75rem', [lg]: '4rem' },
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '1rem',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--secondary) 20%, transparent)',
    backgroundImage:
      'linear-gradient(to bottom right in oklab, color-mix(in oklab, var(--secondary) 10%, transparent), color-mix(in oklab, var(--secondary) 5%, transparent))',
    transitionProperty: colorTransition,
    transitionDuration: '300ms',
    transitionTimingFunction: easing,
  },
  bigGlyph: {
    height: { default: '1.5rem', [lg]: '2rem' },
    width: { default: '1.5rem', [lg]: '2rem' },
    color: 'var(--secondary)',
  },
  heading: {
    color: 'var(--foreground)',
    fontFamily: 'var(--font-display)',
    fontSize: { default: '1.5rem', [sm]: '1.75rem', [lg]: '2.25rem' },
    lineHeight: 1.18,
    textWrap: 'balance',
    fontWeight: 700,
    letterSpacing: '-0.025em',
  },
  detail: {
    marginTop: { default: '0.75rem', [lg]: '1rem' },
    maxWidth: '42rem',
    color: 'var(--muted-foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: { default: '1rem', [lg]: '1.125rem' },
    lineHeight: 1.625,
  },
  pointsList: {
    marginTop: { default: '1rem', [lg]: '1.5rem' },
    paddingTop: { default: '1rem', [lg]: '1.25rem' },
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: 'color-mix(in oklab, var(--border) 60%, transparent)',
    display: 'grid',
    gridTemplateColumns: {
      default: 'repeat(1, minmax(0, 1fr))',
      [sm]: 'repeat(2, minmax(0, 1fr))',
    },
    columnGap: '1.5rem',
    rowGap: { default: '0.5rem', [lg]: '0.75rem' },
    listStyleType: 'none',
    paddingInlineStart: 0,
  },
  pointItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.625rem',
    color: 'var(--foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: '0.9375rem',
    lineHeight: 1.5,
  },
  pointBadge: {
    marginTop: '0.125rem',
    display: 'flex',
    height: '1.25rem',
    width: '1.25rem',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '9999px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--primary) 30%, transparent)',
    backgroundColor: 'color-mix(in oklab, var(--primary) 12%, transparent)',
    color: 'var(--primary)',
  },
  pointCheck: { height: '0.75rem', width: '0.75rem' },
  dots: {
    marginTop: '2.5rem',
    display: { default: 'none', [lg]: 'flex' },
    alignItems: 'center',
    gap: '0.5rem',
  },
  dot: {
    height: '0.625rem',
    width: '0.625rem',
    borderRadius: '9999px',
    borderWidth: 1,
    borderStyle: 'solid',
    transitionProperty: colorTransition,
    transitionDuration: '300ms',
    transitionTimingFunction: easing,
    boxShadow: focusRing,
    outlineStyle: {
      default: null,
      ':focus-visible': {
        default: 'none',
        '@media (forced-colors: active)': 'solid',
      },
    },
    outlineWidth: {
      default: null,
      ':focus-visible': { default: null, '@media (forced-colors: active)': 2 },
    },
    outlineColor: {
      default: null,
      ':focus-visible': {
        default: null,
        '@media (forced-colors: active)': 'transparent',
      },
    },
    outlineOffset: {
      default: null,
      ':focus-visible': { default: null, '@media (forced-colors: active)': 2 },
    },
  },
  dotSelected: {
    borderColor: 'color-mix(in oklab, var(--primary) 50%, transparent)',
    backgroundColor: 'color-mix(in oklab, var(--primary) 40%, transparent)',
  },
  dotIdle: {
    borderColor: {
      default: 'color-mix(in oklab, var(--border) 60%, transparent)',
      [hover]: {
        default: 'color-mix(in oklab, var(--border) 60%, transparent)',
        ':hover': 'color-mix(in oklab, var(--primary) 30%, transparent)',
      },
    },
    backgroundColor: 'color-mix(in oklab, var(--card) 30%, transparent)',
  },
});

export interface Feature {
  icon: keyof typeof iconMap;
  title: string;
  description?: string;
  highlight?: string;
  detail: string;
  points?: string[];
}

interface FeatureCarouselProps {
  features: Feature[];
  className?: string;
  xstyle?: StyleXStyles;
}

export default function FeatureCarousel({
  features,
  className,
  xstyle,
}: FeatureCarouselProps) {
  // Not triggerOnce: autoplay pauses while the carousel is off screen.
  const { ref: carouselRef, isIntersecting: inView } = useIntersectionObserver({
    threshold: 0.1,
    rootMargin: '50px',
    triggerOnce: false,
  });

  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [autoplay, setAutoplay] = useState(false);

  const goTo = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const handler = () => setAutoplay(mq.matches);
    handler();
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const advance = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % features.length);
  }, [features.length]);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
      const next = (index + step + features.length) % features.length;
      goTo(next);
      e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
    }
  };

  const active = features[activeIndex] ?? features[0];
  const ActiveIcon = (active && iconMap[active.icon]) || iconMap.CheckCircle;
  const detailParagraphs = active
    ? active.detail
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
  const root = stylex.props(styles.root, xstyle);

  return (
    <div
      ref={carouselRef as any}
      {...root}
      className={cn(root.className, className)}
      onMouseEnter={() =>
        setIsHovered(window.matchMedia('(hover: hover)').matches)
      }
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setHasFocus(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHasFocus(false);
      }}
    >
      <div {...stylex.props(styles.listColumn)}>
        <div {...stylex.props(styles.list)}>
          {features.map((feature, index) => {
            const selected = index === activeIndex;
            const Icon = iconMap[feature.icon] ?? iconMap.CheckCircle;
            const description = feature.description?.trim() ?? '';
            const highlight = feature.highlight?.trim() ?? '';
            const highlightIndex =
              description && highlight ? description.indexOf(highlight) : -1;

            return (
              <button
                key={feature.title}
                type="button"
                {...stylex.props(
                  stylex.defaultMarker(),
                  styles.item,
                  selected ? styles.itemSelected : styles.itemIdle,
                  !description && styles.titleOnlyItem
                )}
                aria-label={feature.title}
                title={feature.title}
                aria-pressed={selected}
                onMouseEnter={() => {
                  if (
                    !window.matchMedia('(min-width: 64rem) and (hover: hover)')
                      .matches
                  )
                    return;
                  goTo(index);
                }}
                onFocus={() => goTo(index)}
                onClick={() => goTo(index)}
                onKeyDown={(e) => handleKeyDown(e, index)}
              >
                {selected && autoplay && (
                  <div
                    {...stylex.props(
                      styles.progress,
                      (isHovered || hasFocus || !inView) &&
                        styles.progressPaused
                    )}
                    onAnimationEnd={advance}
                    aria-hidden
                  />
                )}
                <div
                  {...stylex.props(
                    styles.row,
                    !description && styles.titleOnlyRow
                  )}
                >
                  <div
                    {...stylex.props(
                      styles.iconBox,
                      selected ? styles.iconBoxSelected : styles.iconBoxIdle
                    )}
                    aria-hidden
                  >
                    <Icon
                      {...stylex.props(
                        styles.icon,
                        selected ? styles.iconSelected : styles.iconIdle
                      )}
                      aria-hidden
                    />
                  </div>

                  <div {...stylex.props(styles.textCol)}>
                    <div {...stylex.props(styles.titleRow)}>
                      <span
                        {...stylex.props(
                          styles.title,
                          selected ? styles.titleSelected : styles.titleIdle
                        )}
                      >
                        {feature.title}
                      </span>
                    </div>
                    {description && (
                      <p {...stylex.props(styles.description)}>
                        {highlightIndex < 0 ? (
                          description
                        ) : (
                          <>
                            {description.slice(0, highlightIndex)}
                            <span {...stylex.props(styles.highlight)}>
                              {highlight}
                            </span>
                            {description.slice(
                              highlightIndex + highlight.length
                            )}
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  {...stylex.props(
                    styles.indicators,
                    !description && styles.titleOnlyIndicators
                  )}
                >
                  <div
                    {...stylex.props(
                      styles.pip,
                      selected ? styles.pipSelected : styles.pipIdle
                    )}
                    aria-hidden
                  />
                  <div
                    {...stylex.props(
                      styles.pill,
                      selected ? styles.pillSelected : styles.pillIdle
                    )}
                    aria-hidden
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div {...stylex.props(styles.panel)}>
        <div {...stylex.props(styles.panelWash)} />
        <div {...stylex.props(styles.circuit)}>
          <CircuitBoard xstyle={styles.circuitBoard} />
        </div>

        <div {...stylex.props(styles.panelBody)}>
          <div>
            <div {...stylex.props(styles.bigIcon)} aria-hidden>
              <ActiveIcon {...stylex.props(styles.bigGlyph)} />
            </div>

            <h3 {...stylex.props(styles.heading)}>{active?.title}</h3>

            {detailParagraphs.map((paragraph, idx) => (
              <p key={idx} {...stylex.props(styles.detail)}>
                {paragraph}
              </p>
            ))}

            {active?.points && active.points.length > 0 && (
              <ul {...stylex.props(styles.pointsList)}>
                {active.points.map((point) => (
                  <li key={point} {...stylex.props(styles.pointItem)}>
                    <span {...stylex.props(styles.pointBadge)} aria-hidden>
                      <PiCheck {...stylex.props(styles.pointCheck)} />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div {...stylex.props(styles.dots)}>
            {features.map((feature, index) => (
              <button
                key={feature.title}
                type="button"
                aria-label={`Select ${feature.title}`}
                {...stylex.props(
                  styles.dot,
                  index === activeIndex ? styles.dotSelected : styles.dotIdle
                )}
                onClick={() => goTo(index)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
