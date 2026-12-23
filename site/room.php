<?php
// Зимове Ралі 3D: introduces the players of a room to each other (WebRTC signalling).
// It only passes on connection descriptions while people are joining. The race itself goes straight between the browsers.
// Put it next to index.html. Rooms are small files in the temp folder of the server and disappear by themselves.
// Optional: ice.json next to this file, a list of iceServers with a paid TURN relay for strict mobile networks.

const ROOM_TTL = 7200, OFFER_TTL = 240, MAX_ROOMS = 400, MAX_OFFERS = 12, MAX_BODY = 24000;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(array $data, int $status = 200): never { http_response_code($status); echo json_encode($data); exit; }
function fail(string $error, int $status = 400): never { reply(['error' => $error], $status); }

$raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || strlen($raw) > MAX_BODY) fail('bad');
$in = json_decode($raw, true);
if (!is_array($in)) fail('bad');
$str = fn(string $k, int $max) => isset($in[$k]) && is_string($in[$k]) && strlen($in[$k]) <= $max ? $in[$k] : '';
$action = $str('a', 10); $code = $str('code', 5); $key = $str('key', 32); $sdp = $str('sdp', 16000); $id = $str('id', 16);

$dir = sys_get_temp_dir() . '/zr3d-rooms-' . substr(md5(__DIR__), 0, 8);
if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) fail('storage', 500);
$pathOf = fn(string $c) => "$dir/$c.json";
$valid = fn(string $c) => preg_match('/^[' . LETTERS . ']{5}$/', $c) === 1;

function ice(): ?array { $f = __DIR__ . '/ice.json'; $v = is_file($f) ? json_decode(file_get_contents($f), true) : null; return is_array($v) ? $v : null; }

if ($action === 'create') {
  $files = glob("$dir/*.json") ?: [];
  foreach ($files as $f) if (time() - @filemtime($f) > ROOM_TTL) @unlink($f);
  if (count($files) > MAX_ROOMS) fail('busy', 503);
  // a host that reloaded the page or slept too long gets the same room back
  $again = $valid($code) && preg_match('/^[0-9a-f]{32}$/', $key);
  for ($i = 0; $i < 20; $i++) {
    if (!$again) { $code = ''; for ($k = 0; $k < 5; $k++) $code .= LETTERS[random_int(0, strlen(LETTERS) - 1)]; $key = bin2hex(random_bytes(16)); }
    $fh = @fopen($pathOf($code), 'x');
    if ($fh) { fwrite($fh, json_encode(['key' => $key, 'offers' => [], 'answers' => []])); fclose($fh); reply(['code' => $code, 'key' => $key, 'ice' => ice()]); }
    if ($again) {
      $room = json_decode((string)@file_get_contents($pathOf($code)), true);
      if ($room && hash_equals($room['key'], $key)) reply(['code' => $code, 'key' => $key, 'ice' => ice()]);
      $again = false;
    }
  }
  fail('storage', 500);
}

if (!$valid($code)) fail('noroom', 404);
$fh = @fopen($pathOf($code), 'r+');
if (!$fh || !flock($fh, LOCK_EX)) fail('noroom', 404);
$room = json_decode((string)stream_get_contents($fh), true);
if (!is_array($room)) fail('noroom', 404);
$save = function () use ($fh, &$room) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($room)); fflush($fh); };
$fresh = fn(array $list) => array_filter($list, fn($o) => time() - $o['at'] < OFFER_TTL);
$host = $key !== '' && hash_equals($room['key'], $key);

switch ($action) {
  case 'join': // guest: is there such a room?
    reply(['ok' => true, 'ice' => ice()]);
  case 'offer': // guest: here is how to reach me
    if ($sdp === '') fail('bad');
    $room['offers'] = $fresh($room['offers']);
    if (count($room['offers']) >= MAX_OFFERS) fail('busy', 503);
    $id = bin2hex(random_bytes(8)); $room['offers'][$id] = ['sdp' => $sdp, 'at' => time()]; $save();
    reply(['id' => $id]);
  case 'wait': // guest: has the host answered?
    if (!isset($room['answers'][$id])) reply(['sdp' => null]);
    $sdp = $room['answers'][$id]['sdp']; unset($room['answers'][$id]); $save();
    reply(['sdp' => $sdp]);
  case 'poll': // host: who is at the door?
    if (!$host) fail('key', 403);
    $offers = []; foreach ($fresh($room['offers']) as $k => $o) $offers[] = ['id' => (string)$k, 'sdp' => $o['sdp']];
    if ($room['offers']) { $room['offers'] = []; $save(); } elseif (time() - fstat($fh)['mtime'] > 60) touch($pathOf($code));
    reply(['offers' => $offers]);
  case 'answer':
    if (!$host) fail('key', 403);
    if ($id === '' || $sdp === '') fail('bad');
    $room['answers'] = $fresh($room['answers']); $room['answers'][$id] = ['sdp' => $sdp, 'at' => time()]; $save();
    reply(['ok' => true]);
  case 'close':
    if (!$host) fail('key', 403);
    unlink($pathOf($code)); reply(['ok' => true]);
}
fail('bad');
