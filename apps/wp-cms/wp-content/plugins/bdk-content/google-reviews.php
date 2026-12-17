<?php
if (!defined('ABSPATH')) { exit; }

function bdk_google_reviews_config() {
    $key = trim((string) getenv('BDK_GOOGLE_PLACES_API_KEY'));
    $place = trim((string) getenv('BDK_GOOGLE_PLACE_ID'));
    $minimum = trim((string) getenv('BDK_GOOGLE_REVIEWS_MIN_RATING'));
    $missing = [];
    if ($key === '') { $missing[] = 'BDK_GOOGLE_PLACES_API_KEY'; }
    if ($place === '') { $missing[] = 'BDK_GOOGLE_PLACE_ID'; }
    if ($missing) { return new WP_Error('google_missing', 'Missing ' . implode(', ', $missing)); }
    if (!preg_match('/^[A-Za-z0-9_-]+$/', $place)) {
        return new WP_Error('google_place', 'BDK_GOOGLE_PLACE_ID contains invalid characters.');
    }
    if ($minimum !== '' && !preg_match('/^[1-5]$/', $minimum)) {
        return new WP_Error('google_rating', 'BDK_GOOGLE_REVIEWS_MIN_RATING must be an integer from 1 to 5.');
    }
    return ['key' => $key, 'place' => $place, 'minimum' => (int) ($minimum ?: 4)];
}

function bdk_google_review_save($review, $place, $minimum, $order) {
    $author = sanitize_text_field($review['authorAttribution']['displayName'] ?? '');
    $date = sanitize_text_field($review['publishTime'] ?? '');
    $quote = sanitize_textarea_field($review['text']['text'] ?? $review['originalText']['text'] ?? '');
    $rating = $review['rating'] ?? null;
    if (!is_numeric($rating) || (int) $rating != $rating || $rating < 1 || $rating > 5) { return false; }
    $rating = (int) $rating;
    $external = sanitize_text_field($review['name'] ?? '');
    if ($external === '') {
        $identity = $review['authorAttribution']['uri'] ?? $author;
        $external = hash('sha256', wp_json_encode([$place['id'], $identity, $date ?: $quote]));
    }
    $posts = get_posts([
        'post_type' => 'testimonial', 'post_status' => ['publish', 'draft', 'pending', 'future', 'private', 'trash'], 'numberposts' => 1,
        'meta_key' => '_bdk_google_review_id', 'meta_value' => $external,
    ]);
    $post = $posts[0] ?? null;
    // Respect manual moderation if a marketer trashed an imported review.
    if ($post && $post->post_status === 'trash') { return false; }
    // Only act on reviews actually returned. Places returns a limited sample.
    if ($rating < $minimum || $quote === '') {
        if ($post && $post->post_status === 'publish') {
            $result = wp_update_post(['ID' => $post->ID, 'post_status' => 'draft'], true);
            if (is_wp_error($result)) { return $result; }
        }
        return false;
    }
    $author = $author ?: 'Google user';
    $url = ($review['googleMapsUri'] ?? '') ?: ($place['googleMapsUri'] ?? '');
    $clean_url = sanitize_url($url, ['https']);
    if (!str_starts_with($clean_url, 'https://')) { $clean_url = ''; }
    $data = [
        'quote' => $quote, 'author' => $author, 'company' => 'Google Review',
        'industry' => $rating . '-Star Review', 'rating' => $rating, 'source' => 'google',
        'sourceUrl' => $clean_url, 'externalId' => $external,
        'publishedAt' => $date, 'order' => $order,
    ];
    // The editorial publication filter requires complete _bdk_data before publishing.
    // Normal status transitions and live meta changes queue deployment in deployment.php.
    if (!$post) {
        $id = wp_insert_post(wp_slash([
            'post_type' => 'testimonial', 'post_status' => 'draft',
            'post_title' => 'Google Review — ' . $author,
            'post_name' => 'google-review-' . hash('sha256', $external),
            'meta_input' => ['_bdk_google_review_id' => $external],
        ]), true);
        if (is_wp_error($id)) { return $id; }
        if (get_post_meta($id, '_bdk_google_review_id', true) !== $external) {
            return new WP_Error('google_identity', 'Could not save the Google review ID.');
        }
    } else {
        $id = $post->ID;
    }
    if (get_post_meta($id, '_bdk_data', true) !== $data) {
        $saved = bdk_commit_copy(get_post($id), $data);
        if (is_wp_error($saved)) { return $saved; }
    }
    if (!$post || $post->post_status !== 'publish') {
        $result = wp_update_post(['ID' => $id, 'post_status' => 'publish'], true);
        if (is_wp_error($result)) { return $result; }
    }
    if (get_post_status($id) !== 'publish') {
        return new WP_Error('google_publish', 'Could not publish a Google review.');
    }
    return true;
}

function bdk_google_reviews_import() {
    $config = bdk_google_reviews_config();
    if (is_wp_error($config)) { return $config; }
    $response = wp_remote_get('https://places.googleapis.com/v1/places/' . rawurlencode($config['place']) . '?languageCode=en', [
        'timeout' => 15, 'redirection' => 0,
        'headers' => [
            'X-Goog-Api-Key' => $config['key'],
            'X-Goog-FieldMask' => 'id,displayName,rating,userRatingCount,googleMapsUri,reviews',
        ],
    ]);
    // Never store or display raw HTTP errors, headers or response bodies.
    if (is_wp_error($response)) { return new WP_Error('google_http', 'Could not reach Google Places.'); }
    $code = (int) wp_remote_retrieve_response_code($response);
    if ($code !== 200) { return new WP_Error('google_http', 'Google Places returned HTTP ' . $code . '.'); }
    $place = json_decode(wp_remote_retrieve_body($response), true);
    if (($place['id'] ?? null) !== $config['place'] || !is_array($place['reviews'] ?? [])) {
        return new WP_Error('google_response', 'Unexpected Google Places response.');
    }
    $count = 0;
    foreach ($place['reviews'] ?? [] as $review) {
        if (!is_array($review)) { continue; }
        $saved = bdk_google_review_save($review, $place, $config['minimum'], $count + 1);
        if (is_wp_error($saved)) { return $saved; }
        if ($saved) { ++$count; }
    }
    if (!$count) { return 0; }
    $seeds = get_posts([
        'post_type' => 'testimonial', 'post_status' => 'publish', 'numberposts' => -1,
        'post_name__in' => ['education-nonprofit', 'financial-services', 'global-logistics', 'national-manufacturing', 'regional-health'],
        'meta_query' => [['key' => '_bdk_google_review_id', 'compare' => 'NOT EXISTS']],
    ]);
    foreach ($seeds as $seed) {
        $result = wp_update_post(['ID' => $seed->ID, 'post_status' => 'draft'], true);
        if (is_wp_error($result)) { return $result; }
    }
    return $count;
}

function bdk_sync_google_reviews() {
    // Serialize cron, CLI and editor runs so they cannot insert duplicate posts.
    global $wpdb;
    $lock = 'bdk_reviews_' . md5(DB_NAME . ':' . $wpdb->prefix);
    if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 0)', $lock)) !== 1) {
        return new WP_Error('google_busy', 'Google Reviews sync is already running.');
    }
    try {
        $result = bdk_google_reviews_import();
        update_option('bdk_google_reviews_status', [
            'at' => time(), 'count' => is_wp_error($result) ? null : $result,
            'error' => is_wp_error($result) ? $result->get_error_message() : '',
        ], false);
        return $result;
    } finally {
        $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
    }
}

add_action('init', function () {
    if (!is_wp_error(bdk_google_reviews_config()) && !wp_next_scheduled('bdk_sync_google_reviews')) {
        wp_schedule_event(time() + 60, 'daily', 'bdk_sync_google_reviews');
    }
});
add_action('bdk_sync_google_reviews', 'bdk_sync_google_reviews');
register_deactivation_hook(__DIR__ . '/bdk-content.php', function () {
    wp_clear_scheduled_hook('bdk_sync_google_reviews');
});

if (defined('WP_CLI') && WP_CLI) {
    WP_CLI::add_command('bdk sync-google-reviews', function () {
        $result = bdk_sync_google_reviews();
        if (is_wp_error($result)) { WP_CLI::error($result->get_error_message()); }
        WP_CLI::success('Google reviews synced: ' . $result);
    });
}

add_action('admin_menu', function () {
    add_submenu_page('edit.php?post_type=bdk_page', 'Google Reviews', 'Google Reviews',
        'edit_others_posts', 'bdk-google-reviews', 'bdk_google_reviews_page');
});

add_action('admin_post_bdk_sync_google_reviews', function () {
    if (!current_user_can('edit_others_posts')) { wp_die('Forbidden', '', ['response' => 403]); }
    check_admin_referer('bdk_sync_google_reviews');
    $result = bdk_sync_google_reviews();
    if (is_wp_error($result) && $result->get_error_code() === 'google_busy') { wp_die(esc_html($result->get_error_message())); }
    wp_safe_redirect(admin_url('edit.php?post_type=bdk_page&page=bdk-google-reviews'));
    exit;
});

function bdk_google_reviews_page() {
    $config = bdk_google_reviews_config();
    $status = get_option('bdk_google_reviews_status', []);
    $published = new WP_Query([
        'post_type' => 'testimonial', 'post_status' => 'publish', 'meta_key' => '_bdk_google_review_id',
        'posts_per_page' => 1, 'fields' => 'ids',
    ]);
    ?>
    <div class="wrap">
        <h1>Google Reviews</h1>
        <p>Configuration: <?php echo esc_html(is_wp_error($config) ? $config->get_error_message() : 'Configured, minimum stars: ' . $config['minimum']); ?></p>
        <p>Last sync: <?php echo esc_html(isset($status['at']) ? wp_date('Y-m-d H:i:s T', $status['at']) : 'Never'); ?></p>
        <p>Reviews synced last run: <?php echo esc_html($status['count'] ?? '—'); ?></p>
        <p>Published Google reviews: <?php echo (int) $published->found_posts; ?></p>
        <p>Last error: <?php echo esc_html(($status['error'] ?? '') ?: 'None'); ?></p>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
            <input type="hidden" name="action" value="bdk_sync_google_reviews">
            <?php wp_nonce_field('bdk_sync_google_reviews'); ?>
            <?php submit_button('Sync Google Reviews Now'); ?>
        </form>
    </div>
    <?php
}
