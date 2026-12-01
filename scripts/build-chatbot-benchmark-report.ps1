param(
  [Parameter(Mandatory = $false)]
  [string]$Template = 'D:\DrBulja-Bang-token-30-cau-Chi-phi - Duy.xlsx',

  [Parameter(Mandatory = $false)]
  [string]$Results = 'reports\drbulja-chatbot-benchmark-gpt4o-vs-gpt6-luna-raw.json',

  [Parameter(Mandatory = $false)]
  [string]$QualityEvaluation = 'benchmarks\drbulja-chatbot-quality-evaluation.json',

  [Parameter(Mandatory = $false)]
  [string]$Output = 'reports\DrBulja-Bao-cao-token-30-cau-GPT4o-mini-vs-GPT6-Luna.xlsx'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$templatePath = [IO.Path]::GetFullPath($Template)
$resultsPath = [IO.Path]::GetFullPath((Join-Path $root $Results))
$qualityEvaluationPath = [IO.Path]::GetFullPath(
  (Join-Path $root $QualityEvaluation)
)
$outputPath = [IO.Path]::GetFullPath((Join-Path $root $Output))

if (-not (Test-Path -LiteralPath $templatePath)) {
  throw "Template not found: $templatePath"
}

if (-not (Test-Path -LiteralPath $resultsPath)) {
  throw "Benchmark results not found: $resultsPath"
}

if (-not (Test-Path -LiteralPath $qualityEvaluationPath)) {
  throw "Quality evaluation not found: $qualityEvaluationPath"
}

$benchmark = Get-Content -Raw -Encoding UTF8 -LiteralPath $resultsPath |
  ConvertFrom-Json
$qualityData = Get-Content -Raw -Encoding UTF8 `
  -LiteralPath $qualityEvaluationPath | ConvertFrom-Json

$gptModel = 'gpt-4o-mini'
$lunaModel = 'gpt-6-luna'
$allResults = @($benchmark.results)
$evaluations = @($qualityData.evaluations | Sort-Object number)

if ($evaluations.Count -ne 30) {
  throw "Expected 30 quality evaluations, found $($evaluations.Count)"
}

$evaluationByNumber = @{}
foreach ($evaluation in $evaluations) {
  $number = [int]$evaluation.number
  if ($number -lt 1 -or $number -gt 30) {
    throw "Invalid quality evaluation question number: $number"
  }
  if ($evaluationByNumber.ContainsKey($number)) {
    throw "Duplicate quality evaluation for question: $number"
  }
  $evaluationByNumber[$number] = $evaluation
}

for ($number = 1; $number -le 30; $number++) {
  if (-not $evaluationByNumber.ContainsKey($number)) {
    throw "Missing quality evaluation for question: $number"
  }
}

$gptQualityAverage = [Math]::Round(
  [double](($evaluations | Measure-Object gptScore -Average).Average),
  2
)
$lunaQualityAverage = [Math]::Round(
  [double](($evaluations | Measure-Object lunaScore -Average).Average),
  2
)
$gptQualityWins = @($evaluations | Where-Object {
  $_.winner -eq 'GPT-4o mini'
}).Count
$lunaQualityWins = @($evaluations | Where-Object {
  $_.winner -eq 'GPT-6 Luna'
}).Count
$qualityTieLabel = [Text.Encoding]::UTF8.GetString(
  [Convert]::FromBase64String('SMOyYQ==')
)
$qualityTies = @($evaluations | Where-Object {
  $_.winner -eq $qualityTieLabel
}).Count

function Get-ModelRows([string]$Model) {
  $rows = @($allResults | Where-Object { $_.model -eq $Model } |
    Sort-Object number)

  if ($rows.Count -ne 30) {
    throw "Expected 30 results for $Model, found $($rows.Count)"
  }

  for ($index = 0; $index -lt 30; $index++) {
    if ([int]$rows[$index].number -ne $index + 1) {
      throw "Missing or duplicate question $($index + 1) for $Model"
    }
  }

  return $rows
}

function Get-UsageValue($Row, [string]$Name) {
  if ($null -eq $Row.generation -or $null -eq $Row.generation.usage) {
    return 0
  }

  $value = $Row.generation.usage.$Name
  if ($null -eq $value) { return 0 }
  return [long]$value
}

$gptRows = @(Get-ModelRows $gptModel)
$lunaRows = @(Get-ModelRows $lunaModel)

$outputDirectory = Split-Path -Parent $outputPath
[IO.Directory]::CreateDirectory($outputDirectory) | Out-Null
Copy-Item -LiteralPath $templatePath -Destination $outputPath -Force

$invariant = [Globalization.CultureInfo]::InvariantCulture

function To-Invariant($Value) {
  if ($Value -is [double] -or $Value -is [decimal] -or $Value -is [single]) {
    return $Value.ToString('0.################', $invariant)
  }

  return ([long]$Value).ToString($invariant)
}

function Read-ZipXml($Archive, [string]$EntryName) {
  $entry = $Archive.GetEntry($EntryName)
  if ($null -eq $entry) { throw "Missing XLSX entry: $EntryName" }
  $document = [Xml.XmlDocument]::new()
  $document.PreserveWhitespace = $true
  $stream = $entry.Open()
  try { $document.Load($stream) } finally { $stream.Dispose() }
  return $document
}

function Write-ZipXml($Archive, [string]$EntryName, [Xml.XmlDocument]$Document) {
  $entry = $Archive.GetEntry($EntryName)
  if ($null -eq $entry) { throw "Missing XLSX entry: $EntryName" }
  $stream = $entry.Open()
  try {
    $stream.SetLength(0)
    $settings = [Xml.XmlWriterSettings]::new()
    $settings.Encoding = [Text.UTF8Encoding]::new($false)
    $settings.Indent = $false
    $settings.CloseOutput = $false
    $writer = [Xml.XmlWriter]::Create($stream, $settings)
    try { $Document.Save($writer) } finally { $writer.Dispose() }
  } finally {
    $stream.Dispose()
  }
}

function Write-NewZipXml($Archive, [string]$EntryName, [Xml.XmlDocument]$Document) {
  $existing = $Archive.GetEntry($EntryName)
  if ($null -ne $existing) { $existing.Delete() }
  $entry = $Archive.CreateEntry($EntryName)
  $stream = $entry.Open()
  try {
    $settings = [Xml.XmlWriterSettings]::new()
    $settings.Encoding = [Text.UTF8Encoding]::new($false)
    $settings.Indent = $false
    $settings.CloseOutput = $false
    $writer = [Xml.XmlWriter]::Create($stream, $settings)
    try { $Document.Save($writer) } finally { $writer.Dispose() }
  } finally {
    $stream.Dispose()
  }
}

$fileStream = [IO.File]::Open(
  $outputPath,
  [IO.FileMode]::Open,
  [IO.FileAccess]::ReadWrite,
  [IO.FileShare]::None
)

try {
  $archive = [IO.Compression.ZipArchive]::new(
    $fileStream,
    [IO.Compression.ZipArchiveMode]::Update,
    $false
  )

  try {
    $sheet = Read-ZipXml $archive 'xl/worksheets/sheet1.xml'
    $namespace = [Xml.XmlNamespaceManager]::new($sheet.NameTable)
    $namespace.AddNamespace(
      'm',
      'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    )

    function Set-CellValue([string]$Reference, $Value) {
      $cell = $sheet.SelectSingleNode("//m:c[@r='$Reference']", $namespace)
      if ($null -eq $cell) { throw "Missing template cell: $Reference" }
      $node = $cell.SelectSingleNode('m:v', $namespace)
      if ($null -eq $node) {
        $node = $sheet.CreateElement(
          'v',
          'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
        )
        $cell.AppendChild($node) | Out-Null
      }
      $node.InnerText = To-Invariant $Value
    }

    $gptInput = [long]0
    $gptOutput = [long]0
    $gptTotal = [long]0
    $lunaInput = [long]0
    $lunaOutput = [long]0
    $lunaTotal = [long]0

    for ($index = 0; $index -lt 30; $index++) {
      $row = $index + 6
      $gptPrompt = Get-UsageValue $gptRows[$index] 'promptTokens'
      $gptCompletion = Get-UsageValue $gptRows[$index] 'completionTokens'
      $gptCombined = Get-UsageValue $gptRows[$index] 'totalTokens'
      $lunaPrompt = Get-UsageValue $lunaRows[$index] 'promptTokens'
      $lunaCompletion = Get-UsageValue $lunaRows[$index] 'completionTokens'
      $lunaCombined = Get-UsageValue $lunaRows[$index] 'totalTokens'

      Set-CellValue "B$row" $gptPrompt
      Set-CellValue "C$row" $gptCompletion
      Set-CellValue "D$row" $gptCombined
      Set-CellValue "E$row" $lunaPrompt
      Set-CellValue "F$row" $lunaCompletion
      Set-CellValue "G$row" $lunaCombined

      $gptInput += $gptPrompt
      $gptOutput += $gptCompletion
      $gptTotal += $gptCombined
      $lunaInput += $lunaPrompt
      $lunaOutput += $lunaCompletion
      $lunaTotal += $lunaCombined
    }

    Set-CellValue 'B36' $gptInput
    Set-CellValue 'C36' $gptOutput
    Set-CellValue 'D36' $gptTotal
    Set-CellValue 'E36' $lunaInput
    Set-CellValue 'F36' $lunaOutput
    Set-CellValue 'G36' $lunaTotal

    # Use current official OpenAI standard prices while preserving the
    # user-provided template's exchange-rate assumption.
    $gptInputPrice = 0.15
    $gptOutputPrice = 0.6
    $lunaInputPrice = 0.1
    $lunaOutputPrice = 0.5
    $exchangeRate = 26010
    $gptInputUsd = $gptInput * $gptInputPrice / 1000000
    $gptOutputUsd = $gptOutput * $gptOutputPrice / 1000000
    $lunaInputUsd = $lunaInput * $lunaInputPrice / 1000000
    $lunaOutputUsd = $lunaOutput * $lunaOutputPrice / 1000000
    $gptListedUsd = $gptInputUsd + $gptOutputUsd
    $lunaListedUsd = $lunaInputUsd + $lunaOutputUsd
    $gptAfterFreeUsd = $gptListedUsd
    $lunaAfterFreeUsd = $lunaListedUsd

    Set-CellValue 'D40' $gptInputPrice
    Set-CellValue 'E40' $lunaInputPrice
    Set-CellValue 'D41' $gptOutputPrice
    Set-CellValue 'E41' $lunaOutputPrice
    Set-CellValue 'D43' $gptInputUsd
    Set-CellValue 'E43' $lunaInputUsd
    Set-CellValue 'D44' $gptOutputUsd
    Set-CellValue 'E44' $lunaOutputUsd
    Set-CellValue 'D45' $gptListedUsd
    Set-CellValue 'E45' $lunaListedUsd
    Set-CellValue 'D46' ($gptListedUsd * $exchangeRate)
    Set-CellValue 'E46' ($lunaListedUsd * $exchangeRate)
    Set-CellValue 'D47' 0
    Set-CellValue 'E47' 0
    Set-CellValue 'D48' 0
    Set-CellValue 'E48' 0
    Set-CellValue 'D49' $gptAfterFreeUsd
    Set-CellValue 'E49' $lunaAfterFreeUsd
    Set-CellValue 'D50' ($gptAfterFreeUsd * $exchangeRate)
    Set-CellValue 'E50' ($lunaAfterFreeUsd * $exchangeRate)
    Set-CellValue 'D52' (
      ($gptAfterFreeUsd + $lunaAfterFreeUsd) * $exchangeRate
    )

    Write-ZipXml $archive 'xl/worksheets/sheet1.xml' $sheet

    $strings = Read-ZipXml $archive 'xl/sharedStrings.xml'
    $stringsNamespace = [Xml.XmlNamespaceManager]::new($strings.NameTable)
    $stringsNamespace.AddNamespace(
      'm',
      'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    )

    function Set-SharedString([int]$Index, [string]$Value) {
      $items = @($strings.SelectNodes('//m:si', $stringsNamespace))
      if ($Index -lt 0 -or $Index -ge $items.Count) {
        throw "Missing shared string index: $Index"
      }
      $text = $items[$Index].SelectSingleNode('m:t', $stringsNamespace)
      if ($null -eq $text) {
        throw "Shared string $Index is not a plain text value"
      }
      $text.InnerText = $Value
    }

    function Decode-Utf8([string]$Base64) {
      return [Text.Encoding]::UTF8.GetString(
        [Convert]::FromBase64String($Base64)
      )
    }

    Set-SharedString 3 'GPT-6 Luna (reasoning: low)'
    Set-SharedString 12 (Decode-Utf8 'VOG7tyBnacOhIFVTRC9WTkQgZMO5bmcgdGhlbyBt4bqrdQ==')
    Set-SharedString 17 (Decode-Utf8 'SOG6oW4gbeG7qWMgbWnhu4VuIHBow60gw6FwIGThu6VuZyAoVVNEKQ==')
    Set-SharedString 18 (Decode-Utf8 'R2nDoSB0cuG7iyBtaeG7hW4gcGjDrSDDoXAgZOG7pW5nIChVU0Qp')
    Set-SharedString 23 (Decode-Utf8 'VHLhuqMgcGjDrSBBUEk=')
    Set-SharedString 25 (Decode-Utf8 'R2nhuqMgxJHhu4tuaDogdG/DoG4gYuG7mSBpbnB1dCB0w61uaCB0aGVvIGdpw6EgdGjGsOG7nW5nLCBjaMawYSB0w6FjaCBjYWNoZWQgaW5wdXQ7IGtow7RuZyBn4buTbSB0aHXhur8sIHBow60gbmfDom4gaMOgbmcgaG/hurdjIGPDoWMgbMaw4bujdCBn4buNaSBuZ2/DoGkgYmVuY2htYXJrLg==')
    Set-SharedString 26 (Decode-Utf8 'R1BULTYgTHVuYSDEkcaw4bujYyBjaOG6oXkgduG7m2kgcmVhc29uaW5nX2VmZm9ydD1sb3cuIEtow7RuZyDDoXAgZOG7pW5nIGjhuqFuIG3hu6ljIG1p4buFbiBwaMOtIHRyb25nIGLhuqNuZyB0w61uaC4=')
    Set-SharedString 28 (Decode-Utf8 'Tmd14buTbiDEkcahbiBnacOhIEdQVC02IEx1bmE6IGh0dHBzOi8vZGV2ZWxvcGVycy5vcGVuYWkuY29tL2FwaS9kb2NzL21vZGVscy9ncHQtNi1sdW5h')
    Set-SharedString 29 (Decode-Utf8 'Q+G6pXUgaMOsbmggcmVhc29uaW5nOiBodHRwczovL2RldmVsb3BlcnMub3BlbmFpLmNvbS9hcGkvZG9jcy9ndWlkZXMvcmVhc29uaW5n')
    Set-SharedString 30 (Decode-Utf8 'VOG7tyBnacOhIHF1eSDEkeG7lWkgZ2nhu68gdGhlbyBt4bqrdSBuZ8aw4budaSBkw7luZyBjdW5nIGPhuqVwOiAyNi4wMTAgVk5EL1VTRC4=')
    Write-ZipXml $archive 'xl/sharedStrings.xml' $strings

    # Add a second worksheet with the complete side-by-side answers and the
    # expert quality assessment for every question.
    $spreadsheetNamespace =
      'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    $detail = [Xml.XmlDocument]::new()
    $detail.PreserveWhitespace = $true
    $detail.AppendChild(
      $detail.CreateXmlDeclaration('1.0', 'UTF-8', 'yes')
    ) | Out-Null
    $detailRoot = $detail.CreateElement(
      'worksheet',
      $spreadsheetNamespace
    )
    $detail.AppendChild($detailRoot) | Out-Null

    function Add-DetailElement($Parent, [string]$Name) {
      $element = $detail.CreateElement($Name, $spreadsheetNamespace)
      $Parent.AppendChild($element) | Out-Null
      return $element
    }

    function Clean-CellText($Value) {
      $text = if ($null -eq $Value) { '' } else { [string]$Value }
      $text = [Text.RegularExpressions.Regex]::Replace(
        $text,
        '[\x00-\x08\x0B\x0C\x0E-\x1F]',
        ''
      )
      if ($text.Length -gt 32767) {
        return $text.Substring(0, 32764) + '...'
      }
      return $text
    }

    function Add-TextCell(
      $Row,
      [string]$Reference,
      $Value,
      [int]$Style = 27
    ) {
      $cell = Add-DetailElement $Row 'c'
      $cell.SetAttribute('r', $Reference)
      $cell.SetAttribute('s', [string]$Style)
      $cell.SetAttribute('t', 'inlineStr')
      $inline = Add-DetailElement $cell 'is'
      $textNode = Add-DetailElement $inline 't'
      $space = $detail.CreateAttribute(
        'xml',
        'space',
        'http://www.w3.org/XML/1998/namespace'
      )
      $space.Value = 'preserve'
      $textNode.Attributes.Append($space) | Out-Null
      $textNode.InnerText = Clean-CellText $Value
    }

    function Add-NumberCell(
      $Row,
      [string]$Reference,
      $Value,
      [int]$Style = 10
    ) {
      $cell = Add-DetailElement $Row 'c'
      $cell.SetAttribute('r', $Reference)
      $cell.SetAttribute('s', [string]$Style)
      $valueNode = Add-DetailElement $cell 'v'
      $valueNode.InnerText = To-Invariant $Value
    }

    function Format-Sources($Result) {
      if ($null -eq $Result.sources) { return '' }
      $lines = @($Result.sources | ForEach-Object {
        $id = if ($null -eq $_.id) { '?' } else { [string]$_.id }
        $title = if ($null -eq $_.title) { '' } else { [string]$_.title }
        $url = if ($null -eq $_.url) { '' } else { [string]$_.url }
        "[$id] $title`n$url".Trim()
      })
      return $lines -join "`n`n"
    }

    $dimension = Add-DetailElement $detailRoot 'dimension'
    $dimension.SetAttribute('ref', 'A1:O33')
    $views = Add-DetailElement $detailRoot 'sheetViews'
    $view = Add-DetailElement $views 'sheetView'
    $view.SetAttribute('workbookViewId', '0')
    $pane = Add-DetailElement $view 'pane'
    $pane.SetAttribute('ySplit', '2')
    $pane.SetAttribute('topLeftCell', 'A3')
    $pane.SetAttribute('activePane', 'bottomLeft')
    $pane.SetAttribute('state', 'frozen')
    $format = Add-DetailElement $detailRoot 'sheetFormatPr'
    $format.SetAttribute('defaultRowHeight', '15')
    $columns = Add-DetailElement $detailRoot 'cols'
    $columnWidths = @(
      6, 42, 72, 72, 46, 46, 15, 15, 18, 18, 24, 14, 14, 18, 76
    )
    for ($columnIndex = 0; $columnIndex -lt $columnWidths.Count; $columnIndex++) {
      $column = Add-DetailElement $columns 'col'
      $column.SetAttribute('min', [string]($columnIndex + 1))
      $column.SetAttribute('max', [string]($columnIndex + 1))
      $column.SetAttribute('width', [string]$columnWidths[$columnIndex])
      $column.SetAttribute('customWidth', '1')
    }

    $sheetData = Add-DetailElement $detailRoot 'sheetData'
    $titleRow = Add-DetailElement $sheetData 'row'
    $titleRow.SetAttribute('r', '1')
    $titleRow.SetAttribute('ht', '30')
    $titleRow.SetAttribute('customHeight', '1')
    Add-TextCell $titleRow 'A1' (
      Decode-Utf8 'Q0hJIFRJ4bq+VCAzMCBDw4JVIFRS4bqiIEzhu5xJIFbDgCDEkMOBTkggR0nDgSBDSOG6pFQgTMav4buiTkc='
    ) 1

    $headerRow = Add-DetailElement $sheetData 'row'
    $headerRow.SetAttribute('r', '2')
    $headerRow.SetAttribute('ht', '42')
    $headerRow.SetAttribute('customHeight', '1')
    $headers = @(
      'U1RU',
      'Q8OidSBo4buPaQ==',
      'R1BULTRvIG1pbmkg4oCUIEPDonUgdHLhuqMgbOG7nWk=',
      'R1BULTYgTHVuYSDigJQgQ8OidSB0cuG6oyBs4budaQ==',
      'R1BULTRvIG1pbmkg4oCUIE5ndeG7k24=',
      'R1BULTYgTHVuYSDigJQgTmd14buTbg==',
      'R1BUIHThu5VuZyB0b2tlbg==',
      'THVuYSB04buVbmcgdG9rZW4=',
      'R1BUIHRo4budaSBnaWFuIChnacOieSk=',
      'THVuYSB0aOG7nWkgZ2lhbiAoZ2nDonkp',
      'VHLhuqFuZyB0aMOhaQ==',
      'xJBp4buDbSBHUFQgKDHigJM1KQ==',
      'xJBp4buDbSBMdW5hICgx4oCTNSk=',
      'TW9kZWwgdOG7kXQgaMahbg==',
      'Tmjhuq1uIHjDqXQgc28gc8Ohbmg='
    )
    $columnNames = @(
      'A','B','C','D','E','F','G','H','I','J','K','L','M','N','O'
    )
    for ($headerIndex = 0; $headerIndex -lt $headers.Count; $headerIndex++) {
      Add-TextCell $headerRow "$($columnNames[$headerIndex])2" (
        Decode-Utf8 $headers[$headerIndex]
      ) 3
    }

    for ($index = 0; $index -lt 30; $index++) {
      $rowNumber = $index + 3
      $gptResult = $gptRows[$index]
      $lunaResult = $lunaRows[$index]
      $row = Add-DetailElement $sheetData 'row'
      $row.SetAttribute('r', [string]$rowNumber)
      $row.SetAttribute('ht', '240')
      $row.SetAttribute('customHeight', '1')
      Add-NumberCell $row "A$rowNumber" ($index + 1) 9
      Add-TextCell $row "B$rowNumber" $gptResult.question
      Add-TextCell $row "C$rowNumber" $gptResult.answer
      Add-TextCell $row "D$rowNumber" $lunaResult.answer
      Add-TextCell $row "E$rowNumber" (Format-Sources $gptResult)
      Add-TextCell $row "F$rowNumber" (Format-Sources $lunaResult)
      Add-NumberCell $row "G$rowNumber" (
        Get-UsageValue $gptResult 'totalTokens'
      )
      Add-NumberCell $row "H$rowNumber" (
        Get-UsageValue $lunaResult 'totalTokens'
      )
      Add-NumberCell $row "I$rowNumber" (
        [Math]::Round(([double]$gptResult.wallDurationMs / 1000), 3)
      )
      Add-NumberCell $row "J$rowNumber" (
        [Math]::Round(([double]$lunaResult.wallDurationMs / 1000), 3)
      )
      $gptStatus = if ($null -eq $gptResult.generation.status) {
        'unknown'
      } else {
        [string]$gptResult.generation.status
      }
      $lunaStatus = if ($null -eq $lunaResult.generation.status) {
        'unknown'
      } else {
        [string]$lunaResult.generation.status
      }
      Add-TextCell $row "K$rowNumber" (
        "GPT: $gptStatus`nLuna: $lunaStatus"
      )
      $evaluation = $evaluationByNumber[$index + 1]
      Add-NumberCell $row "L$rowNumber" ([double]$evaluation.gptScore) 10
      Add-NumberCell $row "M$rowNumber" ([double]$evaluation.lunaScore) 10
      Add-TextCell $row "N$rowNumber" $evaluation.winner
      Add-TextCell $row "O$rowNumber" $evaluation.comparison
    }

    $summaryRow = Add-DetailElement $sheetData 'row'
    $summaryRow.SetAttribute('r', '33')
    $summaryRow.SetAttribute('ht', '72')
    $summaryRow.SetAttribute('customHeight', '1')
    Add-TextCell $summaryRow 'A33' (
      Decode-Utf8 'VOG7lE5HIEjhu6JQIFRSVU5HIELDjE5IIDMwIEPDglU='
    ) 3
    Add-NumberCell $summaryRow 'L33' $gptQualityAverage 10
    Add-NumberCell $summaryRow 'M33' $lunaQualityAverage 10
    $winnerSummary = Decode-Utf8 `
      'R1BUIHRo4bqvbmc6IHswfQpMdW5hIHRo4bqvbmc6IHsxfQpIw7JhOiB7Mn0='
    Add-TextCell $summaryRow 'N33' (
      $winnerSummary -f $gptQualityWins, $lunaQualityWins, $qualityTies
    ) 3
    Add-TextCell $summaryRow 'O33' (
      Decode-Utf8 'Q2jhuqVtIHRoZW8gNCB0acOqdSBjaMOtOiBjaMOtbmggeMOhYyBr4bu5IHRodeG6rXQvdMOtbmggdG/DoW47IMSR4bqneSDEkeG7pyB2w6AgxJHDum5nIHRy4buNbmcgdMOibTsgYsOhbSBuZ3Xhu5NuLCBraMO0bmcgc3V5IGRp4buFbjsgcsO1IHLDoG5nIHbDoCBuw6p1IMSRw7puZyBnaeG7m2kgaOG6oW4u'
    ) 3

    $autoFilter = Add-DetailElement $detailRoot 'autoFilter'
    $autoFilter.SetAttribute('ref', 'A2:O32')
    $mergeCells = Add-DetailElement $detailRoot 'mergeCells'
    $mergeCells.SetAttribute('count', '1')
    $mergeCell = Add-DetailElement $mergeCells 'mergeCell'
    $mergeCell.SetAttribute('ref', 'A1:O1')
    $margins = Add-DetailElement $detailRoot 'pageMargins'
    $margins.SetAttribute('left', '0.25')
    $margins.SetAttribute('right', '0.25')
    $margins.SetAttribute('top', '0.5')
    $margins.SetAttribute('bottom', '0.5')
    $margins.SetAttribute('header', '0.2')
    $margins.SetAttribute('footer', '0.2')
    Write-NewZipXml $archive 'xl/worksheets/sheet2.xml' $detail

    $contentTypes = Read-ZipXml $archive '[Content_Types].xml'
    $contentNamespace = [Xml.XmlNamespaceManager]::new(
      $contentTypes.NameTable
    )
    $contentNamespace.AddNamespace(
      'c',
      'http://schemas.openxmlformats.org/package/2006/content-types'
    )
    $sheetOverride = $contentTypes.SelectSingleNode(
      "//c:Override[@PartName='/xl/worksheets/sheet2.xml']",
      $contentNamespace
    )
    if ($null -eq $sheetOverride) {
      $sheetOverride = $contentTypes.CreateElement(
        'Override',
        'http://schemas.openxmlformats.org/package/2006/content-types'
      )
      $sheetOverride.SetAttribute(
        'PartName',
        '/xl/worksheets/sheet2.xml'
      )
      $sheetOverride.SetAttribute(
        'ContentType',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'
      )
      $contentTypes.DocumentElement.AppendChild($sheetOverride) | Out-Null
    }
    Write-ZipXml $archive '[Content_Types].xml' $contentTypes

    $relationships = Read-ZipXml $archive 'xl/_rels/workbook.xml.rels'
    $relationshipNamespace = [Xml.XmlNamespaceManager]::new(
      $relationships.NameTable
    )
    $relationshipNamespace.AddNamespace(
      'r',
      'http://schemas.openxmlformats.org/package/2006/relationships'
    )
    $detailRelationship = $relationships.SelectSingleNode(
      "//r:Relationship[@Target='worksheets/sheet2.xml']",
      $relationshipNamespace
    )
    if ($null -eq $detailRelationship) {
      $ids = @($relationships.SelectNodes(
        '//r:Relationship',
        $relationshipNamespace
      ) | ForEach-Object {
        [int]([string]$_.Id -replace '^rId', '')
      })
      $nextId = if ($ids.Count -eq 0) { 1 } else {
        ([Linq.Enumerable]::Max([int[]]$ids)) + 1
      }
      $detailRelationship = $relationships.CreateElement(
        'Relationship',
        'http://schemas.openxmlformats.org/package/2006/relationships'
      )
      $detailRelationship.SetAttribute('Id', "rId$nextId")
      $detailRelationship.SetAttribute(
        'Type',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet'
      )
      $detailRelationship.SetAttribute(
        'Target',
        'worksheets/sheet2.xml'
      )
      $relationships.DocumentElement.AppendChild(
        $detailRelationship
      ) | Out-Null
    }
    $detailRelationshipId = [string]$detailRelationship.Id
    Write-ZipXml $archive 'xl/_rels/workbook.xml.rels' $relationships

    $workbook = Read-ZipXml $archive 'xl/workbook.xml'
    $workbookNamespace = [Xml.XmlNamespaceManager]::new($workbook.NameTable)
    $workbookNamespace.AddNamespace('m', $spreadsheetNamespace)
    $calculation = $workbook.SelectSingleNode('//m:calcPr', $workbookNamespace)
    if ($null -ne $calculation) {
      $calculation.SetAttribute('calcMode', 'auto')
      $calculation.SetAttribute('fullCalcOnLoad', '1')
      $calculation.SetAttribute('forceFullCalc', '1')
    }
    $sheetName = Decode-Utf8 'Q2hpIHRp4bq/dCBjw6J1IHRy4bqjIGzhu51p'
    $workbookSheets = $workbook.SelectSingleNode(
      '//m:sheets',
      $workbookNamespace
    )
    $detailSheet = $workbook.SelectSingleNode(
      "//m:sheet[@name='$sheetName']",
      $workbookNamespace
    )
    if ($null -eq $detailSheet) {
      $detailSheet = $workbook.CreateElement(
        'sheet',
        $spreadsheetNamespace
      )
      $detailSheet.SetAttribute('name', $sheetName)
      $detailSheet.SetAttribute('sheetId', '2')
      $relationshipAttribute = $workbook.CreateAttribute(
        'r',
        'id',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
      )
      $relationshipAttribute.Value = $detailRelationshipId
      $detailSheet.Attributes.Append($relationshipAttribute) | Out-Null
      $workbookSheets.AppendChild($detailSheet) | Out-Null
    }
    Write-ZipXml $archive 'xl/workbook.xml' $workbook

    $app = Read-ZipXml $archive 'docProps/app.xml'
    $appNamespace = [Xml.XmlNamespaceManager]::new($app.NameTable)
    $appNamespace.AddNamespace(
      'e',
      'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties'
    )
    $appNamespace.AddNamespace(
      'vt',
      'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes'
    )
    $headingCount = $app.SelectSingleNode(
      '//e:HeadingPairs/vt:vector/vt:variant/vt:i4',
      $appNamespace
    )
    if ($null -ne $headingCount) { $headingCount.InnerText = '2' }
    $titles = $app.SelectSingleNode(
      '//e:TitlesOfParts/vt:vector',
      $appNamespace
    )
    if ($null -ne $titles) {
      $existingTitle = @($titles.SelectNodes('vt:lpstr', $appNamespace) |
        Where-Object { $_.InnerText -eq $sheetName })
      if ($existingTitle.Count -eq 0) {
        $title = $app.CreateElement(
          'vt',
          'lpstr',
          'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes'
        )
        $title.InnerText = $sheetName
        $titles.AppendChild($title) | Out-Null
      }
      $titles.SetAttribute('size', [string]$titles.ChildNodes.Count)
    }
    Write-ZipXml $archive 'docProps/app.xml' $app
  } finally {
    $archive.Dispose()
  }
} finally {
  $fileStream.Dispose()
}

$incomplete = @($allResults | Where-Object {
  -not $_.ok -or
  $null -eq $_.generation -or
  $_.generation.usageComplete -ne $true
})

[PSCustomObject]@{
  Output = $outputPath
  Rows = $allResults.Count
  IncompleteRows = $incomplete.Count
  GptInputTokens = $gptInput
  GptOutputTokens = $gptOutput
  GptTotalTokens = $gptTotal
  LunaInputTokens = $lunaInput
  LunaOutputTokens = $lunaOutput
  LunaTotalTokens = $lunaTotal
  GptQualityAverage = $gptQualityAverage
  LunaQualityAverage = $lunaQualityAverage
  GptQualityWins = $gptQualityWins
  LunaQualityWins = $lunaQualityWins
  QualityTies = $qualityTies
} | Format-List
