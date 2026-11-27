
# DrBulja — Automatic Chatbot Indexing
# Uses existing scripts/chatbot-sync.mjs
# Saves progress after every completed document.
# Never stores API secrets in checkpoint files.

$ErrorActionPreference = "Stop"

$site = "https://drbulja.chungg02.workers.dev"
$checkpoint = Join-Path $PSScriptRoot "chatbot-index-progress.json"
$projectRoot = Split-Path -Parent $PSScriptRoot

$collections = @(
    "posts",
    "pages",
    "products",
    "services"
)

$state = @{}

foreach ($collection in $collections) {
    $state[$collection] = @{
        afterId = ""
        done = $false
    }
}

# Load previous progress.
if (Test-Path $checkpoint) {
    $loaded = Get-Content $checkpoint -Raw | ConvertFrom-Json

    foreach ($collection in $collections) {
        $previous = $loaded.PSObject.Properties[$collection]

        if ($null -ne $previous) {
            $savedId = [string]$previous.Value.afterId

            if (
                $savedId -eq "" -or
                $savedId -match '^[A-Za-z0-9._:-]{1,128}$'
            ) {
                $state[$collection].afterId = $savedId
            } else {
                throw "Invalid saved cursor for $collection"
            }

            $state[$collection].done = (
                $previous.Value.done -eq $true
            )
        }
    }
}

function Save-Progress {
    $json = $state | ConvertTo-Json -Depth 5

    Set-Content `
        -Path $checkpoint `
        -Value $json `
        -Encoding UTF8
}

$secureToken = Read-Host "Nhap CHATBOT_SYNC_TOKEN" -AsSecureString

$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(
    $secureToken
)

try {
    $env:CHATBOT_SYNC_TOKEN = `
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)

    if (
        [Text.Encoding]::UTF8.GetByteCount(
            $env:CHATBOT_SYNC_TOKEN
        ) -lt 32
    ) {
        throw "CHATBOT_SYNC_TOKEN is missing or too short"
    }

    Push-Location $projectRoot

    try {
        foreach ($collection in $collections) {

            if ($state[$collection].done) {
                Write-Host "Skipping completed $collection" -ForegroundColor Green
                continue
            }

            Write-Host "`nIndexing $collection..." -ForegroundColor Cyan

            while (-not $state[$collection].done) {

                $arguments = @(
                    "scripts/chatbot-sync.mjs",
                    "--url", $site,
                    "--collection", $collection,
                    "--max-entries", "50",
                    "--chunk-limit", "4",
                    "--apply"
                )

                if ($state[$collection].afterId) {
                    $arguments += @(
                        "--after-id",
                        $state[$collection].afterId
                    )
                }

                $completedInBatch = 0
                $reachedEnd = $false

                & node @arguments 2>&1 | ForEach-Object {
                    $line = [string]$_
                    Write-Host $line

                    # Save cursor only after a full entry completed.
                    if (
                        $line -match '^\[(\d+)/(\d+)\]\s+([A-Za-z0-9._:-]+):'
                    ) {
                        $state[$collection].afterId = $Matches[3]
                        $completedInBatch++
                        Save-Progress
                    }

                    if ($line -match 'No more published entries') {
                        $reachedEnd = $true
                    }
                }

                if ($LASTEXITCODE -ne 0) {
                    throw (
                        "Indexing stopped in $collection. " +
                        "Last completed ID: " +
                        $state[$collection].afterId +
                        ". Run this script again to resume."
                    )
                }

                if ($reachedEnd) {
                    $state[$collection].done = $true
                    Save-Progress

                    Write-Host "$collection completed." -ForegroundColor Green
                    break
                }

                if ($completedInBatch -eq 0) {
                    throw "No progress made in $collection"
                }

                Write-Host (
                    "Batch finished: $completedInBatch documents. " +
                    "Continuing from " +
                    $state[$collection].afterId
                ) -ForegroundColor Yellow
            }
        }

        Write-Host "`nALL COLLECTIONS COMPLETED!" -ForegroundColor Green
    }
    finally {
        Pop-Location
    }
}
finally {
    Remove-Item Env:CHATBOT_SYNC_TOKEN -ErrorAction SilentlyContinue

    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
