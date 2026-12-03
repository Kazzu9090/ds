# ==============================================================================
# DSMagic Standalone Proxy — Zero Dependency Version
# Richiede solo Windows + PowerShell (già preinstallato su Windows 10/11).
# Non serve Node.js, npm, né alcun altro runtime.
#
# Cosa fa:
#  1. Ascolta su http://127.0.0.1:8787
#  2. Serve il frontend statico dalla cartella ./www
#  3. Riceve il token Bearer dall'estensione Chrome (POST /__session/token)
#  4. Inietta il token nelle chiamate /D/api/ verso https://app.magicstore.cloud
#  5. Modalità read-only di default (PUT/PATCH/DELETE bloccati)
#
# Uso: fai doppio clic su avvia.bat
# ==============================================================================

$ErrorActionPreference = "Continue"

[System.Net.ServicePointManager]::SecurityProtocol = `
    [System.Net.SecurityProtocolType]::Tls12 -bor `
    [System.Net.SecurityProtocolType]::Tls13

$port     = 8787
$upstream = "https://app.magicstore.cloud"
$wwwRoot  = Join-Path $PSScriptRoot "www"
$allowWrite = ($env:MAGICSTORE_ALLOW_WRITE -eq "1")

$session = [ordered]@{
    token     = $null
    env       = $null
    tenantId  = $null
    source    = $null
    updatedAt = 0
    expiresAt = $null
}

function Send-JsonResponse {
    param([System.Net.HttpListenerResponse]$Response, [int]$Status, [object]$Payload)
    $json = $Payload | ConvertTo-Json -Depth 10
    $buffer = [System.Text.Encoding]::UTF8.GetBytes($json)
    $Response.StatusCode = $Status
    $Response.ContentType = "application/json; charset=utf-8"
    $Response.ContentLength64 = $buffer.Length
    $Response.OutputStream.Write($buffer, 0, $buffer.Length)
    $Response.OutputStream.Close()
}

function Send-TextResponse {
    param([System.Net.HttpListenerResponse]$Response, [int]$Status, [string]$ContentType, [string]$Content)
    $buffer = [System.Text.Encoding]::UTF8.GetBytes($Content)
    $Response.StatusCode = $Status
    $Response.ContentType = $ContentType
    $Response.ContentLength64 = $buffer.Length
    $Response.OutputStream.Write($buffer, 0, $buffer.Length)
    $Response.OutputStream.Close()
}

function Read-RequestBodyBytes {
    param([System.Net.HttpListenerRequest]$Request)
    $ms = New-Object System.IO.MemoryStream
    $reqStream = $Request.InputStream
    $buffer = New-Object byte[] 4096
    while ($true) {
        $read = $reqStream.Read($buffer, 0, $buffer.Length)
        if ($read -eq 0) { break }
        $ms.Write($buffer, 0, $read)
    }
    return $ms.ToArray()
}

function Read-RequestBodyText {
    param([System.Net.HttpListenerRequest]$Request)
    $bytes = Read-RequestBodyBytes $Request
    return [System.Text.Encoding]::UTF8.GetString($bytes)
}

