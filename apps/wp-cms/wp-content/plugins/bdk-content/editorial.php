<?php
if (!defined('ABSPATH')) { exit; }

// Expand only the shared SEO fieldset; existing field contracts take precedence.
function bdk_expand_seo_fields($fields, $seo) {
    foreach ($fields as &$field) {
        if ($field['type'] === 'group') {
            $field['fields'] = bdk_expand_seo_fields(array_replace(($field['ref'] ?? '') === 'seo' ? $seo : [], $field['fields'] ?? []), $seo);
        } elseif ($field['type'] === 'list' && isset($field['fields']) && is_array($field['fields'])) {
            $field['fields'] = bdk_expand_seo_fields($field['fields'], $seo);
        }
    }
    unset($field);
    return $fields;
}

function bdk_definitions() {
    static $definitions;
    if ($definitions !== null) { return $definitions; }
    $root = '/var/www/bdk-editorial';
    $definitions = json_decode(file_get_contents($root . '/collections.json'), true, 512, JSON_THROW_ON_ERROR);
    $seo = json_decode(file_get_contents($root . '/seo.json'), true, 512, JSON_THROW_ON_ERROR);
    $cta_buttons = json_decode(file_get_contents($root . '/cta-buttons.json'), true, 512, JSON_THROW_ON_ERROR);
    $video = json_decode(file_get_contents($root . '/video.json'), true, 512, JSON_THROW_ON_ERROR);
    // Every routed fixed page in any inventory carries SEO fields (mirrors editorial.ts).
    $routes = array_merge(bdk_fixed_routes('default'), bdk_fixed_routes('current'));
    foreach (glob($root . '/data/*.json') as $file) {
        $definition = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        if ($definition['kind'] === 'page' && (isset($routes[$definition['key']]) || in_array($definition['key'], ['service-location', 'industry-location'], true))) {
            $group = isset($definition['fields']['seo']) ? 'seo' : (isset($definition['fields']['metadata']) ? 'metadata' : 'seo');
            $definition['fields'][$group] = array_replace(array_merge(['type' => 'group', 'label' => 'Search and sharing'], isset($definition['fields'][$group]) ? [] : ['optional' => true]), $definition['fields'][$group] ?? [], ['ref' => 'seo']);
            if (isset($routes[$definition['key']])) {
                $definition['fields']['ctaButtons'] = $cta_buttons;
                $existing = $definition['fields']['video'] ?? [];
                $definition['fields']['video'] = array_replace(
                    ['type' => 'group', 'label' => 'Video embed (optional)', 'optional' => true],
                    $existing,
                    ['fields' => array_replace($video, $existing['fields'] ?? [])]
                );
            }
        }
        $definitions[$definition['kind'] . ':' . $definition['key']] = $definition;
    }
    foreach ($definitions as &$definition) {
        $definition['fields'] = bdk_expand_seo_fields($definition['fields'], $seo);
    }
    unset($definition);
    return $definitions;
}

function bdk_definition($post) {
    foreach (bdk_definitions() as $definition) {
        if (isset($definition['postType']) && $definition['postType'] === $post->post_type) { return $definition; }
        if (($definition['kind'] ?? '') === 'page' && $post->post_type === 'bdk_page' && $definition['key'] === $post->post_name) { return $definition; }
        if (($definition['kind'] ?? '') === 'settings' && $post->post_type === 'bdk_settings' && $definition['key'] === $post->post_name) { return $definition; }
    }
    return null;
}

// Legacy keyed lists use the field's recorded key order; unrecognized keys follow in stored order.
// Mirrors legacyListItems in packages/content/src/editorial.ts.
function bdk_list_items($value, $field) {
    if (array_values($value) === $value) { return $value; }
    $items = [];
    foreach ($field['legacyKeys'] ?? [] as $legacy) {
        if (array_key_exists($legacy, $value)) { $items[] = $value[$legacy]; unset($value[$legacy]); }
    }
    return array_merge($items, array_values($value));
}

// Normalize legacy keyed-group records (e.g. pre-list static FAQs) to indexed arrays.
function bdk_normalize_list_fields($data, $fields) {
    if (!is_array($data)) { return $data; }
    foreach ($fields as $key => $field) {
        if (!array_key_exists($key, $data) || !is_array($data[$key])) { continue; }
        if ($field['type'] === 'group' && isset($field['fields'])) {
            $data[$key] = bdk_normalize_list_fields($data[$key], $field['fields']);
        } elseif ($field['type'] === 'list' && isset($field['fields'])) {
            $items = bdk_list_items($data[$key], $field);
            foreach ($items as $index => $item) {
                if (is_array($item)) {
                    $items[$index] = bdk_normalize_list_fields($item, $field['fields']);
                }
            }
            $data[$key] = $items;
        }
    }
    return $data;
}

function bdk_copy_data($post) {
    $data = get_post_meta($post->ID, '_bdk_data', true);
    if (!is_array($data)) { $data = []; }
    $definition = bdk_definition($post);
    if ($definition && isset($definition['fields'])) {
        $data = bdk_normalize_list_fields($data, $definition['fields']);
    }
    if ($post->post_type === 'post') {
        $data['title'] = $post->post_title;
        // New drafts may have no GMT publication date yet; preview still needs a valid date.
        $data['pubDate'] = get_post_time('c', true, $post) ?: get_post_time('c', false, $post);
        $data['draft'] = $post->post_status !== 'publish';
    }
    return $data;
}

