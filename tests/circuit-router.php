<?php
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/circuits.php' || $path === '/circuits' || strpos($path, '/circuits/') === 0 || $path === '/sitemap-circuits.xml') {
    require __DIR__ . '/../public/circuits.php';
    return true;
}
return false;
