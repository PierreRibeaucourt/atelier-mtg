<?php
// La page d'une carte (/fr/cartes/<adresse>/), publiée par outils/atelier/site_atelier.py : ne pas modifier ici.
// Le modèle fr/modeles/carte.html rempli avec la fiche de la carte, lue dans cartes.sqlite (outils/serveur/cartes.py).
$c = isset($_GET['c']) ? (string)$_GET['c'] : '';
$base = dirname(__DIR__, 3) . '/atelier-mtg-api/cartes.sqlite';
function introuvable() {
  http_response_code(404);
  header('Content-Type: text/html; charset=utf-8');
  readfile(dirname(__DIR__) . '/introuvable.html');
  exit;
}
if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{0,198}[a-z0-9])?$/', $c) || !is_file($base)) introuvable();
try {
  $db = new PDO('sqlite:' . $base, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
  $q = $db->prepare('SELECT canon, titre, description, image, alt, donnees FROM cartes WHERE slug = ?');
  $q->execute([$c]);
  $r = $q->fetch(PDO::FETCH_ASSOC);
} catch (Exception $e) {
  http_response_code(503);
  exit('Les cartes sont indisponibles un instant.');
}
if (!$r) introuvable();
if ($r['canon'] !== $c) {
  header('Location: /fr/cartes/' . $r['canon'] . '/', true, 301);
  exit;
}
$h = function ($s) { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); };
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
echo strtr(file_get_contents(dirname(__DIR__) . '/modeles/carte.html'), [
  '@@TITRE@@' => $h($r['titre']), '@@DESCRIPTION@@' => $h($r['description']),
  '@@URL@@' => $h('https://atelier-mtg.com/fr/cartes/' . $c . '/'), '@@IMAGE@@' => $h($r['image']), '@@ALT@@' => $h($r['alt']),
  '@@SLUG@@' => $c, '"@@CARTE@@"' => $r['donnees'],
]);