// Shared routes.json is the default/review inventory; the `current` preview target (Concept A)
// adds its developer-owned delta. Mirrors packages/content/src/routes.ts getPagePaths.
function bdk_concept_a_routes() {
    static $delta;
    if ($delta === null) {
        $routes = json_decode(file_get_contents('/var/www/bdk-editorial/concept-a-routes.json'), true, 512, JSON_THROW_ON_ERROR);
        $reserved_segments = array_fill_keys($routes['blogReservedRootSegments'], true);
        $fixed = array_merge(bdk_fixed_routes('default'), $routes['routes']);
        foreach (array_merge(array_values($fixed), array_keys($routes['aliases']), $routes['utilityPaths'], $routes['reservedPaths']) as $path) {
            $reserved_segments[strtolower(explode('/', $path)[1])] = true;
        }
        foreach ($routes['blogPaths'] as $slug => $path) {
            if (!preg_match('~^[a-z0-9_-]+$~D', $slug) || !preg_match('~^/[a-z0-9_-]+$~D', $path)) {
                throw new UnexpectedValueException("Invalid Concept A root blog route: $slug -> $path");
            }
            $segment = substr($path, 1);
            if (isset($reserved_segments[$segment])) {
                throw new UnexpectedValueException("Colliding Concept A root blog route: $slug -> $path");
            }
            $reserved_segments[$segment] = true;
        }
        $delta = $routes;
    }
    return $delta;
}
function bdk_fixed_routes($target = 'current') {
    static $shared;
    if ($shared === null) { $shared = json_decode(file_get_contents('/var/www/bdk-editorial/routes.json'), true, 512, JSON_THROW_ON_ERROR); }
    if ($target !== 'current') { return $shared; }
    // Concept A retires listed shared keys to verified aliases (mirrors routes.ts getPagePaths); default keeps them.
    return array_diff_key(array_merge($shared, bdk_concept_a_routes()['routes']), array_flip(bdk_concept_a_routes()['excludedSharedKeys']));
}
function bdk_blog_path($slug, $target = 'current') {
    $root = bdk_concept_a_routes()['blogPaths'][$slug] ?? null;
    if ($root !== null) { return $target === 'current' ? $root : null; }
    return '/blog/' . $slug;
}
// Developer-owned Concept A aliases: never CMS redirect sources. Content-backed terminals need published targets.
function bdk_reserved_alias_paths() {
    return array_map(function ($path) { return rtrim($path, '/') ?: '/'; }, array_keys(bdk_concept_a_routes()['aliases']));
}
// Code-owned Concept A pages with no CMS record or preview target (/search): redirect terminals, never sources.
// Mirrors getUtilityPaths; reserved assets (/search-index.json) mirror getReservedAssetPaths.
function bdk_utility_paths() {
    return array_map(function ($path) { return rtrim($path, '/') ?: '/'; }, bdk_concept_a_routes()['utilityPaths']);
}
function bdk_reserved_asset_paths() {
    return array_map(function ($path) { return rtrim($path, '/') ?: '/'; }, bdk_concept_a_routes()['reservedPaths']);
}
// Relative links must stay site-relative: backslashes and URL-parser-stripped controls can form an authority.
function bdk_safe_url($value) {
    return $value === '' || (!preg_match('~[\\\\\x00-\x1F\x7F]~', $value) && preg_match('~^(https?://|/(?!/)|mailto:|tel:|#)~i', $value));
}

// Canonical identities mirror getSiteRoutes (Concept A inventory); duplicate service identities share one path.
function bdk_redirect_public_paths() {
    $fixed = bdk_fixed_routes('current');
    if (isset($fixed['ibm-power-solutions'])) {
        $ibm_power = get_page_by_path('ibm-power-solutions', OBJECT, 'bdk_page');
        if (bdk_public_path($ibm_power) !== $fixed['ibm-power-solutions'] || !is_string(bdk_copy_data($ibm_power)['heading'] ?? null)) {
            unset($fixed['ibm-power-solutions']);
        }
    }
    $paths = array_values($fixed);
    $posts = get_posts(['post_type' => ['post', 'service', 'pseo_service', 'pseo_industry', 'location'], 'post_status' => 'publish', 'numberposts' => -1, 'orderby' => 'ID', 'order' => 'ASC']);
    $locations = array_filter($posts, function ($post) { return $post->post_type === 'location'; });
    foreach ($posts as $post) {
        if ($post->post_type === 'post') {
            $path = bdk_public_path($post);
            if ($path) { $paths[] = $path; }
        } elseif (in_array($post->post_type, ['service', 'pseo_service', 'pseo_industry'], true)) {
            foreach ($locations as $location) {
                $path = bdk_preview_generated_path($post->post_type, $post, $location);
                if ($path) { $paths[] = $path; }
            }
        }
    }
    return array_values(array_unique(array_map(function ($path) { return rtrim($path, '/') ?: '/'; }, $paths)));
}

function bdk_redirect_path($value) {
    // ECMAScript String.trim whitespace, matching the shared TypeScript parser.
    $trimmed = preg_replace('/^[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]+|[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]+$/u', '', $value);
    $path = rtrim($trimmed, '/');
    if ($trimmed === '/') { $path = '/'; }
    if (strpos($trimmed, '//') !== false || !preg_match('~^/(?:[a-z0-9._\x7e-]+(?:/[a-z0-9._\x7e-]+)*)?$~iD', $path)
        || array_intersect(explode('/', $path), ['.', '..'])
        || preg_match('~^/(?:preview|api|_astro|404|wp-admin|wp-json|wp-content|wp-includes)(?:/|$)~i', $path)
        || preg_match('~^/wp-[^/]*\.php(?:/|$)~i', $path)
        || in_array($path, bdk_reserved_asset_paths(), true)) {
        return new WP_Error('bdk_redirects', 'Invalid redirects path: ' . $value, ['status' => 400]);
    }
    return $path;
}

