import { useState, useEffect, useRef, type ComponentType } from 'react';
import * as stylex from '@stylexjs/stylex';
import ThemeToggle from '@/components/ThemeToggle';
import Logo from '@/components/Logo';
import {
  PiArticle,
  PiArrowRight,
  PiBuildings,
  PiHouse,
  PiList,
  PiMagnifyingGlass,
  PiStack,
  PiX,
} from 'react-icons/pi';
import {
  Button,
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuLink,
} from '@bdkinc/design-system';
import { formatDate } from '@/lib/utils';
import { iconMap } from '@/lib/icons';
import {
  blogPostHref,
  contactHref,
  matchPath,
  serviceHref,
} from '@/lib/public-url';
import { ServicesDropdown } from '@/components/ServicesDropdown';
import { BlogDropdown } from '@/components/BlogDropdown';

import type { SiteSettings } from '@bdkinc/content';

const enterFromTop = stylex.keyframes({
  from: { opacity: 0, transform: 'translate3d(0, -0.5rem, 0)' },
});
const ease = 'cubic-bezier(0.4, 0, 0.2, 1)';
const transition =
  'color, background-color, border-color, box-shadow, opacity, transform, width, gap, letter-spacing';
const colorTransition =
  'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke';
const focusRing = '0 0 0 2px var(--background), 0 0 0 4px var(--ring)';
const barHeight = 80;
const primaryWash = 'color-mix(in oklab, var(--primary) 10%, transparent)';
const linkHover = 'color-mix(in oklab, var(--foreground) 5%, transparent)';
const divider = 'color-mix(in oklab, var(--border) 80%, transparent)';

