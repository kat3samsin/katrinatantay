<?php
namespace Katrina\Halloween;

defined( 'ABSPATH' ) || exit;

$selected = get_page_template_slug( get_queried_object_id() );
if ( ! isset( TEMPLATES[ $selected ] ) ) {
	return;
}
$document = file_get_contents( __DIR__ . '/pages/' . substr( $selected, 0, -4 ) . '.html' );
if ( false === $document ) {
	wp_die( 'The Halloween archive could not be loaded.', '', array( 'response' => 500 ) );
}
echo str_replace( '__KATRINA_HALLOWEEN_ASSETS__', esc_url( plugins_url( 'assets', __FILE__ ) ), $document );