function bdk_validate_site_redirects($data) {
    if (!isset($data['redirects']) || $data['redirects'] === []) { return $data; }
    $canonical = array_fill_keys(array_merge(bdk_redirect_public_paths(), bdk_utility_paths()), true);
    $reserved = array_fill_keys(bdk_reserved_alias_paths(), true);
    $aliases = bdk_concept_a_routes()['aliases'];
    $root_blog_paths = array_fill_keys(array_values(bdk_concept_a_routes()['blogPaths']), true);
    $fixed = bdk_fixed_routes('current');
    $content_targets = $root_blog_paths;
    if (isset($fixed['ibm-power-solutions'])) {
        $content_targets[$fixed['ibm-power-solutions']] = true;
    }
    $redirects = [];
    foreach ($data['redirects'] as $line) {
        $parts = explode('->', $line);
        if (count($parts) !== 2) { return new WP_Error('bdk_redirects', 'Invalid redirects pair: ' . $line, ['status' => 400]); }
        $source = bdk_redirect_path($parts[0]);
        $target = bdk_redirect_path($parts[1]);
        if (is_wp_error($source)) { return $source; }
        if (is_wp_error($target)) { return $target; }
        if ($source === $target) { return new WP_Error('bdk_redirects', 'Self redirect: ' . $source, ['status' => 400]); }
        if (isset($redirects[$source])) { return new WP_Error('bdk_redirects', 'Duplicate redirects source: ' . $source, ['status' => 400]); }
        if (isset($canonical[$source]) || isset($root_blog_paths[$source])) { return new WP_Error('bdk_redirects', 'Redirects source is a public path: ' . $source, ['status' => 400]); }
        if (isset($reserved[$source])) { return new WP_Error('bdk_redirects', 'Redirects source is a reserved alias: ' . $source, ['status' => 400]); }
        $redirects[$source] = $target;
    }
    foreach ($redirects as $source => $unused) {
        $seen = [];
        $target = $source;
        while (isset($redirects[$target])) {
            if (isset($seen[$target])) { return new WP_Error('bdk_redirects', 'Redirects loop: ' . $source, ['status' => 400]); }
            $seen[$target] = true;
            $target = $redirects[$target];
        }
        $alias_target = $aliases[$target] ?? null;
        $reserved_target = isset($reserved[$target]) && (!isset($content_targets[$alias_target]) || isset($canonical[$alias_target]));
        if (!isset($canonical[$target]) && !$reserved_target) { return new WP_Error('bdk_redirects', 'Redirects target is not a public path: ' . $target, ['status' => 400]); }
    }
    return $data;
}

// Check the effective object without coercing or rewriting untouched values.
function bdk_complete_fields($data, $fields) {
    foreach ($fields as $key => $field) {
        if (!array_key_exists($key, $data)) {
            if (array_key_exists('default', $field)) { $data[$key] = $field['default']; }
            elseif (!empty($field['optional'])) { continue; }
            else { return new WP_Error('bdk_required', 'Missing copy field: ' . $key, ['status' => 400]); }
        }
        $value = $data[$key];
        if (!empty($field['nonEmpty']) && is_string($value) && trim($value) === '') {
            return new WP_Error('bdk_required', 'Required field: ' . $field['label'], ['status' => 400]);
        }
        switch ($field['type']) {
            case 'group':
                if (!is_array($value)) { return new WP_Error('bdk_shape', 'Expected an object: ' . $key, ['status' => 400]); }
                $value = bdk_complete_fields($value, $field['fields']);
                if (is_wp_error($value)) { return $value; }
                if ($value === [] && !empty($field['optional']) && ($field['ref'] ?? '') === 'seo') {
                    unset($data[$key]);
                } else {
                    $data[$key] = $value;
                }
                break;
            case 'list':
                if (!is_array($value)) { return new WP_Error('bdk_shape', 'Expected a list: ' . $key, ['status' => 400]); }
                $items = [];
                foreach (bdk_list_items($value, $field) as $index => $item) {
                    if (!is_array($item)) { return new WP_Error('bdk_shape', 'Expected an object in ' . $key . '[' . $index . ']', ['status' => 400]); }
                    $completed = bdk_complete_fields($item, $field['fields']);
                    if (is_wp_error($completed)) { return $completed; }
                    $items[] = $completed;
                }
                $data[$key] = $items;
                break;
            case 'number': $valid = (is_int($value) || is_float($value)) && is_finite($value); break;
            case 'boolean': $valid = is_bool($value); break;
            case 'strings': $valid = is_array($value) && array_values($value) === $value && count(array_filter($value, 'is_string')) === count($value); break;
            case 'select': $valid = is_string($value) && in_array($value, $field['choices'], true); break;
            case 'date': $valid = is_string($value) && strtotime($value) !== false; break;
            default: $valid = is_string($value);
        }
        if (!in_array($field['type'], ['group', 'list'], true) && !$valid) { return new WP_Error('bdk_value', 'Invalid copy field: ' . $key, ['status' => 400]); }
    }
    return $fields === (bdk_definitions()['settings:site']['fields'] ?? null) ? bdk_validate_site_redirects($data) : $data;
}

function bdk_richtext_html($html) {
    $allowed = [
        'a' => ['href' => true, 'title' => true, 'target' => true, 'rel' => true],
        'strong' => [], 'b' => [], 'em' => [], 'i' => [], 'br' => [],
        'p' => [], 'ul' => [], 'ol' => [], 'li' => [],
    ];
    // Reject bad schemes before KSES can turn them into relative paths.
    $processor = new WP_HTML_Tag_Processor($html);
    while ($processor->next_tag('a')) {
        $href = $processor->get_attribute('href');
        if (!is_string($href) || !bdk_safe_url($href)) { $processor->remove_attribute('href'); }
    }
    $filtered = wp_kses($processor->get_updated_html(), $allowed, ['https', 'http', 'mailto', 'tel']);
    $processor = new WP_HTML_Tag_Processor($filtered);
    while ($processor->next_tag('a')) {
        $href = $processor->get_attribute('href');
        $href = is_string($href) && bdk_safe_url($href) ? bdk_public_body_link($href) : '';
        $valid = $href !== '' && bdk_safe_url($href) && !preg_match('~[\s<>"\']|%0[ad]~i', $href);
        if ($valid) { $processor->set_attribute('href', $href); }
        else { $processor->remove_attribute('href'); }
        if ($valid && $processor->get_attribute('target') === '_blank') {
            $processor->set_attribute('rel', 'noopener noreferrer');
        } else {
            $processor->remove_attribute('target');
            $processor->remove_attribute('rel');
        }
    }
    return $processor->get_updated_html();
}

