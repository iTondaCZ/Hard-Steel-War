# Packs Hard Steel News for https://news.hswar.cz (Endora, folder /_sub/news).
# After changing News: run this, upload output\news-site.zip and output\unpack.php to that folder in
# Endora's file manager (choose "Přepsat"), then open https://news.hswar.cz/unpack.php once.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'output\news-site'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force "$out\news-media", "$out\img" | Out-Null

Copy-Item "$root\news.html" "$out\index.html"
foreach ($name in 'news.css','news.js','news-data.js','news-i18n.js','news-auth.js','news-roadmap.js','news-videos.js','cookies.css','cookies.js','visit-tracker.js') {
  Copy-Item "$root\$name" $out
}
Copy-Item "$root\scripts\news-translate.php" "$out\translate.php"
Copy-Item "$root\news-media\*.jpg" "$out\news-media"
Copy-Item "$root\icons\icon-192.png", "$root\icons\icon-512.png" "$out\img"

$utf8 = New-Object System.Text.UTF8Encoding $false
# Endora's server answers /icons/ itself, so the two icons live in img/ on the subdomain.
foreach ($name in 'index.html','news.js') {
  $text = [IO.File]::ReadAllText("$out\$name")
  [IO.File]::WriteAllText("$out\$name", ($text -replace '(["''])icons/', '$1img/'), $utf8)
}
# Browsers check for a new version on every visit, so an upload is visible right away.
[IO.File]::WriteAllText("$out\.htaccess", "Options -Indexes`nRewriteEngine On`nRewriteRule ^cache/ - [F]`nRewriteCond %{REQUEST_URI} !^/\.well-known/`nRewriteCond %{HTTPS} !=on`nRewriteCond %{HTTP:X-Forwarded-Proto} !=https`nRewriteRule ^ https://news.hswar.cz%{REQUEST_URI} [R=301,L]`nDirectoryIndex index.html`nAddDefaultCharset UTF-8`n<IfModule mod_headers.c>`n  <FilesMatch `"\.(html|css|js)$`">`n    Header set Cache-Control `"no-cache`"`n  </FilesMatch>`n</IfModule>`n", $utf8)
[IO.File]::WriteAllText("$out\robots.txt", "User-agent: *`nAllow: /`n`nSitemap: https://news.hswar.cz/sitemap.xml`n", $utf8)

[IO.File]::WriteAllText("$out\sitemap.xml", "<?xml version=`"1.0`" encoding=`"UTF-8`"?>`n<urlset xmlns=`"http://www.sitemaps.org/schemas/sitemap/0.9`"><url><loc>https://news.hswar.cz/</loc></url></urlset>`n", $utf8)

# Forward slashes in entry names, so the archive also unpacks correctly on the Linux server.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zipPath = Join-Path $root 'output\news-site.zip'
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
$zip = [IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  Get-ChildItem $out -Recurse -File -Force | ForEach-Object {
    $entry = $_.FullName.Substring($out.Length + 1).Replace('\', '/')
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $entry)
    $entry
  }
} finally { $zip.Dispose() }
# Takes no input, opens only the archive beside it, then removes the archive and itself.
[IO.File]::WriteAllText((Join-Path $root 'output\unpack.php'), @"
<?php
`$file = __DIR__ . '/news-site.zip';
`$zip = new ZipArchive();
if (!is_file(`$file) || `$zip->open(`$file) !== true) { http_response_code(404); exit('news-site.zip not found'); }
`$ok = `$zip->extractTo(__DIR__);
`$count = `$zip->numFiles;
`$zip->close();
if (!`$ok) { http_response_code(500); exit('Unpacking failed'); }
unlink(`$file);
unlink(__FILE__);
echo 'Unpacked ' . `$count . ' files';
"@, $utf8)
"Ready: $zipPath and unpack.php"
