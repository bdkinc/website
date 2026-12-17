import { z } from 'zod/v4';
import { pageDefinitions as originalPageDefinitions, settingsDefinition } from '../editorial/data/index.ts';
import seoFields from '../editorial/seo.json' with { type: 'json' };
import ctaButtons from '../editorial/cta-buttons.json' with { type: 'json' };
import videoFields from '../editorial/video.json' with { type: 'json' };
import sharedRoutes from '../editorial/routes.json' with { type: 'json' };
import conceptARoutes from '../editorial/concept-a-routes.json' with { type: 'json' };
import type { SEO } from './schemas.ts';
import type { VideoEmbedConfig } from './video.ts';

// Every routed fixed page in any inventory carries SEO fields (mirrored in PHP bdk_definitions).
const routes = { ...sharedRoutes, ...conceptARoutes.routes };
/** Relative links must stay site-relative: backslashes and URL-parser-stripped controls can form an authority. */
export function isSafeEditorialUrl(value: string): boolean {
  return value === '' || (!/[\\\u0000-\u001F\u007F]/.test(value) && /^(https?:\/\/|\/(?!\/)|mailto:|tel:|#)/i.test(value));
}

export interface EditorialField {
  type: 'text' | 'textarea' | 'richtext' | 'url' | 'media' | 'number' | 'boolean' | 'date' | 'strings' | 'select' | 'group' | 'list';
  label: string;
  itemLabel?: string;
  /** Keys of the former keyed-group shape, in original display order. */
  legacyKeys?: readonly string[];
  locked?: boolean;
  optional?: boolean;
  nonEmpty?: boolean;
  default?: unknown;
  ref?: 'seo';
  choices?: readonly string[];
  fields?: Record<string, EditorialField>;
}
export interface EditorialDefinition {
  key: string;
  kind: 'page' | 'settings';
  title: string;
  fields: Record<string, EditorialField>;
  defaults: Record<string, unknown>;
}
export type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T extends readonly (infer U)[] ? Widen<U>[] : T extends object ? { [K in keyof T]: Widen<T[K]> } : T;
export type PageKey = keyof typeof originalPageDefinitions;
// JSON imports widen `true` to boolean; descriptors write `optional: true` or omit it.
// A schema-level default still guarantees a value, unlike the page's migration copy.
type OptionalFieldKeys<F> = {
  [K in keyof F]: F[K] extends { optional: boolean }
    ? F[K] extends { default: unknown } ? never : K
    : never;
}[keyof F];
type ApplyFieldOptionality<T, F> = T extends readonly (infer Item)[]
  ? ApplyFieldOptionality<Item, F>[]
  : T extends object
    ? MarkOptional<{
        [K in keyof T]: K extends keyof F
          ? F[K] extends { fields: infer Children } ? ApplyFieldOptionality<T[K], Children> : T[K]
          : T[K];
      }, OptionalFieldKeys<F>>
    : T;
type MarkOptional<T, K> = [K & keyof T] extends [never]
  ? T
  : Omit<T, K & keyof T> & Partial<Pick<T, K & keyof T>>;
type OriginalPageData<K extends PageKey> = ApplyFieldOptionality<
  Widen<(typeof originalPageDefinitions)[K]['defaults']>,
  (typeof originalPageDefinitions)[K]['fields']
>;
type WithSEO<T> = T extends { seo: infer S } ? Omit<T, 'seo'> & { seo: S & SEO }
  : T extends { metadata: infer M } ? Omit<T, 'metadata'> & { metadata: M & SEO }
  : T & { seo?: SEO };
export type VideoEmbedFields = VideoEmbedConfig;
export interface EditorialCTAButton {
  label: string;
  href: string;
  style: 'primary' | 'secondary';
  openInNewTab: boolean;
}
type RoutedPageFields = { video?: VideoEmbedFields; ctaButtons?: EditorialCTAButton[] };
export type PageData<K extends PageKey> = K extends keyof typeof routes
  ? WithSEO<OriginalPageData<K>> & RoutedPageFields
  : K extends 'service-location' | 'industry-location' ? WithSEO<OriginalPageData<K>>
  : 'seo' extends keyof (typeof originalPageDefinitions)[K]['fields'] ? WithSEO<OriginalPageData<K>> : OriginalPageData<K>;

export function expandSEOFields(fields: Record<string, EditorialField>): Record<string, EditorialField> {
  return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.type === 'group'
    ? { ...field, fields: expandSEOFields({ ...(field.ref === 'seo' ? seoFields as Record<string, EditorialField> : {}), ...field.fields }) }
    : field.type === 'list' && field.fields
      ? { ...field, fields: expandSEOFields(field.fields) }
      : field]));
}
export const pageDefinitions = Object.fromEntries(Object.entries(originalPageDefinitions).map(([key, definition]) => {
  const fields = definition.fields as Record<string, EditorialField>;
  if (!(key in routes) && key !== 'service-location' && key !== 'industry-location')
    return [key, { ...definition, fields: expandSEOFields(fields) }];
  const group = fields.seo ? 'seo' : fields.metadata ? 'metadata' : 'seo';
  const expanded = expandSEOFields({
    ...fields,
    [group]: { ...(fields[group] ?? { type: 'group', label: 'Search and sharing', optional: true }), ref: 'seo' },
  });
  if (key in routes) {
    expanded.ctaButtons = ctaButtons as EditorialField;
    expanded.video = {
      ...(fields.video ?? { type: 'group', label: 'Video embed (optional)' }), optional: true,
      fields: { ...videoFields as Record<string, EditorialField>, ...fields.video?.fields },
    };
  }
  return [key, { ...definition, fields: expanded }];
})) as { [K in PageKey]: Omit<(typeof originalPageDefinitions)[K], 'fields'> & { fields: Record<string, EditorialField> } };
export type SiteSettings = Widen<typeof settingsDefinition.defaults> & { redirects?: string[] };