function bdk_validate_fields($input, $fields, $previous = []) {
    if (!is_array($input)) { return new WP_Error('bdk_shape', 'Copy must be an object.', ['status' => 400]); }
    foreach ($input as $key => $value) {
        if (!isset($fields[$key])) { return new WP_Error('bdk_field', 'Unknown copy field: ' . $key, ['status' => 400]); }
        $field = $fields[$key];
        if (!empty($field['locked']) && !current_user_can('manage_options') && (!array_key_exists($key, $previous) || $value !== $previous[$key])) {
            return new WP_Error('bdk_locked', 'This field is developer-owned: ' . $key, ['status' => 403]);
        }
        $type = $field['type'];
        if ($type === 'group') {
            $value = bdk_validate_fields($value, $field['fields'], is_array($previous[$key] ?? null) ? $previous[$key] : []);
            if (is_wp_error($value)) { return $value; }
        } elseif ($type === 'list') {
            if (!is_array($value) || ($value !== [] && array_values($value) !== $value)) {
                return new WP_Error('bdk_list', 'Expected a list: ' . $key, ['status' => 400]);
            }
            $items = [];
            foreach ($value as $index => $item) {
                if (!is_array($item)) { return new WP_Error('bdk_list', 'Expected an object in ' . $key . '[' . $index . ']', ['status' => 400]); }
                $validated = bdk_validate_fields($item, $field['fields'], []);
                if (is_wp_error($validated)) { return $validated; }
                $items[] = $validated;
            }
            $value = $items;
        } elseif ($type === 'number') {
            if ($value === '' && !empty($field['optional'])) {
                unset($previous[$key]);
                continue;
            }
            if (!is_int($value) && !is_float($value)) { return new WP_Error('bdk_number', 'Expected a number: ' . $key, ['status' => 400]); }
            if ($key === 'rating' && ($value < 1 || $value > 5 || (int) $value != $value)) {
                return new WP_Error('bdk_rating', 'Star rating must be a whole number from 1 to 5.', ['status' => 400]);
            }
        } elseif ($type === 'boolean') {
            if (!is_bool($value)) { return new WP_Error('bdk_boolean', 'Expected a boolean: ' . $key, ['status' => 400]); }
        } elseif ($type === 'strings') {
            if (!is_array($value) || array_values($value) !== $value || count(array_filter($value, 'is_string')) !== count($value)) { return new WP_Error('bdk_strings', 'Expected a list of strings: ' . $key, ['status' => 400]); }
            if ($key !== 'redirects' || $fields !== (bdk_definitions()['settings:site']['fields'] ?? null)) { $value = array_map('sanitize_text_field', $value); }
        } else {
            if (!is_string($value)) { return new WP_Error('bdk_string', 'Expected text: ' . $key, ['status' => 400]); }
            if ($type === 'select' && !in_array($value, $field['choices'], true)) { return new WP_Error('bdk_choice', 'Invalid choice: ' . $key, ['status' => 400]); }
            if ($type === 'richtext') {
                $value = bdk_richtext_html($value);
            } elseif (in_array($type, ['url', 'media'], true)) {
                if (!bdk_safe_url($value)) { return new WP_Error('bdk_url', 'Use an HTTP(S) URL or a site-relative path: ' . $key, ['status' => 400]); }
                // Give bare anchors a relative prefix so WordPress won't interpret fragment colons as schemes.
                $anchor = str_starts_with($value, '#');
                $clean = sanitize_url(($anchor ? '/' : '') . wp_check_invalid_utf8($value), ['http', 'https', 'mailto', 'tel']);
                $clean = $anchor ? substr($clean, 1) : $clean;
                // WordPress skips encoded CRLF removal for mailto; keep the existing editorial protection.
                if (stripos($clean, 'mailto:') === 0) {
                    do { $clean = str_ireplace(['%0d', '%0a'], '', $clean, $removed); } while ($removed);
                }
                // Sanitizing can assemble a network path; never substitute a blank for a nonblank URL.
                if (($value !== '' && $clean === '') || !bdk_safe_url($clean)) { return new WP_Error('bdk_url', 'Use an HTTP(S) URL or a site-relative path: ' . $key, ['status' => 400]); }
                $value = $clean;
            } else {
                if ($type === 'date' && strtotime($value) === false) { return new WP_Error('bdk_date', 'Invalid date: ' . $key, ['status' => 400]); }
                $value = $type === 'textarea' ? sanitize_textarea_field($value) : sanitize_text_field($value);
            }
        }
        $previous[$key] = $value;
    }
    return bdk_complete_fields($previous, $fields);
}

function bdk_effective_copy($input, $post) {
    $definition = bdk_definition($post);
    if (!$definition) { return new WP_Error('bdk_definition', 'No fixed definition for this record.', ['status' => 400]); }
    $previous = bdk_fixed_copy($post) && ($post->post_status === 'publish' || get_post_status($post->ID) === 'publish') ? bdk_working_copy($post)['data'] : get_post_meta($post->ID, '_bdk_data', true);
    if (!is_array($previous)) { $previous = []; }
    // Trusted developer defaults, never a marketer ownership bypass or an overwrite.
    if (!metadata_exists('post', $post->ID, '_bdk_data')) {
        foreach ($definition['creationDefaults'] ?? [] as $key => $value) {
            if (!array_key_exists($key, $previous) && !array_key_exists($key, $input)) { $previous[$key] = $value; }
        }
    }
    if ($post->post_type === 'post') {
        $previous['title'] = $post->post_title;
        $previous['pubDate'] = get_post_time('c', true, $post) ?: get_post_time('c', false, $post);
        // get_post_time cannot resolve a not-yet-inserted WP_Post (ID 0).
        if (!$post->ID) {
            $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $post->post_date_gmt, new DateTimeZone('UTC'));
            $previous['pubDate'] = $date ? $date->format('c') : false;
        }
        $previous['draft'] = $post->post_status !== 'publish';
    }
    $data = bdk_validate_fields($input, $definition['fields'], $previous);
    if (is_wp_error($data)) { return $data; }
    if ($post->post_type === 'post') {
        foreach (['title', 'pubDate', 'draft'] as $key) { $data[$key] = $previous[$key]; }
    }
    return bdk_complete_fields($data, $definition['fields']);
}

