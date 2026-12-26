<?php
declare(strict_types=1);

// Public, read-only catalogue. Never loads Supabase or pilot data.
const KR_ORIGIN = 'https://kartrivals.fr';
function esc($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
function folded(string $value): string {
    // Explicit French transliteration, no optional PHP extensions required.
    return strtolower(strtr($value, [
        'À'=>'a','Á'=>'a','Â'=>'a','Ä'=>'a','à'=>'a','á'=>'a','â'=>'a','ä'=>'a',
        'Ç'=>'c','ç'=>'c','È'=>'e','É'=>'e','Ê'=>'e','Ë'=>'e','è'=>'e','é'=>'e','ê'=>'e','ë'=>'e',
        'Î'=>'i','Ï'=>'i','Ì'=>'i','î'=>'i','ï'=>'i','ì'=>'i','Ô'=>'o','Ö'=>'o','ô'=>'o','ö'=>'o',
        'Ù'=>'u','Û'=>'u','Ü'=>'u','ù'=>'u','û'=>'u','ü'=>'u','Ÿ'=>'y','ÿ'=>'y','Œ'=>'oe','œ'=>'oe','Æ'=>'ae','æ'=>'ae',
        'Ñ'=>'n','ñ'=>'n',
    ]));
}
function slug(string $value): string {
    return trim(preg_replace('/[^a-z0-9]+/', '-', folded($value)), '-');
}
function trackPath(array $track): string {
    return '/circuits/' . slug($track['name'] . ' ' . $track['city']) . '-' . $track['id'];
}
function safeExternal($value): ?string {
    if (!is_string($value) || !filter_var($value, FILTER_VALIDATE_URL)) return null;
    $parts = parse_url($value);
    return in_array(strtolower($parts['scheme'] ?? ''), ['https','http'], true)
        && !empty($parts['host']) && !isset($parts['user']) && !isset($parts['pass']) ? $value : null;
}
function queryValue(string $key): string {
    return isset($_GET[$key]) && is_string($_GET[$key]) ? trim(substr($_GET[$key], 0, 100)) : '';
}
function redirectTo(string $path): void {
    header('Location: ' . $path, true, 301);
    exit;
}
function locationLabel(array $track): string {
    return $track['city'] . ' (' . $track['department'] . ')';
}
function kind(array $track): string { return $track['is_indoor'] ? 'Indoor' : 'Outdoor'; }
function renderTrackLink(array $track): void { ?>
    <a class="kr-track-link" href="<?= esc(trackPath($track)) ?>">
      <span class="kr-track-name"><?= esc($track['name']) ?><small><?= esc(locationLabel($track)) ?></small></span>
      <span class="kr-track-type <?= $track['is_indoor'] ? 'indoor' : 'outdoor' ?>"><?= esc(kind($track)) ?><?php if (!empty($track['length_m'])): ?> · <?= esc($track['length_m']) ?> m<?php endif; ?></span>
      <span class="kr-arrow" aria-hidden="true">→</span>
    </a>
<?php }

$data = json_decode((string)@file_get_contents(__DIR__ . '/data/circuits.json'), true);
$tracks = $data['tracks'] ?? [];
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/circuits', PHP_URL_PATH) ?: '/circuits';
$directory = '/circuits';
$isSitemap = $path === '/sitemap-circuits.xml';
if (!is_array($tracks) || !$tracks) {
    http_response_code(503);
    header('Retry-After: 300');
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'Annuaire momentanément indisponible.';
    exit;
}
if ($isSitemap) {
    header('Content-Type: application/xml; charset=UTF-8');
    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
    echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
    echo '<url><loc>' . KR_ORIGIN . $directory . '</loc></url>' . "\n";
    foreach ($tracks as $t) echo '<url><loc>' . esc(KR_ORIGIN . trackPath($t)) . '</loc></url>' . "\n";
    echo '</urlset>';
    exit;
}
if ($path === '/circuits/' || $path === '/circuits.php') redirectTo($directory);
$track = null;
$isDirectory = $path === $directory;
if (!$isDirectory && preg_match('~^/circuits/(?:[a-z0-9-]+-)?([a-f0-9]{16})/?$~D', $path, $match)) {
    foreach ($tracks as $t) if ($t['id'] === $match[1]) { $track = $t; break; }
    if ($track && $path !== trackPath($track)) redirectTo(trackPath($track));
}
$notFound = !$isDirectory && !$track;
if ($notFound) http_response_code(404);
header('Content-Type: text/html; charset=UTF-8');
$q = queryValue('q');
$region = queryValue('region');
$type = queryValue('type');
if (!in_array($type, ['indoor','outdoor'], true)) $type = '';
$regions = array_values(array_unique(array_column($tracks, 'region')));
usort($regions, function($a,$b){ return strcmp(folded($a), folded($b)); });
if (!in_array($region, $regions, true)) $region = '';
$filtered = $isDirectory && ($q !== '' || $region !== '' || $type !== '');
$canonical = KR_ORIGIN . ($track ? trackPath($track) : $directory);
$title = $track ? $track['name'] . ' à ' . $track['city'] . ' (' . $track['department'] . ') | Kart Rivals' : 'Annuaire des circuits de karting en France | Kart Rivals';
$description = $track
    ? 'Découvrez ' . $track['name'] . ', karting ' . strtolower(kind($track)) . ' à ' . $track['city'] . ' (' . $track['department_name'] . '). ' . (!empty($track['length_m']) ? 'Piste de ' . $track['length_m'] . ' m. ' : '') . 'Adresse, informations pratiques et accès au site du circuit.'
    : 'Trouvez un circuit de karting indoor ou outdoor parmi ' . count($tracks) . ' kartings en France : coordonnées, longueur de piste et informations pratiques.';
if ($notFound) { $title = 'Circuit introuvable | Kart Rivals'; $description = 'Retrouvez un karting dans notre annuaire.'; }
$groups = [];
if ($isDirectory) {
    $words = preg_split('/-+/', slug($q), -1, PREG_SPLIT_NO_EMPTY);
    foreach ($tracks as $t) {
        if ($region && $t['region'] !== $region) continue;
        if ($type && $t['is_indoor'] !== ($type === 'indoor')) continue;
        $haystack = slug(implode(' ', [$t['name'], $t['city'], $t['postal_code'], $t['department'], $t['department_name'], $t['region']]));
        foreach ($words as $word) if (strpos($haystack, $word) === false) continue 2;
        $groups[$t['region']][] = $t;
    }
}
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title><?= esc($title) ?></title>
  <meta name="description" content="<?= esc($description) ?>">
  <?php if ($filtered || $notFound): ?><meta name="robots" content="noindex,follow"><?php endif; ?>
  <?php if (!$notFound): ?><link rel="canonical" href="<?= esc($canonical) ?>"><?php endif; ?>
  <meta property="og:type" content="website"><meta property="og:locale" content="fr_FR">
  <meta property="og:title" content="<?= esc($title) ?>"><meta property="og:description" content="<?= esc($description) ?>">
  <meta property="og:url" content="<?= esc($canonical) ?>"><meta property="og:image" content="<?= KR_ORIGIN ?>/assets/social.jpg">
  <meta name="theme-color" content="#111418"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/style.css?v=20261030"><link rel="stylesheet" href="/assets/circuit-pages.css?v=1">
</head>
<body class="kr-circuit-page">
<a class="skip" href="#main">Aller au contenu</a>
<header class="kr-header"><div class="kr-wrap kr-header-inner">
  <a class="brand" href="/" aria-label="Kart Rivals, accueil"><img src="/favicon.svg" width="38" height="38" alt=""><span>KART <b>RIVALS</b></span></a>
  <nav aria-label="Navigation principale"><a href="/circuits" aria-current="<?= $isDirectory ? 'page' : 'false' ?>">Les circuits</a><a href="/#application">L’application</a><a class="kr-app-link" href="/#telecharger">Télécharger <span aria-hidden="true">↗</span></a></nav>
</div></header>
<main id="main" class="kr-wrap">
  <nav class="kr-breadcrumb" aria-label="Fil d’Ariane"><a href="/">Accueil</a> <span aria-hidden="true">/</span> <?php if ($isDirectory): ?><span aria-current="page">Circuits</span><?php else: ?><a href="/circuits">Circuits</a> <span aria-hidden="true">/</span> <span aria-current="page"><?= esc($track['name'] ?? 'Circuit introuvable') ?></span><?php endif; ?></nav>
<?php if ($notFound): ?>
  <h1>Circuit introuvable</h1><p class="kr-lead">Cette fiche n’existe pas ou a été retirée de l’annuaire.</p><a class="button" href="/circuits">Voir tous les circuits →</a>
<?php elseif ($isDirectory): ?>
  <div class="kr-directory-title"><div><p class="kr-kicker">Annuaire Kart Rivals</p><h1>Les circuits de karting</h1><p class="kr-lead">Trouve ta prochaine piste en France. Retrouve les informations pratiques, les coordonnées et le site officiel de chaque karting lorsqu’il est renseigné.</p></div><div class="kr-total"><strong><?= count($tracks) ?></strong><span>circuits référencés</span></div></div>
  <form class="kr-search" role="search" action="/circuits" method="get">
    <label>Nom, ville ou département<input type="search" name="q" value="<?= esc($q) ?>" placeholder="Ex. Angers, Inwall, 49…" maxlength="100"></label>
    <label>Région<select name="region"><option value="">Toute la France</option><?php foreach ($regions as $r): ?><option value="<?= esc($r) ?>"<?= $r === $region ? ' selected' : '' ?>><?= esc($r) ?></option><?php endforeach; ?></select></label>
    <label>Type de piste<select name="type"><option value="">Tous</option><option value="indoor"<?= $type === 'indoor' ? ' selected' : '' ?>>Indoor</option><option value="outdoor"<?= $type === 'outdoor' ? ' selected' : '' ?>>Outdoor</option></select></label>
    <button class="button" type="submit">Rechercher</button>
  </form>
  <div class="kr-result-bar"><p><?= array_sum(array_map('count', $groups)) ?> circuit(s)<?= $filtered ? ' trouvé(s)' : ' en France' ?><?php if ($filtered): ?> · <a href="/circuits">Effacer les filtres</a><?php endif; ?></p><a href="/#circuits">Voir la carte interactive ↗</a></div>
  <?php if (!$groups): ?><p class="kr-empty">Aucun circuit ne correspond à cette recherche. Essaie une autre ville ou retire un filtre.</p><?php else: ?>
  <nav class="kr-regions" aria-label="Accès rapide par région"><?php foreach ($regions as $r): if (!isset($groups[$r])) continue; ?><a href="#<?= esc(slug($r)) ?>"><?= esc($r) ?></a><?php endforeach; ?></nav>
  <?php foreach ($regions as $r): if (!isset($groups[$r])) continue; ?>
  <section class="kr-region" id="<?= esc(slug($r)) ?>"><h2><?= esc($r) ?> <small><?= count($groups[$r]) ?></small></h2><div class="kr-track-grid"><?php foreach ($groups[$r] as $t) renderTrackLink($t); ?></div></section>
  <?php endforeach; endif; ?>
<?php else:
    $website = safeExternal($track['website'] ?? null);
    $booking = safeExternal($track['booking_url'] ?? null);
    $phone = preg_replace('/[^\d+]/', '', (string)($track['phone'] ?? ''));
    $phoneOK = preg_match('/^\+?\d{6,15}$/D', $phone);
    $address = trim(($track['address'] ?? '') . ', ' . $track['postal_code'] . ' ' . $track['city'], ', ');
    $directions = 'https://www.google.com/maps/dir/?api=1&destination=' . rawurlencode($track['name'] . ', ' . $address . ', France');
    $nearby = array_values(array_filter($tracks, function($t) use ($track){ return $t['id'] !== $track['id'] && $t['department'] === $track['department']; }));
    usort($nearby, function($a,$b) use($track) { return hypot($a['lat']-$track['lat'],$a['lng']-$track['lng']) <=> hypot($b['lat']-$track['lat'],$b['lng']-$track['lng']); });
?>
  <div class="kr-detail-title"><p class="kr-kicker"><?= esc($track['department_name']) ?> · <?= esc($track['region']) ?></p><h1><?= esc($track['name']) ?></h1><p class="kr-lead"><?= esc($track['city']) ?> · Karting <?= esc(strtolower(kind($track))) ?></p></div>
  <div class="kr-detail-grid">
    <div>
      <section class="kr-specs" aria-label="Caractéristiques de la piste">
        <div><span>Type de piste</span><strong><?= esc(kind($track)) ?></strong></div>
        <?php if (!empty($track['length_m'])): ?><div><span>Longueur</span><strong><?= esc($track['length_m']) ?> <small>m</small></strong></div><?php endif; ?>
        <?php if (!empty($track['kart_power'])): ?><div><span>Karts</span><strong><?= esc($track['kart_power']) ?></strong></div><?php endif; ?>
      </section>
      <?php if (!empty($track['description'])): ?><section class="kr-about"><h2>À propos du circuit</h2><p><?= esc($track['description']) ?></p></section><?php endif; ?>
      <section class="kr-app-panel"><div><h2>Tes chronos sur cette piste</h2><p>Enregistre tes sessions et retrouve les classements dans l’application Kart Rivals.</p><a href="/#application">Découvrir Kart Rivals →</a></div><img src="/favicon.svg" alt="" width="58" height="58"></section>
    </div>
    <aside class="kr-info"><h2>Informations pratiques</h2><dl><dt>Adresse</dt><dd><?= esc($address) ?></dd><?php if ($phoneOK): ?><dt>Téléphone</dt><dd><a href="tel:<?= esc($phone) ?>"><?= esc($track['phone']) ?></a></dd><?php endif; ?></dl>
      <?php if (!empty($track['location_approx'])): ?><p class="kr-warning">Position approximative : vérifiez l’adresse auprès du circuit.</p><?php endif; ?>
      <div class="kr-actions"><a class="button" href="<?= esc($booking ?? $website ?? $directions) ?>" target="_blank" rel="noopener noreferrer"><?= $booking ? 'Réserver auprès du circuit' : ($website ? 'Site officiel du circuit' : 'Itinéraire') ?> ↗</a>
      <?php if ($booking && $website && $website !== $booking): ?><a href="<?= esc($website) ?>" target="_blank" rel="noopener noreferrer">Site officiel ↗</a><?php endif; ?>
      <?php if ($booking || $website): ?><a href="<?= esc($directions) ?>" target="_blank" rel="noopener noreferrer">Itinéraire ↗</a><?php endif; ?></div>
      <p class="kr-note">Informations issues de l’annuaire Kart Rivals. Vérifie les horaires, tarifs et conditions auprès du karting avant de te déplacer.</p>
      <a class="kr-update" href="/#kartings">Vous gérez ce circuit ? Actualiser la fiche →</a>
    </aside>
  </div>
  <?php if ($nearby): ?><section class="kr-region kr-nearby"><h2>Autres circuits dans le même département</h2><div class="kr-track-grid"><?php foreach (array_slice($nearby, 0, 6) as $t) renderTrackLink($t); ?></div></section><?php endif; ?>
  <a class="kr-back" href="/circuits">← Retour à l’annuaire des circuits</a>
<?php endif; ?>
</main>
<footer class="kr-footer"><div class="kr-wrap"><a class="brand" href="/">KART <b>RIVALS</b></a><nav aria-label="Pied de page"><a href="/circuits">Annuaire</a><a href="/#kartings">Espace kartings</a><a href="/confidentialite">Confidentialité</a><a href="/cgu">CGU</a></nav><small>© <?= date('Y') ?> Kart Rivals</small></div></footer>
</body></html>