const styles = stylex.create({
  nav: {
    position: 'fixed',
    top: 0,
    right: 0,
    left: 0,
    zIndex: 50,
    boxShadow:
      '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
    transitionProperty: transition,
    transitionTimingFunction: ease,
    transitionDuration: '300ms',
  },
  // .glass (unlayered) supplies the scrolled background and blur.
  scrolled: {
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: 'color-mix(in oklab, var(--primary) 10%, transparent)',
  },
  unscrolled: {
    backgroundColor: 'transparent',
    boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    backdropFilter: 'blur(8px)',
  },
  container: {
    maxWidth: '80rem',
    marginInline: 'auto',
    paddingInline: {
      default: '1rem',
      '@media (min-width: 40rem)': '1.5rem',
      '@media (min-width: 64rem)': '2rem',
    },
  },
  bar: {
    position: 'relative',
    display: 'flex',
    height: barHeight,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoLink: {
    display: 'flex',
    alignItems: 'center',
    borderRadius: 'calc(var(--radius) - 2px)',
    boxShadow: { default: 'none', ':focus-visible': focusRing },
    outline: 'none',
  },
  desktopMenu: {
    position: 'absolute',
    left: '50%',
    display: { default: 'none', '@media (min-width: 768px)': 'flex' },
    alignItems: 'center',
    justifyContent: 'center',
    transform: 'translateX(-50%)',
  },
  // Matches the dropdown triggers: trigger sizing on the link primitive, with
  // the transparent background forced in every state.
  aboutLink: {
    display: 'inline-flex',
    height: 44,
    width: 'max-content',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'calc(var(--radius) - 2px)',
    paddingInline: 16,
    paddingBlock: 8,
    fontWeight: 500,
    backgroundColor: 'transparent',
    color: {
      default: 'inherit',
      ':hover': { default: null, '@media (hover: hover)': 'var(--primary)' },
      '[aria-current="page"]': 'var(--primary)',
    },
    backdropFilter: {
      default: null,
      ':hover': { default: null, '@media (hover: hover)': 'blur(24px)' },
    },
    transitionProperty: transition,
    transitionTimingFunction: ease,
    transitionDuration: '150ms',
  },
  desktopActions: {
    zIndex: 10,
    display: { default: 'none', '@media (min-width: 768px)': 'flex' },
    alignItems: 'center',
    gap: {
      default: 8,
      '@media (min-width: 900px)': 12,
      '@media (min-width: 1024px)': 16,
    },
  },
  mobileActions: {
    display: { default: 'flex', '@media (min-width: 768px)': 'none' },
    alignItems: 'center',
    gap: 8,
  },
  menuButton: {
    display: 'flex',
    width: 44,
    minWidth: 44,
    height: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'calc(var(--radius) - 2px)',
    backgroundColor: {
      default: 'transparent',
      ':hover': { default: null, '@media (hover: hover)': primaryWash },
      '[aria-expanded="true"]': primaryWash,
    },
    color: {
      default: 'var(--foreground)',
      ':hover': { default: null, '@media (hover: hover)': 'var(--primary)' },
    },
    boxShadow: { default: 'none', ':focus-visible': focusRing },
    outline: 'none',
    transitionProperty: colorTransition,
    transitionTimingFunction: ease,
    transitionDuration: '150ms',
  },
  menuIcon: { width: 24, height: 24 },
  // Round 44px control matching the ThemeToggle beside it (desktop & mobile).
  searchLink: {
    display: 'flex',
    width: 44,
    minWidth: 44,
    height: 44,
    minHeight: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: {
      default: 'var(--border)',
      '[aria-current="page"]': 'var(--primary)',
    },
    color: {
      default: 'var(--foreground)',
      ':hover': { default: null, '@media (hover: hover)': 'var(--primary)' },
      '[aria-current="page"]': 'var(--primary)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover': {
        default: null,
        '@media (hover: hover)': primaryWash,
      },
    },
    boxShadow: {
      default: '0 3px 12px -6px rgba(0,0,0,.35)',
      ':hover': {
        default: '0 3px 12px -6px rgba(0,0,0,.35)',
        '@media (hover: hover)': 'var(--toggle-hover-shadow)',
      },
    },
    transform: {
      default: 'scale(1)',
      ':hover': {
        default: null,
        '@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)':
          'scale(1.05)',
      },
      ':active': {
        default: null,
        '@media (prefers-reduced-motion: no-preference)': 'scale(.95)',
      },
    },
    outline: { default: 'none', ':focus-visible': '2px solid var(--ring)' },
    outlineOffset: { default: 0, ':focus-visible': '2px' },
    transitionProperty: `${colorTransition}, box-shadow, transform`,
    transitionTimingFunction: ease,
    transitionDuration: '150ms',
  },
  searchIcon: { width: 20, height: 20 },
  mobilePanel: {
    display: { default: 'block', '@media (min-width: 768px)': 'none' },
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: divider,
    backgroundColor: 'color-mix(in oklab, var(--background) 96%, transparent)',
    backdropFilter: 'blur(24px)',
    boxShadow: '0 1px 0 var(--border), 0 12px 28px -16px rgb(0 0 0 / 0.32)',
    // The fixed nav never scrolls with the page, so the panel below the bar
    // owns scrolling and is capped to the visible viewport.
    maxHeight: stylex.firstThatWorks(
      `calc(100dvh - ${barHeight}px)`,
      `calc(100vh - ${barHeight}px)`
    ),
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    animationName: enterFromTop,
    animationDuration: '200ms',
    animationTimingFunction: 'ease',
    animationFillMode: 'both',
  },
  mobileBody: { paddingInline: 16, paddingBlock: 12 },
  stacked: { marginBottom: { default: 2, ':last-child': 0 } },
  section: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: divider,
    paddingTop: 10,
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingInlineStart: 12,
  },
  sectionHeading: {
    color: 'var(--muted-foreground)',
    fontSize: '0.8125rem',
    lineHeight: '1.25rem',
    fontWeight: 600,
  },
  mobileLink: {
    display: 'flex',
    minHeight: 44,
    alignItems: 'center',
    borderRadius: 'calc(var(--radius) - 2px)',
    paddingInline: 12,
    paddingBlock: 8,
    color: {
      default: 'var(--foreground)',
      '[aria-current="page"]': 'var(--secondary)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover': {
        default: null,
        '@media (hover: hover)': linkHover,
      },
      '[aria-current="page"]': primaryWash,
    },
    boxShadow: { default: 'none', ':focus-visible': focusRing },
    outline: 'none',
    transitionProperty: colorTransition,
    transitionTimingFunction: ease,
    transitionDuration: '150ms',
  },
  itemRow: { gap: 12 },
  detailedRow: { alignItems: 'flex-start' },
  iconFrame: {
    display: 'grid',
    placeItems: 'center',
    width: 32,
    height: 32,
    flexShrink: 0,
    borderRadius: 'calc(var(--radius) - 2px)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--primary) 18%, transparent)',
    backgroundColor: primaryWash,
    color: 'var(--primary)',
  },
  itemIcon: { width: 18, height: 18 },
  itemText: { minWidth: 0, flex: '1' },
  itemTitle: {
    display: 'block',
    fontSize: '0.875rem',
    lineHeight: '1.25rem',
    fontWeight: 600,
  },
  itemMeta: {
    display: 'block',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    color: 'var(--muted-foreground)',
    fontSize: '0.75rem',
    lineHeight: '1rem',
  },
  clampedTitle: {
    display: '-webkit-box',
    overflow: 'hidden',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
  },
  sectionAction: {
    minWidth: 44,
    gap: 6,
    color: 'var(--primary)',
    fontSize: '0.8125rem',
    lineHeight: '1.25rem',
    fontWeight: 600,
  },
  arrow: { width: 16, height: 16, flexShrink: 0 },
  contactButton: {
    width: '100%',
    fontSize: '0.875rem',
    lineHeight: '1.25rem',
    fontWeight: 600,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: {
      default: 'var(--background)',
      ':hover': { default: null, '@media (hover: hover)': primaryWash },
    },
    color: 'var(--foreground)',
  },
  contactArrow: { marginLeft: 8, width: 16, height: 16 },
});