function bdk_update_copy($input, $post) {
    if (!current_user_can('edit_post', $post->ID)) { return new WP_Error('bdk_forbidden', 'Cannot edit this record.', ['status' => 403]); }
    $definition = bdk_definition($post);
    if (!$definition) { return new WP_Error('bdk_definition', 'No fixed definition for this record.', ['status' => 400]); }
    if (!is_array($input)) { return new WP_Error('bdk_shape', 'Copy must be an object.', ['status' => 400]); }
    return bdk_with_copy_lock($post->ID, function () use ($input, $post) {
        $post = get_post($post->ID);
        $data = bdk_effective_copy($input, $post);
        if (is_wp_error($data)) { return $data; }
        if (bdk_fixed_copy($post) && $post->post_status === 'publish') { return bdk_save_working_copy($input, $post); }
        if ($post->post_type === 'post') {
            // Gutenberg also submits the classic meta box after its REST save.
            if (isset($_GET['meta-box-loader']) && $data === get_post_meta($post->ID, '_bdk_data', true)) { return true; }
            foreach (['category' => 'category', 'tags' => 'post_tag'] as $key => $taxonomy) {
                if (array_key_exists($key, $input)) {
                    $terms = wp_set_object_terms($post->ID, (array) $data[$key], $taxonomy);
                    if (is_wp_error($terms)) { return $terms; }
                }
            }
        }
        return bdk_commit_copy($post, $data);
    });
}

// Migration candidates never replace a present value, including falsey leaves.
function bdk_merge_missing_fields($current, $defaults, $fields, &$added, $prefix = '') {
    foreach ($defaults as $key => $value) {
        $path = $prefix . $key;
        if (!array_key_exists($key, $current)) {
            $current[$key] = $value;
            $added[] = $path;
        } elseif ($fields[$key]['type'] === 'group' && is_array($current[$key])) {
            $current[$key] = bdk_merge_missing_fields($current[$key], $value, $fields[$key]['fields'], $added, $path . '.');
        }
    }
    return $current;
}

function bdk_add_missing_copy($defaults, $post) {
    if (!current_user_can('manage_options') || !current_user_can('edit_post', $post->ID)) {
        return new WP_Error('bdk_forbidden', 'Missing-field migration requires manage_options.', ['status' => 403]);
    }
    return bdk_with_copy_lock($post->ID, function () use ($defaults, $post) {
        $post = get_post($post->ID);
        $definition = bdk_definition($post);
        if (!$definition) { return new WP_Error('bdk_definition', 'No fixed definition for this record.', ['status' => 400]); }
        $fields = $definition['fields'];
        // Validate every submitted candidate, even when the corresponding key exists.
        $defaults = bdk_validate_fields($defaults, $fields);
        if (is_wp_error($defaults)) { return $defaults; }
        if ($post->post_type === 'post') {
            $defaults = array_replace($defaults, array_intersect_key(bdk_copy_data($post), array_flip(['title', 'pubDate', 'draft'])));
        }
        $stores = ['live' => metadata_exists('post', $post->ID, '_bdk_data') ? get_post_meta($post->ID, '_bdk_data', true) : []];
        foreach (['working' => '_bdk_working_copy', 'scheduled' => '_bdk_scheduled_copy'] as $name => $key) {
            if (metadata_exists('post', $post->ID, $key)) { $stores[$name] = get_post_meta($post->ID, $key, true); }
        }
        $additions = [];
        $merged = [];
        foreach ($stores as $name => $store) {
            $current = $name === 'live' ? $store : ($store['data'] ?? null);
            if (!is_array($current)) { return new WP_Error('bdk_shape', 'Stored copy must be an object: ' . $name, ['status' => 400]); }
            $additions[$name] = [];
            $data = bdk_merge_missing_fields($current, $defaults, $fields, $additions[$name]);
            // Native blog identity is canonical for validation, not migration input.
            $effective = $post->post_type === 'post' ? array_merge($data, array_intersect_key(bdk_copy_data($post), array_flip(['title', 'pubDate', 'draft']))) : $data;
            $valid = bdk_complete_fields($effective, $fields);
            if (is_wp_error($valid)) { return $valid; }
            $merged[$name] = $name === 'live' ? $data : array_replace($store, ['data' => $data]);
        }
        // All stores have passed validation before the first write. No slot is created.
        if ($merged['live'] !== $stores['live']) {
            $result = bdk_commit_copy($post, $merged['live']);
            if (is_wp_error($result)) { return $result; }
        }
        foreach (['working' => '_bdk_working_copy', 'scheduled' => '_bdk_scheduled_copy'] as $name => $key) {
            if (isset($merged[$name]) && $merged[$name] !== $stores[$name]) { update_post_meta($post->ID, $key, wp_slash($merged[$name])); }
        }
        return $additions;
    });
}

// Use the existing native record endpoint and Application Password permissions.
// Bypass core's native insert for this meta-only operation: even an identical
// wp_update_post fires publication hooks, defeating migration idempotence.
add_filter('rest_dispatch_request', function ($response, $request, $route, $handler) {
    if ($response !== null || !$request->has_param('bdk_missing_fields')) { return $response; }
    $callback = $handler['callback'];
    if (!is_array($callback) || !($callback[0] instanceof WP_REST_Posts_Controller) || $callback[1] !== 'update_item') {
        return new WP_Error('bdk_target', 'Missing-field migration requires an existing native record update.', ['status' => 400]);
    }
    if (array_diff(array_keys($request->get_params()), ['id', 'context', 'bdk_missing_fields'])) {
        return new WP_Error('bdk_migration', 'Missing-field migration cannot include native record changes or bdk_data.', ['status' => 400]);
    }
    $permission = $callback[0]->update_item_permissions_check($request);
    if (is_wp_error($permission)) { return $permission; }
    if (!$permission) { return new WP_Error('bdk_forbidden', 'Cannot edit this record.', ['status' => 403]); }
    $result = bdk_add_missing_copy($request['bdk_missing_fields'], get_post((int) $request['id']));
    if (is_wp_error($result)) { return $result; }
    $response = $callback[0]->get_item($request);
    if (is_wp_error($response)) { return $response; }
    $data = $response->get_data();
    $data['bdk_missing_fields'] = $result;
    $response->set_data($data);
    return $response;
}, 10, 4);

