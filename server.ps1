param(
  [int]$Port = 8080,
  [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = "Stop"
$resolvedRoot = (Resolve-Path -LiteralPath $Root).Path.TrimEnd('\', '/')
$listener = [System.Net.HttpListener]::new()
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Output "Serving $resolvedRoot at $prefix"

$mimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css" = "text/css; charset=utf-8"
  ".js" = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
  ".svg" = "image/svg+xml"
  ".png" = "image/png"
  ".jpg" = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".webp" = "image/webp"
  ".ico" = "image/x-icon"
  ".pdf" = "application/pdf"
  ".woff" = "font/woff"
  ".woff2" = "font/woff2"
}

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    try {
      $requestPath = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
      if ($requestPath -eq "/") { $requestPath = "/index.html" }
      $relativePath = $requestPath.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
      $candidate = [System.IO.Path]::GetFullPath((Join-Path $resolvedRoot $relativePath))

      if (-not $candidate.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        $response.StatusCode = 403
        $response.Close()
        continue
      }

      if (Test-Path -LiteralPath $candidate -PathType Container) {
        $candidate = Join-Path $candidate "index.html"
      }

      if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
        $response.StatusCode = 404
        $response.ContentType = "text/plain; charset=utf-8"
        $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
        $response.OutputStream.Write($body, 0, $body.Length)
        $response.Close()
        continue
      }

      $extension = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
      $response.ContentType = if ($mimeTypes.ContainsKey($extension)) {
        $mimeTypes[$extension]
      } else {
        "application/octet-stream"
      }
      $response.Headers["Cache-Control"] = if ($extension -in @(".html", ".js", ".css", ".webmanifest")) {
        "no-cache"
      } else {
        "public, max-age=86400"
      }
      $response.Headers["X-Content-Type-Options"] = "nosniff"
      $response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
      $response.ContentLength64 = (Get-Item -LiteralPath $candidate).Length

      if ($request.HttpMethod -ne "HEAD") {
        $stream = [System.IO.File]::OpenRead($candidate)
        try {
          $stream.CopyTo($response.OutputStream)
        } finally {
          $stream.Dispose()
        }
      }
      $response.Close()
    } catch {
      if ($response.OutputStream.CanWrite) {
        $response.StatusCode = 500
      }
      $response.Close()
      Write-Warning $_.Exception.Message
    }
  }
} finally {
  if ($listener.IsListening) { $listener.Stop() }
  $listener.Close()
}