function MobileItem({
  href,
  current,
  onClose,
  icon: Icon,
  title,
  meta,
  serviceSlug,
}: {
  href: string;
  current: boolean;
  onClose: () => void;
  icon: ComponentType<{ className?: string }>;
  title: string;
  meta?: string;
  serviceSlug?: string;
}) {
  const transitionStyle = (part: string) =>
    serviceSlug
      ? { viewTransitionName: `service-${part}-${serviceSlug}` }
      : undefined;

  return (
    <li {...stylex.props(styles.stacked)}>
      <a
        href={href}
        aria-current={current ? 'page' : undefined}
        onClick={onClose}
        {...stylex.props(
          styles.mobileLink,
          styles.itemRow,
          !!meta && styles.detailedRow
        )}
      >
        <span
          {...stylex.props(styles.iconFrame)}
          style={transitionStyle('icon')}
        >
          <Icon {...stylex.props(styles.itemIcon)} aria-hidden="true" />
        </span>
        <span {...stylex.props(styles.itemText)}>
          <span
            {...stylex.props(
              styles.itemTitle,
              !!meta && !serviceSlug && styles.clampedTitle
            )}
            style={transitionStyle('title')}
          >
            {title}
          </span>
          {meta && (
            <span
              {...stylex.props(styles.itemMeta)}
              style={transitionStyle('description')}
            >
              {meta}
            </span>
          )}
        </span>
      </a>
    </li>
  );
}

function MobileSectionHeader({
  id,
  title,
  href,
  action,
  current,
  onClose,
}: {
  id: string;
  title: string;
  href: string;
  action: string;
  current: boolean;
  onClose: () => void;
}) {
  return (
    <div {...stylex.props(styles.sectionHeader)}>
      <p id={id} {...stylex.props(styles.sectionHeading)}>
        {title}
      </p>
      <a
        href={href}
        aria-current={current ? 'page' : undefined}
        onClick={onClose}
        {...stylex.props(styles.mobileLink, styles.sectionAction)}
      >
        {action}
        <PiArrowRight {...stylex.props(styles.arrow)} aria-hidden="true" />
      </a>
    </div>
  );
}

interface NavigationProps {
  copy: SiteSettings['navigation'];
  brand: SiteSettings['brand'];
  services: Array<{
    slug: string;
    title: string;
    description: string;
    icon: string;
  }>;
  blogPosts?: Array<{
    slug: string;
    title: string;
    description: string;
    pubDate: Date;
  }>;
  currentPath?: string;
}