add_action('rest_api_init', function () {
    $types = ['post', 'service', 'location', 'testimonial', 'partner', 'pseo_service', 'pseo_industry', 'bdk_page', 'bdk_settings'];
    register_rest_field($types, 'bdk_missing_fields', [
        'update_callback' => 'bdk_add_missing_copy',
        'schema' => ['description' => 'Administrator-only additive migration candidates; cannot accompany native changes.', 'type' => 'object', 'context' => ['edit']],
    ]);
    register_rest_field($types, 'bdk_data', [
        'get_callback' => function ($object) { return bdk_copy_data(get_post($object['id'])); },
        'update_callback' => 'bdk_update_copy',
        'schema' => ['description' => 'Fixed, labeled editorial fields. Partial updates preserve other fields.', 'type' => 'object', 'context' => ['view', 'edit']],
    ]);
    register_rest_field($types, 'bdk_original_markdown', [
        'get_callback' => function ($object) { return get_post_meta($object['id'], '_bdk_original_markdown', true); },
        'update_callback' => function ($value, $post) {
            if (!current_user_can('manage_options') || !is_string($value)) { return new WP_Error('bdk_forbidden', 'Migration-only source archive.', ['status' => 403]); }
            update_post_meta($post->ID, '_bdk_original_markdown', wp_slash($value));
            return true;
        },
        'schema' => ['type' => 'string', 'context' => ['view', 'edit']],
    ]);
    register_rest_route('bdk/v1', '/editorial', [
        'methods' => 'GET', 'permission_callback' => function () { return current_user_can('edit_posts'); },
        'callback' => function () { return bdk_definitions(); },
    ]);
});

// REST additional fields are saved after core inserts: reject bad copy before that insert.
foreach (['post', 'service', 'location', 'testimonial', 'partner', 'pseo_service', 'pseo_industry', 'bdk_page', 'bdk_settings'] as $type) {
    add_filter('rest_pre_insert_' . $type, function ($prepared, $request) use ($type) {
        unset($GLOBALS['bdk_preinsert_copy']);
        if (is_wp_error($prepared)) { return $prepared; }
        // The autosaves controller reuses this filter but never runs the post
        // additional-field updater. Leave final parent validation to wp_insert_post_data.
        if ($type === 'post' && preg_match('~/autosaves/?$~D', $request->get_route())) { return $prepared; }
        $old = $request['id'] ? get_post((int) $request['id']) : null;
        $post = new WP_Post((object) array_merge($old ? $old->to_array() : ['ID' => 0, 'post_type' => $type, 'post_title' => '', 'post_name' => '', 'post_status' => 'draft', 'post_date' => current_time('mysql'), 'post_date_gmt' => current_time('mysql', true)], (array) $prepared));
        // Validate the identity core will actually retain, not a proposed locked slug.
        $post = new WP_Post((object) bdk_preserve_identity($post->to_array(), ['ID' => $post->ID]));
        // Core fills omitted dates during insertion, after this REST filter.
        if (!$post->post_date || $post->post_date === '0000-00-00 00:00:00') { $post->post_date = current_time('mysql'); }
        if (!$post->post_date_gmt || $post->post_date_gmt === '0000-00-00 00:00:00') { $post->post_date_gmt = get_gmt_from_date($post->post_date); }
        if (!bdk_definition($post)) {
            if ($old && bdk_definition($old)) { return new WP_Error('bdk_definition', 'No fixed definition for this record.', ['status' => 400]); }
            return $prepared;
        }
        // Native draft saves may precede the blog meta box. Do not synthesize
        // _bdk_data or mark the insert validated. All publication paths still
        // require complete incoming or stored copy, including status-only updates.
        if ($type === 'post' && !$request->has_param('bdk_data')
            && in_array($post->post_status, ['auto-draft', 'draft', 'pending'], true)) {
            return $prepared;
        }
        $input = $request->has_param('bdk_data') ? $request['bdk_data'] : [];
        if (!is_array($input)) { return new WP_Error('bdk_shape', 'Copy must be an object.', ['status' => 400]); }
        $result = bdk_effective_copy($input, $post);
        if (is_wp_error($result)) { return $result; }
        $GLOBALS['bdk_preinsert_copy'] = ['id' => (int) $post->ID, 'type' => $type];
        return $prepared;
    }, 10, 2);
}

add_filter('rest_request_after_callbacks', function ($response) {
    unset($GLOBALS['bdk_preinsert_copy']);
    return $response;
});

// Classic form errors abort before core changes content/status; non-form publication
// also requires valid stored copy. Auto-drafts remain available for initial editing.
add_filter('wp_insert_post_data', function ($data, $postarr) {
    if (in_array($data['post_status'], ['auto-draft', 'trash', 'inherit'], true)) { return $data; }
    $post = new WP_Post((object) array_merge($data, ['ID' => (int) ($postarr['ID'] ?? 0)]));
    $definition = bdk_definition($post);
    if (!$definition) { return $data; }
    $pending = $GLOBALS['bdk_preinsert_copy'] ?? null;
    if ($pending && $pending['id'] === $post->ID && $pending['type'] === $post->post_type) {
        unset($GLOBALS['bdk_preinsert_copy']);
        return $data; // The REST error-returning preflight already checked this payload.
    }
    $form = isset($_POST['bdk_copy_nonce']) && wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['bdk_copy_nonce'])), 'bdk_copy');
    if (!$form && !in_array($post->post_status, ['publish', 'future', 'private'], true)) { return $data; }
    $input = $form ? bdk_form_values(wp_unslash($_POST['bdk_copy'] ?? []), $definition['fields']) : [];
    if (is_wp_error($input)) { wp_die(esc_html($input->get_error_message()), '', ['response' => 400]); }
    $result = bdk_effective_copy($input, $post);
    if (is_wp_error($result)) { wp_die($result); }
    return $data;
}, 20, 2);

