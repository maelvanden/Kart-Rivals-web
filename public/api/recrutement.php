<?php
declare(strict_types=1);
ini_set('display_errors', '0');
require_once __DIR__ . '/contact-lib.php';
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'POST'], true)) { header('Allow: GET, POST'); respond(405, ['error' => 'Méthode non autorisée.']); }
if ($method === 'POST') {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== 'https://kartrivals.fr' && $origin !== 'https://www.kartrivals.fr') respond(403, ['error' => 'Recharge le formulaire depuis kartrivals.fr.']);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 16000) respond(413, ['error' => 'Ta candidature est trop longue.']);
    if (strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) respond(415, ['error' => 'Format non accepté.']);
}
session_name('kr_recrutement');
session_set_cookie_params(['lifetime' => 0, 'path' => '/api/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
if (!session_start()) respond(503, ['error' => 'Le formulaire est momentanément indisponible. Contacte contact@kartrivals.fr.']);
if (!isset($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
if ($method === 'GET') respond(200, ['csrf' => $_SESSION['csrf']]);
$raw = file_get_contents('php://input', false, null, 0, 16001);
if (strlen((string)$raw) > 16000) respond(413, ['error' => 'Ta candidature est trop longue.']);
$input = json_decode((string)$raw, true);
if (!is_array($input)) respond(400, ['error' => 'Format de demande invalide.']);
if (!is_string($input['csrf'] ?? null) || !hash_equals($_SESSION['csrf'], $input['csrf'])) respond(403, ['error' => 'Ta session a expiré. Recharge la page puis réessayez.']);
if (!empty($input['company_fax'])) respond(422, ['error' => 'Impossible de transmettre ce formulaire. Contacte contact@kartrivals.fr.']);
$fields = ['first'=>80,'last'=>80,'email'=>254,'discord'=>64,'android'=>3,'motivation'=>1500,'questions'=>800];
$data = [];
foreach ($fields as $key=>$limit) {
    $value = $input[$key] ?? '';
    if (!is_string($value) || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $value) ||
        preg_match_all('/./us', $value) > $limit ||
        (!in_array($key, ['questions','motivation'],true) && preg_match('/[\r\n]/',$value))) {
        respond(422,['error'=>'Vérifie le format et la longueur de tes réponses.']);
    }
    $data[$key] = trim($value);
    if ($data[$key] === '' && !in_array($key,['discord','questions'],true)) respond(422,['error'=>'Complète les champs obligatoires.']);
}
if (!filter_var($data['email'], FILTER_VALIDATE_EMAIL)) respond(422,['error'=>'Vérifie ton adresse e-mail au premier tour.']);
if (!in_array($data['android'],['Oui','Non'],true)) respond(422,['error'=>'Choisis Oui ou Non au deuxième tour.']);
$hash=hash('sha256',json_encode($data));
$last=$_SESSION['application'] ?? [];
if (($last['hash'] ?? '')===$hash && $last['time']>time()-600) respond(200,['ok'=>true,'reference'=>$last['ref']]);
try {
    $base=contact_private_directory(dirname(__DIR__,2).'/.kart-rivals-recrutement');
    contact_cleanup($base,time());
    if (!contact_limit($base,$_SERVER['REMOTE_ADDR'] ?? 'unknown',time())) {
        header('Retry-After: 3600');
        respond(429,['error'=>'Trop d’envois. Réessaie dans une heure.']);
    }
    $ref='ANDROID-'.gmdate('Ymd').'-'.strtoupper(bin2hex(random_bytes(5)));
    $labels=['first'=>'Prénom','last'=>'Nom','email'=>'E-mail','discord'=>'Discord','android'=>'Android tous les jours','motivation'=>'Motivation','questions'=>'Questions'];
    $body="Candidature Kart Rivals — $ref\n";
    foreach ($labels as $key=>$label) $body.="\n$label : ".($data[$key]!==''?$data[$key]:'—')."\n";
    $body.="\nÀ supprimer à la clôture du recrutement, au plus tard le ".gmdate('d/m/Y',time()+90*86400).".";
    $headers="From: Kart Rivals <contact@kartrivals.fr>\r\nReply-To: ".$data['email']."\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64";
    if (!function_exists('mail') || !@mail('contact@kartrivals.fr','[Kart Rivals] Candidature '.$ref,chunk_split(base64_encode($body)),$headers)) {
        throw new RuntimeException();
    }
    $_SESSION['application']=['hash'=>$hash,'time'=>time(),'ref'=>$ref];
    respond(200,['ok'=>true,'reference'=>$ref]);
} catch (Throwable $e) {
    respond(503,['error'=>'Envoi indisponible. Réessaie plus tard ou écris à contact@kartrivals.fr.']);
}