/** Legacy keyed lists use recorded key order; unrecognized keys follow in stored order. */
export function legacyListItems(value: Record<string, unknown>, legacyKeys: readonly string[] = []): unknown[] {
  const known = legacyKeys.filter(key => Object.hasOwn(value, key));
  return [...known, ...Object.keys(value).filter(key => !known.includes(key))].map(key => value[key]);
}

export function editorialSchema(fields: Record<string, EditorialField>): z.ZodObject {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(expandSEOFields(fields))) {
    switch (field.type) {
      case 'group':
        if (!field.fields) throw new Error(`Missing fields for ${key}`);
        shape[key] = editorialSchema(field.fields); break;
      case 'list':
        if (!field.fields) throw new Error(`Missing fields for ${key}`);
        shape[key] = z.preprocess(
          (value) => (value && typeof value === 'object' && !Array.isArray(value) ? legacyListItems(value as Record<string, unknown>, field.legacyKeys) : value),
          z.array(editorialSchema(field.fields))
        );
        break;
      case 'number': shape[key] = z.number(); break;
      case 'boolean': shape[key] = z.boolean(); break;
      case 'strings': shape[key] = z.array(z.string()); break;
      case 'select':
        if (!field.choices?.length) throw new Error(`Missing choices for ${key}`);
        shape[key] = z.enum(field.choices); break;
      case 'url': case 'media':
        shape[key] = z.string().refine(isSafeEditorialUrl, 'Unsafe URL'); break;
      case 'text': case 'textarea': case 'richtext': case 'date':
        shape[key] = z.string(); break;
    }
    if (field.nonEmpty) shape[key] = shape[key].refine(value => typeof value === 'string' && value.trim().length > 0, 'Required');
    if (field.optional) shape[key] = shape[key].optional();
    if (Object.hasOwn(field, 'default')) shape[key] = shape[key].default(field.default);
  }
  return z.strictObject(shape);
}

// JSON is shared with PHP; parsing validates the schema/default contract on import.
export const pageSchemas = Object.fromEntries(Object.entries(pageDefinitions).map(([key, definition]) => {
  const schema = editorialSchema(definition.fields as Record<string, EditorialField>);
  schema.parse(definition.defaults);
  return [key, schema];
})) as unknown as { [K in PageKey]: z.ZodType<PageData<K>> };
export const settingsSchema = editorialSchema(settingsDefinition.fields as Record<string, EditorialField>) as unknown as z.ZodType<SiteSettings>;
settingsSchema.parse(settingsDefinition.defaults);
export { settingsDefinition };