// Avoid two competing category/tag/summary editors; labeled fields are canonical.
add_filter('register_taxonomy_args', function ($args, $taxonomy) {
    if (in_array($taxonomy, ['category', 'post_tag'], true)) { $args['show_ui'] = false; }
    return $args;
}, 10, 2);
add_action('init', function () { remove_post_type_support('post', 'excerpt'); }, 20);

// Remember publication across unpublishing, without reserving a new draft's slug.
add_action('transition_post_status', function ($new_status, $old_status, $post) {
    if ($post->post_type === 'post' && (in_array($old_status, ['publish', 'future', 'private'], true) || in_array($new_status, ['publish', 'future', 'private'], true))) {
        update_post_meta($post->ID, '_bdk_published_identity', 1);
    }
}, 10, 3);

// Marketers edit fixed records, not route/layout identities.
function bdk_preserve_identity($data, $postarr) {
    if (!empty($postarr['ID'])) {
        $fixed = get_post($postarr['ID']);
        if (bdk_fixed_copy($fixed) && $fixed->post_status === 'publish' && in_array($data['post_status'], ['draft', 'pending', 'future'], true)) { $data['post_status'] = 'publish'; }
    }
    if (!current_user_can('manage_options') && !empty($postarr['ID'])) {
        $old = get_post($postarr['ID']);
        if ($old && bdk_definition($old)) {
            if ($old->post_type !== 'post') { $data['post_name'] = $old->post_name; }
            elseif ($old->post_name && $old->post_status !== 'trash' && $data['post_status'] !== 'trash' && (in_array($old->post_status, ['publish', 'future', 'private'], true) || get_post_meta($old->ID, '_bdk_published_identity', true))) {
                // This filter runs after core uniqueness: check the retained slug too.
                $data['post_name'] = wp_unique_post_slug($old->post_name, $old->ID, $data['post_status'], $old->post_type, $data['post_parent']);
            }
        }
    }
    return $data;
}
add_filter('wp_insert_post_data', 'bdk_preserve_identity', 10, 2);
add_filter('map_meta_cap', function ($caps, $cap, $user_id, $args) {
    if ($cap === 'delete_post' && !empty($args[0])) {
        $post = get_post($args[0]);
        if ($post && in_array($post->post_type, ['bdk_page', 'bdk_settings'], true) && !user_can($user_id, 'manage_options')) { return ['do_not_allow']; }
    }
    return $caps;
}, 10, 4);

add_filter('allowed_block_types_all', function ($allowed, $context) {
    if (isset($context->post) && $context->post->post_type === 'post') {
        $blocks = ['core/paragraph', 'core/heading', 'core/list', 'core/list-item', 'core/quote', 'core/image', 'core/code', 'core/separator', 'core/embed', 'core/buttons', 'core/button'];
        if ($context instanceof WP_Block_Editor_Context && $context->name === 'core/edit-post'
            && $context->post instanceof WP_Post && $context->post->ID > 0
            && bdk_article_markup_slug(get_post($context->post->ID)) !== null) {
            $blocks[] = 'core/table';
        }
        return $blocks;
    }
    return $allowed;
}, 10, 2);

function bdk_article_markup_slug($post, $target = 'current') {
    if ($target !== 'current' || !($post instanceof WP_Post) || $post->ID <= 0 || $post->post_type !== 'post'
        || !isset(bdk_concept_a_routes()['blogPaths'][$post->post_name])
        || !is_array(get_post_meta($post->ID, '_bdk_data', true))) { return null; }
    return $post->post_name;
}

function bdk_article_heading_ids($slug) {
    // Reviewed public source fragments only; _bdk_data is not import provenance.
    $ids = [
        'how-to-successfully-manage-an-erp-upgrade-or-implementation' => [ // Source 2322.
            'implementing-or-upgrading-your-erp-system-is-a-big-decision-for-any-business-and-offers-several-important-advantages-',
            'not-all-data-is-good-data',
            'consider-data-entry-and-it-s-impact-on-your-organization',
            'as-you-re-evaluating-how-data-will-be-entered-into-your-erp-system-there-are-some-key-things-to-consider-',
            'simplify-before-you-scale',
            'when-reviewing-your-processes-there-are-a-few-critical-areas-to-consider-',
            'implement-your-new-erp-system',
        ],
        'case-study-improving-inventory-visibility-through-a-mobile-erp-interface' => [ // Source 2335.
            'the-challenge-provide-real-time-inventory-visibility-in-the-client-s-erp-system',
            'the-solution-development-of-a-user-friendly-mobile-erp-interface',
        ],
        'ransomware-101-what-you-need-to-protect-your-business' => [ // Source 2341.
            'prime-targets-for-ransomware-attacks',
            'how-ransomware-gets-in-your-network',
            'what-to-do-if-your-business-is-a-victim-of-ransomware',
            'we-can-help',
        ],
    ];
    return $ids[$slug] ?? [];
}

function bdk_video_embed_iframe($tag_html) {
    $processor = new WP_HTML_Tag_Processor($tag_html);
    if (!$processor->next_tag('iframe')) { return ''; }
    $src = trim((string) ($processor->get_attribute('src') ?? ''));
    if (preg_match('~^https://player\.vimeo\.com/video/([0-9]+)(?:\?h=([a-z0-9]+))?$~iD', $src, $matches)) {
        $provider = 'Vimeo';
        $embed_url = 'https://player.vimeo.com/video/' . $matches[1] . '?'
            . (isset($matches[2]) ? 'h=' . $matches[2] . '&' : '') . 'dnt=1';
    } elseif (preg_match('~^https://(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com)/embed/([A-Za-z0-9_-]{11})(?:\?([^#]*))?$~i', $src, $matches)) {
        $provider = 'YouTube';
        $embed_url = 'https://www.youtube-nocookie.com/embed/' . $matches[1];
        if (!empty($matches[2])) {
            parse_str($matches[2], $query);
            if (isset($query['start']) && is_string($query['start']) && preg_match('/^\d+$/', $query['start'])) {
                $embed_url .= '?start=' . $query['start'];
            }
        }
    } else {
        return '';
    }
    $title = trim((string) ($processor->get_attribute('title') ?? ''));
    if ($title === '') { $title = 'Embedded ' . $provider . ' video'; }
    return '<iframe src="' . esc_url($embed_url) . '" title="' . esc_attr($title) . '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>';
}

