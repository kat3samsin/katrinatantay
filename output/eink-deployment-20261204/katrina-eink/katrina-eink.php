<?php
/**
 * Plugin Name: Katrina E-ink Portfolio
 * Description: Page templates for the illustrated portfolio and library.
 * Version: 1.0.9
 * Requires at least: 6.6
 * Requires PHP: 8.0
 */
namespace Katrina\EinkPortfolio;

defined( 'ABSPATH' ) || exit;

const TEMPLATES = array(
	'katrina-eink-home.php'    => 'Katrina E-ink Portfolio',
	'katrina-eink-library.php' => 'Katrina E-ink Library',
);

add_filter( 'theme_page_templates', function ( $templates ) {
	return array_merge( $templates, TEMPLATES );
} );

add_filter( 'template_include', function ( $template ) {
	if ( ! is_page() || is_feed() || is_embed() || is_trackback() ) {
		return $template;
	}
	$selected = get_page_template_slug( get_queried_object_id() );
	return isset( TEMPLATES[ $selected ] ) ? __DIR__ . '/render.php' : $template;
}, 100 );
