<?php
// Une image de carte qui manque à notre copie (img/, outils/serveur/cartes.py), publiée par
// outils/atelier/site_atelier.py : ne pas modifier ici. Prise chez Scryfall au premier affichage, gardée, puis servie
// (une nouvelle carte, une autre édition, une autre taille) ; Scryfall injoignable : le dos des cartes, pour 5 minutes.
$c = isset($_GET['c']) ? (string)$_GET['c'] : '';
$dossier = dirname(__DIR__) . '/atelier-mtg-images';
function servir($contenu, $duree) {
  header('Content-Type: image/jpeg');
  header('Cache-Control: public, max-age=' . $duree);
  header('Access-Control-Allow-Origin: *');
  header('Content-Length: ' . strlen($contenu));
  echo $contenu;
  exit;
}
if (!preg_match('#^(?:small|normal|large|art_crop|border_crop)/(?:front|back)/[0-9a-f]/[0-9a-f]/[0-9a-f-]{36}\.jpg$#', $c)) {
  http_response_code(404);
  exit;
}
$f = $dossier . '/' . $c;
if (is_file($f)) servir(file_get_contents($f), 604800);
$h = curl_init('https://cards.scryfall.io/' . $c);
curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 12,
  CURLOPT_USERAGENT => 'atelier-mtg (images des cartes)']);
$o = curl_exec($h);
$code = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
curl_close($h);
if ($code === 200 && is_string($o) && strlen($o) < 5000000 && substr($o, 0, 2) === "\xFF\xD8") {
  if (is_dir($dossier)) {
    @mkdir(dirname($f), 0755, true);
    $tmp = $f . '.' . getmypid() . '.tmp';
    if (@file_put_contents($tmp, $o) !== false) @rename($tmp, $f);
  }
  servir($o, 604800);
}
if ($code === 404 || !is_file($dossier . '/dos.jpg')) {
  http_response_code(404);
  exit;
}
servir(file_get_contents($dossier . '/dos.jpg'), 300);