// KSES filters attributes and protocols. Retain only Gutenberg button wrappers,
// dropping both tags of unrelated divs without losing their contents.
function bdk_prose_button_wrappers($html) {
    if (stripos($html, '<div') === false && stripos($html, '</div') === false) { return $html; }
    $wrappers = ['wp-block-buttons', 'wp-block-button'];
    $allowed = array_merge($wrappers, [
        'is-style-outline', 'is-style-fill', 'is-layout-flex',
        'is-content-justification-center', 'is-content-justification-right', 'is-content-justification-left',
    ]);
    $stack = [];
    $parts = wp_html_split($html);
    foreach ($parts as $index => $part) {
        if (preg_match('~^</div\s*>$~i', $part)) {
            $parts[$index] = array_pop($stack) ? '</div>' : '';
        } elseif (preg_match('~^<div[\s/>]~i', $part)) {
            $tag = new WP_HTML_Tag_Processor($part);
            $classes = $tag->next_tag('div') ? array_intersect($allowed, iterator_to_array($tag->class_list())) : [];
            $keep = (bool) array_intersect($wrappers, $classes);
            $stack[] = $keep;
            $parts[$index] = $keep ? '<div class="' . implode(' ', $classes) . '">' : '';
        }
    }
    return implode('', $parts) . str_repeat('</div>', count(array_filter($stack)));
}

function bdk_prose_html($html, $article_slug = null) {
    $protocols = ['http', 'https', 'mailto', 'tel'];
    $processor = new WP_HTML_Tag_Processor($html);
    while ($processor->next_tag('a')) {
        $href = $processor->get_attribute('href');
        if (!is_string($href)) { continue; }
        $href = trim($href);
        // Drop the whole unsafe link destination instead of retaining a relative suffix.
        if (!bdk_safe_url($href) || strcasecmp(wp_kses_bad_protocol($href, $protocols), $href) !== 0) {
            $processor->remove_attribute('href');
            continue;
        }
        $processor->set_attribute('href', bdk_public_body_link($href));
    }
    $heading_ids = $article_slug === null ? [] : array_fill_keys(bdk_article_heading_ids($article_slug), true);
    $heading = $heading_ids ? ['id' => true] : [];
    $allowed = [
        'p' => [], 'br' => [], 'h2' => $heading, 'h3' => $heading, 'h4' => $heading, 'h5' => $heading, 'h6' => $heading,
        'strong' => [], 'em' => [], 'ul' => [], 'ol' => ['start' => true], 'li' => [],
        'blockquote' => [], 'code' => [], 'pre' => [], 'hr' => [],
        'div' => ['class' => true],
        'a' => ['href' => true, 'title' => true, 'class' => true, 'target' => ['values' => ['_blank']]],
        'figure' => [], 'figcaption' => [], 'img' => ['src' => true, 'alt' => true, 'width' => true, 'height' => true, 'loading' => true],
        'iframe' => ['src' => true, 'title' => true],
    ];
    if ($article_slug !== null) {
        $allowed += ['table' => [], 'thead' => [], 'tbody' => [], 'tr' => [], 'td' => [],
            'th' => ['scope' => ['values' => ['col']]], 'sup' => [], 'u' => []];
    }
    $html = wp_kses($processor->get_updated_html(), $allowed, $protocols);
    $html = preg_replace_callback(
        '~<iframe\b[^>]*>(?:.*?</iframe>)?~is',
        static function ($matches) { return bdk_video_embed_iframe($matches[0]); },
        $html
    );
    $processor = new WP_HTML_Tag_Processor(bdk_prose_button_wrappers($html));
    while ($processor->next_tag()) {
        if ($processor->get_tag() === 'A') {
            $classes = array_intersect(['wp-block-button__link', 'wp-element-button'], iterator_to_array($processor->class_list()));
            if ($classes) { $processor->set_attribute('class', implode(' ', $classes)); }
            else { $processor->remove_attribute('class'); }
            if ($processor->get_attribute('target') === '_blank') {
                $processor->set_attribute('rel', 'noopener noreferrer');
            } else {
                $processor->remove_attribute('target');
            }
            continue;
        }
        // Keep the first occurrence of each exact source fragment for this article only.
        if (!in_array($processor->get_tag(), ['H2', 'H3', 'H4', 'H5', 'H6'], true)) { continue; }
        $id = $processor->get_attribute('id');
        if ($id === null) { continue; }
        $processor->remove_attribute('id');
        if (is_string($id) && isset($heading_ids[$id])) {
            $processor->set_attribute('id', $id);
            unset($heading_ids[$id]);
        }
    }
    return $processor->get_updated_html();
}
add_filter('rest_prepare_post', function ($response, $post) {
    $data = $response->get_data();
    if (isset($data['content']['rendered'])) {
        $data['content']['rendered'] = bdk_prose_html($data['content']['rendered'], bdk_article_markup_slug($post));
    }
    $response->set_data($data);
    return $response;
}, 10, 2);

require_once __DIR__ . '/editor-ui.php';

add_filter('rest_post_collection_params', function ($params) {
    $params['bdk_managed'] = ['type' => 'boolean', 'default' => false, 'description' => 'Only structured BDK editorial posts.'];
    return $params;
});
add_filter('rest_post_query', function ($args, $request) {
    if ($request->get_param('bdk_managed')) { $args['meta_query'] = [['key' => '_bdk_data', 'compare' => 'EXISTS']]; }
    return $args;
}, 10, 2);
