# DrBulja multilingual chatbot indexing.
# Indexes every active locale and saves a resumable cursor after each entry.

$ErrorActionPreference = "Stop"

$site = "https://drbulja.chungg02.workers.dev"
$checkpoint = Join-Path $PSScriptRoot "chatbot-index-progress-locales.json"
$projectRoot = Split-Path -Parent $PSScriptRoot
$locales = @("en", "fr", "de", "es", "ja", "ko", "zh")
$collections = @("pages", "posts", "products", "services")
$state = @{}

foreach ($locale in $locales) {
    $state[$locale] = @{}

    foreach ($collection in $collections) {
        $state[$locale][$collection] = @{
            afterId = ""
            done = $false
        }
    }
}

if (Test-Path $checkpoint) {
    $loaded = Get-Content $checkpoint -Raw | ConvertFrom-Json

    foreach ($locale in $locales) {
        $savedLocale = $loaded.PSObject.Properties[$locale]
        if ($null -eq $savedLocale) { continue }

        foreach ($collection in $collections) {
            $savedCollection = $savedLocale.Value.PSObject.Properties[$collection]
            if ($null -eq $savedCollection) { continue }

            $savedId = [string]$savedCollection.Value.afterId
            if ($savedId -ne "" -and $savedId -notmatch '^[A-Za-z0-9._:-]{1,128}$') {
                throw "Invalid saved cursor for $locale/$collection"
            }

            $state[$locale][$collection].afterId = $savedId
            $state[$locale][$collection].done = ($savedCollection.Value.done -eq $true)
        }
    }
}

function Save-Progress {
    $state | ConvertTo-Json -Depth 8 | Set-Content -Path $checkpoint -Encoding UTF8
}

$secureToken = Read-Host "Nhap CHATBOT_SYNC_TOKEN" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)

try {
    $env:CHATBOT_SYNC_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)

    if ([Text.Encoding]::UTF8.GetByteCount($env:CHATBOT_SYNC_TOKEN) -lt 32) {
        throw "CHATBOT_SYNC_TOKEN is missing or too short"
    }

    Push-Location $projectRoot

    try {
        foreach ($locale in $locales) {
            foreach ($collection in $collections) {
                $cursor = $state[$locale][$collection]

                if ($cursor.done) {
                    Write-Host "Skipping completed $locale/$collection" -ForegroundColor Green
                    continue
                }

                Write-Host "`nIndexing $locale/$collection..." -ForegroundColor Cyan

                while (-not $cursor.done) {
                    $arguments = @(
                        "scripts/chatbot-sync.mjs",
                        "--url", $site,
                        "--locale", $locale,
                        "--collection", $collection,
                        "--max-entries", "50",
                        "--chunk-limit", "4",
                        "--apply"
                    )

                    if ($cursor.afterId) {
                        $arguments += @("--after-id", $cursor.afterId)
                    }

                    $completedInBatch = 0
                    $reachedEnd = $false

                    & node @arguments 2>&1 | ForEach-Object {
                        $line = [string]$_
                        Write-Host $line

                        if ($line -match '^\[(\d+)/(\d+)\]\s+([A-Za-z0-9._:-]+):') {
                            $cursor.afterId = $Matches[3]
                            $completedInBatch++
                            Save-Progress
                        }

                        if ($line -match 'No more published entries') {
                            $reachedEnd = $true
                        }
                    }

                    if ($LASTEXITCODE -ne 0) {
                        throw "Indexing stopped at $locale/$collection after '$($cursor.afterId)'. Run the script again to resume."
                    }

                    if ($reachedEnd) {
                        $cursor.done = $true
                        Save-Progress
                        Write-Host "$locale/$collection completed." -ForegroundColor Green
                        break
                    }

                    if ($completedInBatch -eq 0) {
                        throw "No progress made in $locale/$collection"
                    }
                }
            }
        }

        Write-Host "`nALL CHATBOT LOCALES COMPLETED!" -ForegroundColor Green
    }
    finally {
        Pop-Location
    }
}
finally {
    Remove-Item Env:CHATBOT_SYNC_TOKEN -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
