<?php
// Runs on news.hswar.cz as translate.php?lang=cs|en. Returns the public roadmap tasks translated into
// that language. Every text is translated once and kept in cache/. Visitors choose only the language:
// the text always comes from the roadmap itself, and nothing about the visitor is sent anywhere.
ini_set('display_errors', '0');
const ROADMAP = 'https://qbgneskwttgxmcktqkfr.supabase.co/rest/v1/rpc/hsw_roadmap';
const PUBLIC_KEY = 'sb_publishable_ejODdODtHU4qry6db1s3Fw_myP001aW';
const LIMIT = 470;       // MyMemory accepts at most 500 bytes per request.
const RETRY = 600;       // Seconds before a failed text is tried again.
const RULES = '2';      // Change after editing the translation rules to translate everything again.
const TIME_BUDGET = 20;  // Anything left over is translated on the next visit.

function reply(array $data, int $status = 200): never {
  http_response_code($status);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  exit(json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
}

function http(string $url, ?string $body = null, array $headers = []): ?array {
  $curl = curl_init($url);
  $options = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => $headers, CURLOPT_USERAGENT => 'roadmap-translate'];
  if ($body !== null) $options += [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body];
  curl_setopt_array($curl, $options);
  $data = json_decode((string) curl_exec($curl), true);
  return is_array($data) ? $data : null;
}

// Returns null when the service says the text is already in the target language.
function ask(string $text, string $source, string $target): ?array {
  $data = http('https://api.mymemory.translated.net/get?' . http_build_query(['q' => $text, 'langpair' => "$source|$target"]));
  if (stripos((string) ($data['responseDetails'] ?? ''), 'DISTINCT LANGUAGES') !== false) return null;
  $translated = $data['responseData']['translatedText'] ?? '';
  if ((int) ($data['responseStatus'] ?? 0) !== 200 || !empty($data['quotaFinished']) || $translated === '' || str_starts_with($translated, 'MYMEMORY WARNING')) {
    throw new RuntimeException('translation service');
  }
  $detected = strtolower(substr((string) ($data['responseData']['detectedLanguage'] ?? $source), 0, 2));
  return ['text' => html_entity_decode($translated, ENT_QUOTES | ENT_HTML5, 'UTF-8'), 'source' => $detected];
}

function chunks(string $text, int $first): array {
  $parts = []; $current = ''; $room = $first;
  preg_match_all('/[^.!?\n]*(?:[.!?]+|\n+|$)\s*/u', $text, $sentences);
  foreach ($sentences[0] as $sentence) {
    $pieces = [$sentence];
    if (strlen($sentence) > LIMIT) { preg_match_all('/\S{1,100}\s*/u', $sentence, $words); $pieces = $words[0]; }
    foreach ($pieces as $piece) {
      if ($current !== '' && strlen($current . $piece) > $room) { $parts[] = $current; $current = ''; $room = LIMIT; }
      $current .= $piece;
    }
  }
  if ($current !== '') $parts[] = $current;
  return $parts;
}

function tail(string $text): string { return substr($text, strlen(rtrim($text))); }

function translate(string $title, string $description, string $target): array {
  $whole = "$title\n\n$description";
  // Letters found in Czech but not in the languages it gets confused with.
  $source = preg_match('/[ěřůťďň]/iu', $whole) ? 'cs' : 'Autodetect';
  if ($source === $target) return ['source' => $source];
  // Title and opening text travel together: on its own, "tanks" becomes a fuel tank.
  $parts = chunks($description, max(80, LIMIT - strlen($title) - 2));
  $opening = "$title\n\n" . ($parts[0] ?? '');
  $first = ask($opening, $source, $target);
  // Czech mixed with English names is sometimes taken for English.
  $accented = preg_match('/[áéíóúýčšž]/iu', $whole) && !preg_match('/\b(the|and|to|of|we|is|are|in|for|with|will|that|this)\b/iu', $whole);
  if ($accented && $source !== 'cs' && ($first ? $first['source'] === 'en' : $target === 'en')) {
    if ($target === 'cs') return ['source' => 'cs'];
    $source = 'cs';
    $first = ask($opening, $source, $target);
  }
  if (!$first) return ['source' => $target];
  $source = $first['source'] === 'au' ? 'en' : $first['source'];
  // Short Czech posts are sometimes detected as Slovak; both read fine as they are.
  if ($source === $target || ($target === 'cs' && $source === 'sk')) return ['source' => $source];
  $split = preg_split('/\n\s*\n/u', $first['text'], 2);
  if (count($split) === 2) {
    [$newTitle, $text] = $split;
  } else {
    $newTitle = ask($title, $source, $target)['text'] ?? $title;
    $text = ask($parts[0], $source, $target)['text'] ?? $parts[0];
  }
  $text = trim($text) . tail($parts[0] ?? '');
  foreach (array_slice($parts, 1) as $part) $text .= (ask(trim($part), $source, $target)['text'] ?? trim($part)) . tail($part);
  return ['source' => $source, 'title' => trim($newTitle), 'description' => trim($text)];
}

$lang = $_GET['lang'] ?? '';
if (!in_array($lang, ['cs', 'en'], true)) reply(['error' => 'lang'], 400);
$started = time();
$directory = __DIR__ . '/cache';
if (!is_dir($directory) && !@mkdir($directory, 0755) && !is_dir($directory)) reply(['error' => 'cache'], 500);
$file = "$directory/roadmap-$lang.json";

$roadmap = http(ROADMAP, '{}', ['apikey: ' . PUBLIC_KEY, 'Content-Type: application/json']);
if (!is_array($roadmap['items'] ?? null)) reply(['error' => 'roadmap'], 503);

// One visitor translates at a time; the others get what is already finished.
$lock = fopen("$directory/$lang.lock", 'c');
$working = $lock && flock($lock, LOCK_EX | LOCK_NB);
$cache = json_decode((string) @file_get_contents($file), true) ?: [];
$translations = []; $keep = [];
foreach ($roadmap['items'] as $item) {
  $key = md5(RULES . $item['title'] . "\n" . $item['description']);
  $entry = $cache[$key] ?? null;
  $due = !$entry || (!isset($entry['source']) && $entry['tried'] < time() - RETRY);
  if ($working && $due && time() - $started < TIME_BUDGET) {
    try { $entry = translate($item['title'], $item['description'], $lang); }
    catch (Throwable $error) { $entry = ['tried' => time()]; error_log('roadmap translation: ' . $error->getMessage()); }
  }
  if (!$entry) continue;
  $keep[$key] = $entry;
  if (isset($entry['title'])) {
    $translations[] = ['id' => $item['id'], 'revision' => $item['revision'], 'source' => $entry['source'], 'title' => $entry['title'], 'description' => $entry['description']];
  }
}
// Texts no longer on the roadmap drop out of the cache here.
if ($working && $keep !== $cache) {
  file_put_contents("$file.new", json_encode($keep, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
  rename("$file.new", $file);
}
reply(['translations' => $translations]);