function Add-CorsHeaders {
    param([System.Net.HttpListenerResponse]$Response)
    $Response.Headers.Add("Access-Control-Allow-Origin", "*")
    $Response.Headers.Add("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
    $Response.Headers.Add("Access-Control-Allow-Headers", "content-type, authorization")
}

function Serve-StaticFile {
    param([System.Net.HttpListenerResponse]$Response, [string]$UrlPath)
    if ($UrlPath -like "*..*") { Send-TextResponse $Response 403 "text/plain" "Forbidden"; return $false }
    $localPath = Join-Path $wwwRoot $UrlPath.TrimStart("/")
    if (Test-Path $localPath -PathType Container) { $localPath = Join-Path $localPath "index.html" }
    if (-not (Test-Path $localPath -PathType Leaf)) { Send-TextResponse $Response 404 "text/plain" "Not Found"; return $false }
    $ext = [System.IO.Path]::GetExtension($localPath).ToLower()
    $contentType = switch ($ext) {
        ".html" { "text/html; charset=utf-8" } ".css"  { "text/css; charset=utf-8" }
        ".js"   { "application/javascript; charset=utf-8" } ".json" { "application/json; charset=utf-8" }
        ".ico"  { "image/x-icon" } ".png"  { "image/png" } ".svg"  { "image/svg+xml" }
        default { "application/octet-stream" }
    }
    $bytes = [System.IO.File]::ReadAllBytes($localPath)
    $Response.StatusCode = 200
    $Response.ContentType = $contentType
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
    return $true
}

function Get-JwtExpiry {
    param([string]$Token)
    $parts = $Token.Split(".")
    if ($parts.Length -ne 3) { return $null }
    try {
        $b64 = $parts[1].Replace("-", "+").Replace("_", "/")
        while ($b64.Length % 4 -ne 0) { $b64 += "=" }
        $jsonBytes = [System.Convert]::FromBase64String($b64)
        $jsonStr = [System.Text.Encoding]::UTF8.GetString($jsonBytes)
        $payload = $jsonStr | ConvertFrom-Json -ErrorAction SilentlyContinue
        if ($payload -and $payload.exp) { return [System.DateTimeOffset]::FromUnixTimeSeconds([int64]$payload.exp) }
    } catch {}
    return $null
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$port/")
$listener.Start()

$writeLabel = if ($allowWrite) { "ABILITATE" } else { "bloccate (read-only)" }
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host " DSMagic Standalone Proxy" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host " Ascolto:   http://127.0.0.1:$port/" -ForegroundColor Green
Write-Host " Upstream:  $upstream" -ForegroundColor Green
Write-Host " Scritture: $writeLabel" -ForegroundColor Green
Write-Host " Sessione:  solo in memoria, mai su disco" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host " Premi CTRL+C per fermare.`n" -ForegroundColor Gray

while ($listener.IsListening) {
    try {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        Add-CorsHeaders $response

        if ($request.HttpMethod -eq "OPTIONS") {
            $response.StatusCode = 204
            $response.ContentLength64 = 0
            $response.OutputStream.Close()
            continue
        }

        $path = $request.Url.AbsolutePath

        if ($path -eq "/__session/token" -and $request.HttpMethod -eq "POST") {
            $remote = if ($request.RemoteEndPoint -and $request.RemoteEndPoint.Address) { $request.RemoteEndPoint.Address.ToString() } else { "" }
            if ($remote -ne "127.0.0.1" -and $remote -ne "::1" -and $remote -ne "::ffff:127.0.0.1") {
                Send-JsonResponse $response 403 @{ error = "Solo da localhost." }
                continue
            }
            $bodyText = Read-RequestBodyText $request
            $payload = $bodyText | ConvertFrom-Json -ErrorAction SilentlyContinue
            if ($payload -and $payload.token) { $token = $payload.token.Trim() } else { $token = "" }
            if ($token.Length -lt 20 -or $token.Length -gt 4096 -or $token -notmatch "^[A-Za-z0-9._~+/=:,-]+$") {
                Send-JsonResponse $response 400 @{ error = "Token non valido." }
                continue
            }
            $session.token = $token
            if ($payload.env) { $session.env = $payload.env.Substring(0, [Math]::Min(8, $payload.env.Length)) } else { $session.env = $null }
            if ($payload.tenantId -ne $null) { $session.tenantId = $payload.tenantId.ToString().Substring(0, [Math]::Min(64, $payload.tenantId.ToString().Length)) } else { $session.tenantId = $null }
            $session.source = "extension"
            $session.updatedAt = (Get-Date).ToFileTime()
            $session.expiresAt = Get-JwtExpiry $token
            if ($session.expiresAt) { $expMsg = " (scade $($session.expiresAt.ToString("HH:mm")))" } else { $expMsg = "" }
            Write-Host "[session] token agganciato dall'estensione$expMsg" -ForegroundColor Green
            Send-JsonResponse $response 200 @{ ok = $true; expiresAt = $session.expiresAt }
            continue
        }

        if ($path -eq "/__session/forget" -and $request.HttpMethod -eq "POST") {
            $remote = if ($request.RemoteEndPoint -and $request.RemoteEndPoint.Address) { $request.RemoteEndPoint.Address.ToString() } else { "" }
            if ($remote -ne "127.0.0.1" -and $remote -ne "::1" -and $remote -ne "::ffff:127.0.0.1") {
                Send-JsonResponse $response 403 @{ error = "Solo da localhost." }
                continue
            }
            $session.token = $null
            $session.env = $null
            $session.tenantId = $null
            $session.source = $null
            $session.updatedAt = 0
            $session.expiresAt = $null
            Write-Host "[session] sessione scollegata" -ForegroundColor Yellow
            Send-JsonResponse $response 200 @{ ok = $true }
            continue
        }

        if ($path -eq "/__proxy/health" -and $request.HttpMethod -eq "GET") {
            $now = Get-Date
            $tokenConfigured = $session.token -ne $null
            $expiresStr = $null
            if ($session.expiresAt -and $session.expiresAt -gt $now) { $expiresStr = $session.expiresAt.ToString("o") }
            $health = @{
                ok = $true; upstream = $upstream; environment = $session.env
                tokenConfigured = $tokenConfigured; tokenSource = $session.source
                expiresAt = $expiresStr; tenantConfigured = ($session.tenantId -ne $null)
                writeEnabled = $allowWrite
            }
            Send-JsonResponse $response 200 $health
            continue
        }

        if ($path.StartsWith("/D/api/")) {
            $authToken = $session.token
            if (-not $authToken) {
                Send-JsonResponse $response 401 @{
                    error = "Nessuna sessione disponibile."
                    hint = "Apri MagicStore con l'estensione attiva: il token viene agganciato da solo."
                }
                continue
            }
            $method = $request.HttpMethod
            $readOnlyPost = ($method -eq "POST" -and $path -eq "/D/api/v2/search")
            if (-not $allowWrite -and @("POST","PUT","PATCH","DELETE") -contains $method -and -not $readOnlyPost) {
                Send-JsonResponse $response 403 @{
                    error = "Metodo $method bloccato: proxy in modalità read-only."
                    hint = "Imposta MAGICSTORE_ALLOW_WRITE=1 solo quando sai cosa stai facendo."
                }
                continue
            }
            $upstreamUrl = $upstream + $request.RawUrl
            Write-Host "[proxy] Inoltro: $method $upstreamUrl" -ForegroundColor Gray
            try {
                $upstreamReq = [System.Net.HttpWebRequest]::Create($upstreamUrl)
                $upstreamReq.Method = $method
                $upstreamReq.Timeout = 60000
                $upstreamReq.ReadWriteTimeout = 60000
                $upstreamReq.KeepAlive = $true
                if ($request.Headers["Accept"]) { $upstreamReq.Headers.Add("Accept", $request.Headers["Accept"]) } else { $upstreamReq.Accept = "application/json" }
                if ($request.Headers["Accept-Language"]) { $upstreamReq.Headers.Add("Accept-Language", $request.Headers["Accept-Language"]) }
                if ($request.Headers["Content-Type"]) { $upstreamReq.ContentType = $request.Headers["Content-Type"] } else { $upstreamReq.ContentType = "application/json;charset=UTF-8" }
                $upstreamReq.Headers.Add("Authorization", "Bearer $authToken")
                if ($session.env) { $envHeader = $session.env } else { $envHeader = "D" }
                $upstreamReq.Headers.Add("msj-env", $envHeader)
                $upstreamReq.Headers.Add("Origin", $upstream)
                $upstreamReq.Headers.Add("Referer", "$upstream/D/app/")
                $upstreamReq.UserAgent = "MagicStoreAccelerator/0.1 (analisi interna)"
                $upstreamReq.Headers.Add("X-Request-ID", [System.Guid]::NewGuid().ToString())
                if ($session.tenantId) { $upstreamReq.Headers.Add("msj-tenant-id", $session.tenantId) }
                if (@("POST","PUT","PATCH") -contains $method) {
                    $reqBytes = Read-RequestBodyBytes $request
                    if ($reqBytes.Length -gt 0) {
                        $upstreamReq.ContentLength = $reqBytes.Length
                        $upStream = $upstreamReq.GetRequestStream()
                        $upStream.Write($reqBytes, 0, $reqBytes.Length)
                        $upStream.Close()
                    }
                }
                $upstreamRes = $upstreamReq.GetResponse()
                $response.StatusCode = [int]$upstreamRes.StatusCode
                $response.StatusDescription = $upstreamRes.StatusDescription
                foreach ($key in $upstreamRes.Headers.AllKeys) {
                    if ($null -eq $key) { continue }
                    $lower = $key.ToLower()
                    if (@("set-cookie","transfer-encoding","connection") -contains $lower) { continue }
                    $response.Headers.Add($key, $upstreamRes.Headers[$key])
                }
                $response.Headers.Add("Cache-Control", "no-store")
                $resStream = $upstreamRes.GetResponseStream()
                $outStream = $response.OutputStream
                $buffer = New-Object byte[] 8192
                while ($true) {
                    $read = $resStream.Read($buffer, 0, $buffer.Length)
                    if ($read -eq 0) { break }
                    $outStream.Write($buffer, 0, $read)
                }
                $outStream.Close()
                $resStream.Close()
                $upstreamRes.Close()
            }
            catch [System.Net.WebException] {
                Write-Host "[proxy] WebException: $($_.Exception.Message)" -ForegroundColor Red
                if ($_.Exception.Response) {
                    $errorRes = $_.Exception.Response
                    $response.StatusCode = [int]$errorRes.StatusCode
                    Write-Host "[proxy] Upstream status: $($errorRes.StatusCode)" -ForegroundColor Red
                    $errorStream = $errorRes.GetResponseStream()
                    $outStream = $response.OutputStream
                    $buffer = New-Object byte[] 8192
                    while ($true) {
                        $read = $errorStream.Read($buffer, 0, $buffer.Length)
                        if ($read -eq 0) { break }
                        $outStream.Write($buffer, 0, $read)
                    }
                    $outStream.Close()
                    $errorStream.Close()
                    $errorRes.Close()
                } else {
                    Send-JsonResponse $response 502 @{ error = $_.Exception.Message }
                }
            }
            catch {
                Write-Host "[proxy] Exception: $($_.Exception.Message)" -ForegroundColor Red
                Send-JsonResponse $response 502 @{ error = $_.Exception.Message }
            }
            continue
        }

        $served = Serve-StaticFile $response $path
        if (-not $served) { }

    } catch [System.Management.Automation.CommandInterruptionException] {
        Write-Host "`n[proxy] Interruzione da tastiera (CTRL+C). Arresto in corso..." -ForegroundColor Yellow
        break
    } catch {
        Write-Error $_
        try { Send-JsonResponse $response 500 @{ error = "Errore interno: $($_.Exception.Message)" } } catch {}
    }
}

try { $listener.Stop() } catch {}
Write-Host "`n==============================================" -ForegroundColor Cyan
Write-Host " DSMagic Standalone Proxy fermato." -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan