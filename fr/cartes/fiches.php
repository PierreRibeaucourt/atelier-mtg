<?php
// Les fiches des cartes, comme un résultat de la recherche, publiée par outils/atelier/site_atelier.py : ne pas modifier
// ici. GET ?c=<adresse> : la fiche de cette carte (null, 404 : inconnue) ; POST {"noms": [...]} : {nom: fiche}.
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');
$base = dirname(__DIR__, 3) . '/atelier-mtg-api/cartes.sqlite';
if (!is_file($base)) { http_response_code(503); exit('{"erreur":"cartes indisponibles"}'); }
try {
  $db = new PDO('sqlite:' . $base, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
  if (isset($_GET['c'])) {
    $q = $db->prepare('SELECT d.donnees FROM cartes c JOIN cartes d ON d.slug = c.canon WHERE c.slug = ?');
    $q->execute([(string)$_GET['c']]);
    $d = $q->fetchColumn();
    if ($d === false) { http_response_code(404); exit('null'); }
    exit($d);
  }
  $corps = json_decode(file_get_contents('php://input'), true);
  $noms = is_array($corps) && isset($corps['noms']) && is_array($corps['noms']) ? array_slice($corps['noms'], 0, 400) : [];
  $q = $db->prepare('SELECT c.donnees FROM noms n JOIN cartes c ON c.slug = n.slug WHERE n.cle = ?');
  $res = [];
  foreach ($noms as $n) {
    if (!is_string($n) || strlen($n) > 200) continue;
    $q->execute([mb_strtolower($n, 'UTF-8')]);
    $d = $q->fetchColumn();
    if ($d !== false) $res[] = json_encode($n, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ':' . $d;
  }
  echo '{' . implode(',', $res) . '}';
} catch (Exception $e) {
  http_response_code(503);
  echo '{"erreur":"cartes indisponibles"}';
}
