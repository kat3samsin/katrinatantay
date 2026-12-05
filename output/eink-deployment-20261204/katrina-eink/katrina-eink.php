<?php
/**
 * Plugin Name: Katrina E-ink Portfolio
 * Description: Page templates for the illustrated portfolio, library, and Halloween archive.
 * Version: 1.0.4
 * Requires at least: 6.6
 * Requires PHP: 8.0
 */
namespace Katrina\EinkPortfolio;

defined( 'ABSPATH' ) || exit;

const TEMPLATES = array(
	'katrina-eink-home.php'      => 'Katrina E-ink Portfolio',
	'katrina-eink-library.php'   => 'Katrina E-ink Library',
	'katrina-eink-halloween.php' => 'Katrina Halloween Archive',
);

add_filter( 'theme_page_templates', function ( $templates ) {
	return array_merge( $templates, TEMPLATES );
} );

// The old seasonal rewrite can resolve the bare archive URL to the front page.
add_action( 'parse_request', function ( $wp ) {
	if ( 'halloween' !== $wp->request ||
		! in_array( $_SERVER['REQUEST_METHOD'] ?? '', array( 'GET', 'HEAD' ), true ) ||
		! empty( $wp->extra_query_vars ) ||
		array_intersect( array_keys( $_GET ), $wp->public_query_vars ) ) {
		return;
	}
	$archive = get_page_by_path( 'halloween', OBJECT, 'page' );
	if ( $archive && 'publish' === $archive->post_status &&
		'katrina-eink-halloween.php' === get_page_template_slug( $archive->ID ) ) {
		$wp->query_vars = array( 'page_id' => $archive->ID );
	}
}, 100 );

add_filter( 'template_include', function ( $template ) {
	if ( ! is_page() || is_feed() || is_embed() || is_trackback() ) {
		return $template;
	}
	$selected = get_page_template_slug( get_queried_object_id() );
	return isset( TEMPLATES[ $selected ] ) ? __DIR__ . '/render.php' : $template;
}, 100 );