export default function Navigation({
  copy,
  brand,
  services,
  blogPosts = [],
  currentPath,
}: NavigationProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const closeMenu = () => setIsOpen(false);

  // Retarget the legacy internal default without replacing custom CMS destinations.
  const contactLink = copy.contactHref.replace(
    /^\/contact\/?(?=[?#]|$)/i,
    contactHref
  );
  const current = currentPath && matchPath(currentPath);
  const isCurrent = (href: string) => {
    const path = matchPath(href);
    return (
      current === path || (path !== '/' && current?.startsWith(`${path}/`))
    );
  };

  const navProps = stylex.props(
    styles.nav,
    scrolled ? styles.scrolled : styles.unscrolled
  );

  // Track scroll position for enhanced blur effect
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close the mobile menu with Escape for keyboard users
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        menuTrigger.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <nav
      aria-label="Main navigation"
      {...navProps}
      className={scrolled ? `${navProps.className} glass` : navProps.className}
    >
      <div {...stylex.props(styles.container)}>
        <div {...stylex.props(styles.bar)}>
          {/* Logo */}
          <a
            href="/"
            {...stylex.props(styles.logoLink)}
            aria-label={copy.homeLabel}
            aria-current={isCurrent('/') ? 'page' : undefined}
          >
            <Logo copy={brand} />
          </a>

          {/* Desktop Navigation - Centered on window */}
          <div {...stylex.props(styles.desktopMenu)}>
            <NavigationMenu positionMethod="fixed">
              <NavigationMenuList>
                {/* About */}
                <NavigationMenuItem>
                  <NavigationMenuLink
                    href="/about"
                    aria-current={isCurrent('/about') ? 'page' : undefined}
                    xstyle={styles.aboutLink}
                  >
                    {copy.about}
                  </NavigationMenuLink>
                </NavigationMenuItem>

                {/* Services Dropdown */}
                <ServicesDropdown services={services} copy={copy} />

                {/* Blog Dropdown */}
                <BlogDropdown blogPosts={blogPosts} copy={copy} />
              </NavigationMenuList>
            </NavigationMenu>
          </div>

          {/* CTA + Search + Theme Toggle - Desktop */}
          <div {...stylex.props(styles.desktopActions)}>
            <Button asChild>
              <a href={contactLink}>{copy.contact}</a>
            </Button>
            <a
              href="/search"
              aria-label="Search"
              title="Search"
              aria-current={isCurrent('/search') ? 'page' : undefined}
              {...stylex.props(styles.searchLink)}
            >
              <PiMagnifyingGlass
                {...stylex.props(styles.searchIcon)}
                aria-hidden="true"
              />
            </a>
            <ThemeToggle />
          </div>

          {/* Mobile menu button and theme toggle */}
          <div {...stylex.props(styles.mobileActions)}>
            <a
              href="/search"
              aria-label="Search"
              aria-current={isCurrent('/search') ? 'page' : undefined}
              {...stylex.props(styles.searchLink)}
            >
              <PiMagnifyingGlass
                {...stylex.props(styles.searchIcon)}
                aria-hidden="true"
              />
            </a>
            <ThemeToggle />
            <button
              ref={menuTrigger}
              onClick={() => setIsOpen(!isOpen)}
              aria-controls="mobile-navigation"
              aria-expanded={isOpen}
              aria-label={isOpen ? 'Close main menu' : 'Open main menu'}
              type="button"
              {...stylex.props(styles.menuButton)}
            >
              {isOpen ? (
                <PiX {...stylex.props(styles.menuIcon)} aria-hidden="true" />
              ) : (
                <PiList {...stylex.props(styles.menuIcon)} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation */}
      {isOpen && (
        <div id="mobile-navigation" {...stylex.props(styles.mobilePanel)}>
          <div {...stylex.props(styles.mobileBody)}>
            <ul {...stylex.props(styles.stacked)}>
              <MobileItem
                href="/"
                current={!!isCurrent('/')}
                onClose={closeMenu}
                icon={PiHouse}
                title={copy.home}
              />
              <MobileItem
                href="/about"
                current={!!isCurrent('/about')}
                onClose={closeMenu}
                icon={PiBuildings}
                title={copy.about}
              />
            </ul>

            {/* Mobile Services Section */}
            <section
              aria-labelledby="mobile-services-heading"
              {...stylex.props(styles.section, styles.stacked)}
            >
              <MobileSectionHeader
                id="mobile-services-heading"
                title={copy.services}
                action={copy.allServices}
                href="/services"
                current={current === '/services'}
                onClose={closeMenu}
              />
              <ul>
                {services.map((service) => {
                  const href = serviceHref(service.slug);
                  return (
                    <MobileItem
                      key={service.slug}
                      href={href}
                      current={!!isCurrent(href)}
                      onClose={closeMenu}
                      icon={iconMap[service.icon] ?? PiStack}
                      title={service.title}
                      meta={service.description}
                      serviceSlug={service.slug}
                    />
                  );
                })}
              </ul>
            </section>

            {/* Mobile Blog Section */}
            <section
              aria-labelledby="mobile-blog-heading"
              {...stylex.props(styles.section, styles.stacked)}
            >
              <MobileSectionHeader
                id="mobile-blog-heading"
                title={copy.blog}
                action={blogPosts.length ? copy.allPosts : copy.visitBlog}
                href="/blog"
                current={current === '/blog'}
                onClose={closeMenu}
              />
              {blogPosts.length > 0 && (
                <ul>
                  {blogPosts.slice(0, 3).map((post) => {
                    const href = blogPostHref(post.slug);
                    return (
                      <MobileItem
                        key={post.slug}
                        href={href}
                        current={!!isCurrent(href)}
                        onClose={closeMenu}
                        icon={PiArticle}
                        title={post.title}
                        meta={formatDate(post.pubDate)}
                      />
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Contact CTA */}
            <div {...stylex.props(styles.section)}>
              <Button asChild variant="outline" xstyle={styles.contactButton}>
                <a href={contactLink} onClick={() => setIsOpen(false)}>
                  {copy.contact}
                  <PiArrowRight
                    {...stylex.props(styles.contactArrow)}
                    aria-hidden="true"
                  />
                </a>
              </Button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
