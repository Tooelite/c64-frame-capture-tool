[CmdletBinding()]
param(
    [string]$StartupLog
)

$ErrorActionPreference = 'Stop'

function Write-StartupLog([string]$Message) {
    if ([string]::IsNullOrWhiteSpace($StartupLog)) { return }
    try {
        $line = "[$([DateTime]::Now.ToString('o'))] $Message`r`n"
        [IO.File]::AppendAllText($StartupLog, $line, [Text.Encoding]::UTF8)
    }
    catch { }
}

trap {
    $fatal = ($_ | Out-String).Trim()
    Write-StartupLog "FATAL GUI START ERROR: $fatal"
    try {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
        [System.Windows.Forms.MessageBox]::Show(
            "C64 Frame Capture could not be started.`r`n`r`n$fatal`r`n`r`nLog: $StartupLog",
            'C64 Frame Capture - Startup error',
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Error
        ) | Out-Null
    }
    catch { }
    [Environment]::ExitCode = 1
    exit 1
}

Write-StartupLog 'PowerShell GUI process entered.'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
Write-StartupLog 'WinForms assemblies loaded.'

$ThemePath = Join-Path $PSScriptRoot 'ui-theme.ps1'
. $ThemePath

$AppRoot = Split-Path -Parent $PSScriptRoot
$NodeVersion = '24.18.0'
$RomdevtoolsVersion = '0.87.1'
$RomdevCoreViceVersion = '0.10.0'
$CaptureWatchdogSeconds = 120
$NodeExe = Join-Path $AppRoot "runtime\node-v$NodeVersion-win-x64\node.exe"
$ReadyFile = Join-Path $AppRoot 'runtime\READY.txt'
$Worker = Join-Path $PSScriptRoot 'capture-worker.mjs'
$SetupScript = Join-Path $PSScriptRoot 'Setup-Runtime.ps1'
$RuntimeCheck = Join-Path $PSScriptRoot 'runtime-check.mjs'
$RuntimeCheckLog = Join-Path $AppRoot 'runtime\runtime-check-last.json'
$script:CaptureRunning = $false
$script:ConfigPath = $null
$script:CaptureTimer = $null
$script:CaptureFinalized = $false
$script:LastCaptureLogPath = $null
$script:LastManifestPath = $null
$script:LastIncompletePath = $null
$script:LastWorkerError = $null
$script:LastWorkerStderr = New-Object System.Collections.Generic.List[string]
$script:LastFailureDetails = $null
$script:CaptureStartedAt = $null
$script:CaptureCurrent = 0
$script:CaptureTotal = 0
$script:CaptureLastFrame = 0
$script:CaptureLastFilename = ''
$script:CaptureLastProgressLog = 0
$script:CaptureStatusPath = $null
$script:CaptureCancelPath = $null
$script:CaptureStatusSequence = 0
$script:CaptureTerminalType = $null
$script:CaptureTerminalRecord = $null
$script:CaptureLastStatusAt = $null
$script:CaptureWorkerPid = 0
$script:CaptureWatchdogTriggered = $false


$LocaleRoot = Join-Path $PSScriptRoot 'locales'
$SettingsPath = Join-Path $AppRoot 'settings.json'
$IconPath = Join-Path $AppRoot 'assets\app-icon.ico'
$IconPngPath = Join-Path $AppRoot 'assets\app-icon.png'
$script:Language = 'en'
$script:Strings = $null
$script:FallbackStrings = $null
$script:LanguageChangeInternal = $false

function Read-LocaleResource([string]$Code) {
    $path = Join-Path $LocaleRoot "$Code.json"
    $json = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
    return ($json | ConvertFrom-Json)
}

function Load-Locale([string]$Code) {
    if ($Code -notin @('en', 'de')) { $Code = 'en' }
    try {
        $script:FallbackStrings = Read-LocaleResource 'en'
        $script:Strings = if ($Code -eq 'en') { $script:FallbackStrings } else { Read-LocaleResource $Code }
        $script:Language = $Code
    }
    catch {
        if ($Code -ne 'en') {
            $script:FallbackStrings = Read-LocaleResource 'en'
            $script:Strings = $script:FallbackStrings
            $script:Language = 'en'
            return
        }
        $path = Join-Path $LocaleRoot 'en.json'
        throw "Locale file could not be loaded: $path`r`n$($_.Exception.Message)"
    }
}

function Get-UiText([string]$Key, [string]$Fallback = '') {
    foreach ($resource in @($script:Strings, $script:FallbackStrings)) {
        if ($null -eq $resource) { continue }
        $property = $resource.PSObject.Properties[$Key]
        if ($null -ne $property -and -not [string]::IsNullOrWhiteSpace([string]$property.Value)) {
            return [string]$property.Value
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($Fallback)) { return $Fallback }
    return $Key
}

function Format-UiText([string]$Key, [object[]]$Arguments) {
    $template = Get-UiText $Key
    if ($null -eq $Arguments -or $Arguments.Count -eq 0) { return $template }
    return ($template -f $Arguments)
}

function Read-UserSettings {
    if (-not (Test-Path $SettingsPath -PathType Leaf)) { return }
    try {
        $json = [IO.File]::ReadAllText($SettingsPath, [Text.Encoding]::UTF8)
        $settings = $json | ConvertFrom-Json
        if ([string]$settings.language -in @('en', 'de')) {
            $script:Language = [string]$settings.language
        }
    }
    catch { }
}

function Save-UserSettings {
    try {
        $settings = [ordered]@{ language = $script:Language }
        $json = ($settings | ConvertTo-Json) + "`r`n"
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [IO.File]::WriteAllText($SettingsPath, $json, $utf8NoBom)
    }
    catch { }
}

Read-UserSettings
Load-Locale $script:Language

function Add-Log([string]$Text) {
    if ([string]::IsNullOrWhiteSpace($Text)) { return }
    if ($null -eq $txtLog -or $txtLog.IsDisposed) { return }
    $txtLog.AppendText("$Text`r`n")
    $txtLog.SelectionStart = $txtLog.TextLength
    $txtLog.ScrollToCaret()
}

function Set-ControlsEnabled([bool]$Enabled) {
    foreach ($control in @(
        $txtPrg, $txtOutput, $txtSys, $numStart, $numEnd, $numBasic,
        $numPostSysOffset, $chkOverwrite, $btnPrg, $btnOutput, $btnSetup, $btnStart
    )) {
        if ($null -ne $control -and -not $control.IsDisposed) {
            $control.Enabled = $Enabled
        }
    }
    if ($null -ne $btnCancel -and -not $btnCancel.IsDisposed) {
        $btnCancel.Enabled = -not $Enabled
    }
}

function Show-Error([string]$Message) {
    [System.Windows.Forms.MessageBox]::Show(
        $Message,
        (Get-UiText 'header' 'C64 Frame Capture'),
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error
    ) | Out-Null
}

function Test-RuntimeReady {
    # The GUI performs a silent durable-state validation only. Full core
    # initialization remains exclusive to the explicit runtime setup action.
    $hostModule = Join-Path $AppRoot 'node_modules\romdevtools\src\host\index.js'
    $hostPackageJson = Join-Path $AppRoot 'node_modules\romdevtools\package.json'
    $corePackageJson = Join-Path $AppRoot 'node_modules\romdev-core-vice\package.json'
    $coreJs = Join-Path $AppRoot 'node_modules\romdev-core-vice\wasm\vice_x64_libretro.js'
    $coreWasm = Join-Path $AppRoot 'node_modules\romdev-core-vice\wasm\vice_x64_libretro.wasm'
    foreach ($required in @($NodeExe, $ReadyFile, $Worker, $hostModule, $hostPackageJson, $corePackageJson, $coreJs, $coreWasm, $RuntimeCheckLog)) {
        if (-not [IO.File]::Exists($required)) {
            $script:LastFailureDetails = Format-UiText 'runtimeFileMissing' @($required)
            return $false
        }
    }

    try {
        $ready = [IO.File]::ReadAllText($ReadyFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
        $hostPackage = [IO.File]::ReadAllText($hostPackageJson, [Text.Encoding]::UTF8) | ConvertFrom-Json
        $corePackage = [IO.File]::ReadAllText($corePackageJson, [Text.Encoding]::UTF8) | ConvertFrom-Json
        $runtimeCheck = [IO.File]::ReadAllText($RuntimeCheckLog, [Text.Encoding]::UTF8) | ConvertFrom-Json

        $valid = (
            [int]$ready.schemaVersion -eq 1 -and
            [string]$ready.node -eq "v$NodeVersion" -and
            [string]$ready.romdevtools -eq $RomdevtoolsVersion -and
            [string]$ready.romdevCoreVice -eq $RomdevCoreViceVersion -and
            [bool]$ready.coreInitialized -and
            [string]$hostPackage.version -eq $RomdevtoolsVersion -and
            [string]$corePackage.version -eq $RomdevCoreViceVersion -and
            [bool]$runtimeCheck.ok -and
            [bool]$runtimeCheck.coreInitialization.ok -and
            [string]$runtimeCheck.packages.romdevtools.actual -eq $RomdevtoolsVersion -and
            [string]$runtimeCheck.packages.'romdev-core-vice'.actual -eq $RomdevCoreViceVersion
        )
        if (-not $valid) {
            $script:LastFailureDetails = Get-UiText 'runtimeStateInvalid'
            return $false
        }
        return $true
    }
    catch {
        $script:LastFailureDetails = Format-UiText 'runtimeStateReadError' @($_.Exception.Message)
        return $false
    }
}

function Update-RuntimeUiState {
    $ready = Test-RuntimeReady
    if ($ready) {
        $btnStart.Enabled = (-not $script:CaptureRunning)
        $lblRuntimeStatus.Text = Get-UiText 'runtimeReady'
        $lblRuntimeStatus.ForeColor = [System.Drawing.Color]::DarkGreen
        return $true
    }

    $btnStart.Enabled = $false
    $lblRuntimeStatus.Text = Get-UiText 'runtimeMissing'
    $lblRuntimeStatus.ForeColor = [System.Drawing.Color]::DarkRed
    return $false
}

function Read-TextSafe([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return '' }
    try {
        if (-not [IO.File]::Exists($Path)) { return '' }
        return [IO.File]::ReadAllText($Path)
    }
    catch { return Format-UiText 'fileReadError' @($Path, $_.Exception.Message) }
}

function Open-TextFile([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path) -or -not [IO.File]::Exists($Path)) {
        Show-Error (Format-UiText 'fileNotFound' @($Path))
        return
    }
    try { Start-Process -FilePath 'notepad.exe' -ArgumentList @($Path) | Out-Null }
    catch { Show-Error (Format-UiText 'fileOpenError' @($Path, $_.Exception.Message)) }
}

function Open-OutputFolder {
    $path = $txtOutput.Text
    if ([string]::IsNullOrWhiteSpace($path) -or -not [IO.Directory]::Exists($path)) {
        Show-Error (Format-UiText 'outputNotFound' @($path))
        return
    }
    try { Start-Process -FilePath 'explorer.exe' -ArgumentList @($path) | Out-Null }
    catch { Show-Error (Format-UiText 'outputOpenError' @($path, $_.Exception.Message)) }
}

function Build-CaptureFailureDetails([int]$ExitCode) {
    $parts = New-Object System.Collections.Generic.List[string]
    $parts.Add((Format-UiText 'failureExitCode' @($ExitCode)))
    $parts.Add("$(Get-UiText 'timestamp'): $([DateTime]::Now.ToString('yyyy-MM-dd HH:mm:ss'))")
    $parts.Add("$(Get-UiText 'outputFolderLabel'): $($txtOutput.Text)")

    if (-not [string]::IsNullOrWhiteSpace($script:LastWorkerError)) {
        $parts.Add("`r`n--- $(Get-UiText 'workerError') ---`r`n$($script:LastWorkerError)")
    }
    if ($script:LastWorkerStderr.Count -gt 0) {
        $stderrText = [string]::Join([Environment]::NewLine, $script:LastWorkerStderr)
        $parts.Add("`r`n--- STDERR ---`r`n$stderrText")
    }

    $logText = Read-TextSafe $script:LastCaptureLogPath
    if (-not [string]::IsNullOrWhiteSpace($logText)) {
        $parts.Add("`r`n--- capture.log ---`r`n$logText")
    }
    else {
        $parts.Add("`r`n--- capture.log ---`r`n$(Format-UiText 'notAvailablePath' @($script:LastCaptureLogPath))")
    }

    $manifestText = Read-TextSafe $script:LastManifestPath
    if (-not [string]::IsNullOrWhiteSpace($manifestText)) {
        $parts.Add("`r`n--- manifest.json ---`r`n$manifestText")
    }

    $incompleteText = Read-TextSafe $script:LastIncompletePath
    if (-not [string]::IsNullOrWhiteSpace($incompleteText)) {
        $parts.Add("`r`n--- CAPTURE_INCOMPLETE.json ---`r`n$incompleteText")
    }

    return [string]::Join("`r`n", $parts)
}

function Show-CaptureFailure([int]$ExitCode) {
    $details = Build-CaptureFailureDetails $ExitCode
    $script:LastFailureDetails = $details

    # Die Fehlermeldung ist absichtlich ein eigenes modales Fenster. Sie bleibt
    # offen, bis der Benutzer sie ausdruecklich schliesst; kein Toast, kein Timer.
    $dialog = New-Object System.Windows.Forms.Form
    $dialog.Text = Get-UiText 'captureFailureTitle'
    $dialog.StartPosition = 'CenterParent'
    $dialog.Size = New-Object System.Drawing.Size(900, 650)
    $dialog.MinimumSize = New-Object System.Drawing.Size(700, 480)
    $dialog.ShowInTaskbar = $false
    $dialog.TopMost = $false

    $label = New-Object System.Windows.Forms.Label
    $label.Text = Get-UiText 'errorDetails'
    $label.Location = New-Object System.Drawing.Point(14, 12)
    $label.Size = New-Object System.Drawing.Size(850, 38)
    $dialog.Controls.Add($label)

    $detailsBox = New-Object System.Windows.Forms.TextBox
    $detailsBox.Location = New-Object System.Drawing.Point(14, 54)
    $detailsBox.Size = New-Object System.Drawing.Size(850, 500)
    $detailsBox.Anchor = 'Top,Bottom,Left,Right'
    $detailsBox.Multiline = $true
    $detailsBox.ScrollBars = 'Both'
    $detailsBox.WordWrap = $false
    $detailsBox.ReadOnly = $true
    $detailsBox.Font = New-Object System.Drawing.Font('Consolas', 9)
    $detailsBox.Text = $details
    $detailsBox.SelectionStart = 0
    $dialog.Controls.Add($detailsBox)

    $btnOpenLogDialog = New-Object System.Windows.Forms.Button
    $btnOpenLogDialog.Text = Get-UiText 'openCaptureLog'
    $btnOpenLogDialog.Location = New-Object System.Drawing.Point(14, 565)
    $btnOpenLogDialog.Size = New-Object System.Drawing.Size(155, 32)
    $btnOpenLogDialog.Anchor = 'Bottom,Left'
    $btnOpenLogDialog.Enabled = [IO.File]::Exists($script:LastCaptureLogPath)
    $openLogAction = { Open-TextFile $script:LastCaptureLogPath }.GetNewClosure()
    $btnOpenLogDialog.Add_Click($openLogAction)
    $dialog.Controls.Add($btnOpenLogDialog)

    $btnOpenFolderDialog = New-Object System.Windows.Forms.Button
    $btnOpenFolderDialog.Text = Get-UiText 'openOutput'
    $btnOpenFolderDialog.Location = New-Object System.Drawing.Point(178, 565)
    $btnOpenFolderDialog.Size = New-Object System.Drawing.Size(170, 32)
    $btnOpenFolderDialog.Anchor = 'Bottom,Left'
    $openFolderAction = { Open-OutputFolder }.GetNewClosure()
    $btnOpenFolderDialog.Add_Click($openFolderAction)
    $dialog.Controls.Add($btnOpenFolderDialog)

    $btnCopyDialog = New-Object System.Windows.Forms.Button
    $btnCopyDialog.Text = Get-UiText 'copyDetails'
    $btnCopyDialog.Location = New-Object System.Drawing.Point(357, 565)
    $btnCopyDialog.Size = New-Object System.Drawing.Size(145, 32)
    $btnCopyDialog.Anchor = 'Bottom,Left'
    $copyAction = {
        try { [System.Windows.Forms.Clipboard]::SetText($detailsBox.Text) }
        catch { Show-Error (Format-UiText 'copyError' @($_.Exception.Message)) }
    }.GetNewClosure()
    $btnCopyDialog.Add_Click($copyAction)
    $dialog.Controls.Add($btnCopyDialog)

    $btnCloseDialog = New-Object System.Windows.Forms.Button
    $btnCloseDialog.Text = Get-UiText 'close'
    $btnCloseDialog.Location = New-Object System.Drawing.Point(719, 565)
    $btnCloseDialog.Size = New-Object System.Drawing.Size(145, 32)
    $btnCloseDialog.Anchor = 'Bottom,Right'
    $btnCloseDialog.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $dialog.AcceptButton = $btnCloseDialog
    $dialog.CancelButton = $btnCloseDialog
    $dialog.Controls.Add($btnCloseDialog)

    [void]$dialog.ShowDialog($form)
    $dialog.Dispose()
}

function Format-Duration([TimeSpan]$Duration) {
    $hours = [int][Math]::Floor($Duration.TotalHours)
    return ('{0:00}:{1:00}:{2:00}' -f $hours, $Duration.Minutes, $Duration.Seconds)
}

function Get-CaptureElapsed {
    if ($null -eq $script:CaptureStartedAt) { return [TimeSpan]::Zero }
    return ([DateTime]::Now - $script:CaptureStartedAt)
}

function Set-CaptureUiRunning([bool]$Running) {
    if ($null -eq $form -or $form.IsDisposed) { return }
    # Keep minimize and window controls available. FormClosing already handles
    # cancellation confirmation while a capture is running.
    $form.ControlBox = $true
    $form.MinimizeBox = $true
    $form.Text = if ($Running) { Get-UiText 'appTitleRunning' } else { Get-UiText 'appTitle' }
}

function Update-CaptureProgress(
    [int]$Current,
    [int]$Total,
    [int]$Frame,
    [string]$Filename
) {
    $script:CaptureCurrent = $Current
    $script:CaptureTotal = $Total
    $script:CaptureLastFrame = $Frame
    $script:CaptureLastFilename = $Filename

    $percent = 0
    if ($Total -gt 0) {
        $percent = [int][Math]::Floor(($Current * 100.0) / $Total)
    }
    $percent = [Math]::Max(0, [Math]::Min(100, $percent))
    $progress.Value = $percent

    $elapsed = Get-CaptureElapsed
    $elapsedText = Format-Duration $elapsed
    $rateText = Get-UiText 'rateCalculating'
    $remainingText = Get-UiText 'remainingCalculating'
    if ($Current -gt 0 -and $elapsed.TotalSeconds -gt 0.2) {
        $rate = $Current / $elapsed.TotalSeconds
        $rateText = ('{0:N2} Frames/s' -f $rate)
        if ($rate -gt 0 -and $Total -ge $Current) {
            $remainingSeconds = ($Total - $Current) / $rate
            $remainingText = Format-UiText 'remaining' @((Format-Duration ([TimeSpan]::FromSeconds($remainingSeconds))))
        }
    }

    $lblProgress.Text = Format-UiText 'progressLine' @($Frame, $Current, $Total, $Filename)
    $lblProgressDetails.Text = Format-UiText 'progressDetails' @($percent, $elapsedText, $rateText, $remainingText)

    if (
        $Current -eq 1 -or
        $Current -eq $Total -or
        ($Current - $script:CaptureLastProgressLog) -ge 25
    ) {
        Add-Log (Format-UiText 'progressLog' @($Current, $Total, $percent, $Frame, $Filename))
        $script:CaptureLastProgressLog = $Current
    }
}

function Show-CaptureComplete {
    $elapsed = Get-CaptureElapsed
    $elapsedText = Format-Duration $elapsed
    $details = "$(Get-UiText 'frames'): $($script:CaptureCurrent) / $($script:CaptureTotal)`r`n" +
        "$(Get-UiText 'lastFrame'): $($script:CaptureLastFrame)`r`n" +
        "$(Get-UiText 'elapsedLabel'): $elapsedText`r`n" +
        "$(Get-UiText 'outputFolderLabel'): $($txtOutput.Text)"

    $dialog = New-Object System.Windows.Forms.Form
    $dialog.Text = Get-UiText 'captureCompleteTitle'
    $dialog.StartPosition = 'CenterParent'
    $dialog.Size = New-Object System.Drawing.Size(700, 330)
    $dialog.MinimumSize = New-Object System.Drawing.Size(620, 300)
    $dialog.ShowInTaskbar = $false

    $summary = New-Object System.Windows.Forms.TextBox
    $summary.Location = New-Object System.Drawing.Point(14, 14)
    $summary.Size = New-Object System.Drawing.Size(654, 205)
    $summary.Anchor = 'Top,Bottom,Left,Right'
    $summary.Multiline = $true
    $summary.ReadOnly = $true
    $summary.ScrollBars = 'Vertical'
    $summary.Text = $details
    $dialog.Controls.Add($summary)

    $btnCompleteOutput = New-Object System.Windows.Forms.Button
    $btnCompleteOutput.Text = Get-UiText 'openOutput'
    $btnCompleteOutput.Location = New-Object System.Drawing.Point(14, 234)
    $btnCompleteOutput.Size = New-Object System.Drawing.Size(180, 32)
    $btnCompleteOutput.Anchor = 'Bottom,Left'
    $btnCompleteOutput.Add_Click({ Open-OutputFolder })
    $dialog.Controls.Add($btnCompleteOutput)

    $btnCompleteLog = New-Object System.Windows.Forms.Button
    $btnCompleteLog.Text = Get-UiText 'openCaptureLog'
    $btnCompleteLog.Location = New-Object System.Drawing.Point(203, 234)
    $btnCompleteLog.Size = New-Object System.Drawing.Size(165, 32)
    $btnCompleteLog.Anchor = 'Bottom,Left'
    $btnCompleteLog.Enabled = [IO.File]::Exists($script:LastCaptureLogPath)
    $btnCompleteLog.Add_Click({ Open-TextFile $script:LastCaptureLogPath })
    $dialog.Controls.Add($btnCompleteLog)

    $btnCompleteClose = New-Object System.Windows.Forms.Button
    $btnCompleteClose.Text = Get-UiText 'close'
    $btnCompleteClose.Location = New-Object System.Drawing.Point(523, 234)
    $btnCompleteClose.Size = New-Object System.Drawing.Size(145, 32)
    $btnCompleteClose.Anchor = 'Bottom,Right'
    $btnCompleteClose.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $dialog.AcceptButton = $btnCompleteClose
    $dialog.CancelButton = $btnCompleteClose
    $dialog.Controls.Add($btnCompleteClose)

    [void]$dialog.ShowDialog($form)
    $dialog.Dispose()
    if (-not $form.IsDisposed) {
        $form.Activate()
        $form.BringToFront()
    }
}

function Show-CaptureAborted {
    [System.Windows.Forms.MessageBox]::Show(
        (Get-UiText 'captureAbortedMessage'),
        (Get-UiText 'captureAbortedTitle'),
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Warning
    ) | Out-Null
}

function Get-LocalizedWorkerStatus($record) {
    $stage = [string]$record.stage
    switch ($stage) {
        'workerStarting' { return Get-UiText 'captureWorkerStarting' }
        'coreLoading' { return Get-UiText 'coreLoading' }
        'prgLoading' { return Get-UiText 'prgLoading' }
        'basicPrompt' { return Format-UiText 'basicPromptStatus' @($record.frames) }
        'sysEntry' { return Format-UiText 'sysEntryStatus' @($record.address) }
        'initialAdvance' { return Format-UiText 'initialAdvanceStatus' @($record.startFrame, $record.offset, $record.frames) }
        default { return [string]$record.message }
    }
}

function Process-CaptureStatusRecord($record) {
    if ($null -eq $record -or [string]::IsNullOrWhiteSpace([string]$record.type)) { return }
    if ([int]$record.pid -gt 0) { $script:CaptureWorkerPid = [int]$record.pid }

    switch ([string]$record.type) {
        'starting' {
            $lblProgress.Text = Get-UiText 'captureWorkerStarting'
        }
        'heartbeat' {
            # Heartbeats only refresh watchdog state.
        }
        'status' {
            $statusText = Get-LocalizedWorkerStatus $record
            $lblProgress.Text = $statusText
            Add-Log $statusText
        }
        'progress' {
            Update-CaptureProgress `
                -Current ([int]$record.current) `
                -Total ([int]$record.total) `
                -Frame ([int]$record.frame) `
                -Filename ([string]$record.filename)
        }
        'complete' {
            $completedFrames = [int]$record.frames
            $completedTotal = if ([int]$record.total -gt 0) { [int]$record.total } else { $completedFrames }
            $completedLastFrame = if ([int]$record.lastFrame -gt 0) { [int]$record.lastFrame } else { [int]$numEnd.Value }
            $completedFilename = [string]$record.lastFilename
            if ([string]::IsNullOrWhiteSpace($completedFilename)) {
                $completedFilename = ('f{0}.png' -f $completedLastFrame.ToString().PadLeft([Math]::Max(5, $completedLastFrame.ToString().Length), '0'))
            }
            Update-CaptureProgress -Current $completedFrames -Total $completedTotal -Frame $completedLastFrame -Filename $completedFilename
            $progress.Value = 100
            $lblProgress.Text = Format-UiText 'completeShort' @($completedFrames)
            $lblProgressDetails.Text = "100% | $(Format-UiText 'elapsed' @((Format-Duration (Get-CaptureElapsed)))) | $(Get-UiText 'validationComplete')"
            if (-not [string]::IsNullOrWhiteSpace([string]$record.logPath)) { $script:LastCaptureLogPath = [string]$record.logPath }
            if (-not [string]::IsNullOrWhiteSpace([string]$record.manifestPath)) { $script:LastManifestPath = [string]$record.manifestPath }
            Add-Log (Format-UiText 'finishedLog' @($record.outputDirectory))
            $script:CaptureTerminalType = 'complete'
            $script:CaptureTerminalRecord = $record
        }
        'cancelled' {
            if (-not [string]::IsNullOrWhiteSpace([string]$record.logPath)) { $script:LastCaptureLogPath = [string]$record.logPath }
            if (-not [string]::IsNullOrWhiteSpace([string]$record.manifestPath)) { $script:LastManifestPath = [string]$record.manifestPath }
            if (-not [string]::IsNullOrWhiteSpace([string]$record.incompletePath)) { $script:LastIncompletePath = [string]$record.incompletePath }
            $script:CaptureCurrent = [int]$record.frames
            Add-Log (Get-UiText 'cancelConfirmed')
            $script:CaptureTerminalType = 'cancelled'
            $script:CaptureTerminalRecord = $record
        }
        'error' {
            if (-not [string]::IsNullOrWhiteSpace([string]$record.logPath)) { $script:LastCaptureLogPath = [string]$record.logPath }
            if (-not [string]::IsNullOrWhiteSpace([string]$record.manifestPath)) { $script:LastManifestPath = [string]$record.manifestPath }
            if (-not [string]::IsNullOrWhiteSpace([string]$record.incompletePath)) { $script:LastIncompletePath = [string]$record.incompletePath }
            $script:CaptureCurrent = [int]$record.frames
            $script:LastWorkerError = [string]$record.message
            $lblPersistentError.Text = Get-UiText 'captureFailedShort'
            Add-Log (Format-UiText 'workerErrorLog' @($record.message))
            $script:CaptureTerminalType = 'error'
            $script:CaptureTerminalRecord = $record
        }
        default {
            Add-Log (Format-UiText 'workerStatusLog' @(($record | ConvertTo-Json -Compress)))
        }
    }
}

function Poll-CaptureStatus {
    $path = $script:CaptureStatusPath
    if ([string]::IsNullOrWhiteSpace($path)) { return }

    try {
        # Existenzpruefung und Lesen muessen im selben toleranten Block liegen.
        # Beim atomaren Austausch der Statusdatei kann Windows kurzfristig
        # UnauthorizedAccessException liefern; der naechste Timer-Tick liest erneut.
        if (-not [IO.File]::Exists($path)) { return }
        $text = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
        if ([string]::IsNullOrWhiteSpace($text)) { return }
        $record = $text | ConvertFrom-Json
        $sequence = [int64]$record.sequence
        if ($sequence -le $script:CaptureStatusSequence) { return }
        Process-CaptureStatusRecord $record
        # A record is acknowledged only after successful processing. A transient
        # UI exception therefore cannot permanently discard a terminal status.
        $script:CaptureStatusSequence = $sequence
        $script:CaptureLastStatusAt = [DateTime]::UtcNow
    }
    catch {
        # Transiente Dateizugriffs- oder Parsefehler sind beim Statuspolling nicht fatal.
        # Der Capture-Worker laeuft weiter; der naechste Tick versucht es erneut.
    }
}


function Test-CaptureWatchdog {
    if (-not $script:CaptureRunning -or $script:CaptureFinalized) { return }
    if ($null -eq $script:CaptureLastStatusAt) { return }
    $silentFor = [DateTime]::UtcNow - $script:CaptureLastStatusAt
    if ($silentFor.TotalSeconds -lt $CaptureWatchdogSeconds) { return }

    $script:CaptureWatchdogTriggered = $true
    Request-CaptureCancel
    $script:LastWorkerError = Format-UiText 'workerUnresponsive' @($CaptureWatchdogSeconds)
    $script:CaptureTerminalType = 'error'
    $script:CaptureTerminalRecord = [PSCustomObject]@{
        type = 'error'
        message = $script:LastWorkerError
        frames = $script:CaptureCurrent
        total = $script:CaptureTotal
    }
}

function Remove-CaptureStatus {
    $path = $script:CaptureStatusPath
    $script:CaptureStatusPath = $null
    $script:CaptureStatusSequence = 0
    if ([string]::IsNullOrWhiteSpace($path)) { return }
    try {
        if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    }
    catch { }
}

function Stop-CaptureMonitor {
    $timer = $script:CaptureTimer
    $script:CaptureTimer = $null
    if ($null -eq $timer) { return }
    try { $timer.Stop() } catch {}
    try { $timer.Dispose() } catch {}
}

function Remove-CaptureConfig {
    $path = $script:ConfigPath
    $script:ConfigPath = $null
    if ([string]::IsNullOrWhiteSpace($path)) { return }
    try {
        if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    }
    catch { }
}

function Remove-CaptureCancel {
    $path = $script:CaptureCancelPath
    $script:CaptureCancelPath = $null
    if ([string]::IsNullOrWhiteSpace($path)) { return }
    try {
        if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    }
    catch { }
}

function Request-CaptureCancel {
    $path = $script:CaptureCancelPath
    if ([string]::IsNullOrWhiteSpace($path)) { return }
    try {
        [IO.File]::WriteAllText($path, [DateTime]::UtcNow.ToString('o'), [Text.Encoding]::ASCII)
    }
    catch {
        Add-Log (Format-UiText 'cancelSignalError' @($_.Exception.Message))
    }
}

function Reset-CaptureState {
    Stop-CaptureMonitor
    Remove-CaptureConfig
    Remove-CaptureStatus
    $script:CaptureRunning = $false
    $script:CaptureFinalized = $true
    $script:CaptureLastStatusAt = $null
    $script:CaptureWorkerPid = 0
    if ($null -ne $form -and -not $form.IsDisposed) {
        Set-ControlsEnabled $true
        Set-CaptureUiRunning $false
    }
}

function Update-FrameMapping {
    if (-not $numStart -or -not $numEnd -or -not $numPostSysOffset) { return }
    $first = [decimal]$numStart.Value + [decimal]$numPostSysOffset.Value + 1
    $last = [decimal]$numEnd.Value + [decimal]$numPostSysOffset.Value + 1
    $lblMapping.Text = Format-UiText 'frameMapping' @($first, $last)
}

function Mark-CaptureAborted {
    try {
        if ([string]::IsNullOrWhiteSpace($txtOutput.Text)) { return }
        $output = [IO.Path]::GetFullPath($txtOutput.Text)
        $marker = Join-Path $output 'CAPTURE_INCOMPLETE.json'
        if (-not [IO.Directory]::Exists($output)) { return }
        $record = [ordered]@{
            status = 'aborted-by-gui'
            message = 'Capture was cancelled by the user. Existing PNG files are partial results.'
            abortedAt = [DateTime]::UtcNow.ToString('o')
            outputDirectory = $output
        }
        $record | ConvertTo-Json | Set-Content -Path $marker -Encoding UTF8
    }
    catch { Add-Log (Format-UiText 'cancelMarkerError' @($_.Exception.Message)) }
}

$form = New-Object System.Windows.Forms.Form
$form.SuspendLayout()
$form.Text = Get-UiText 'appTitle'
$form.StartPosition = 'CenterScreen'
$form.Font = New-Object System.Drawing.Font('Segoe UI', 9)
$form.AutoScaleDimensions = New-Object System.Drawing.SizeF(96, 96)
$form.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::Dpi
$form.AutoScroll = $true
$form.ClientSize = New-Object System.Drawing.Size(720, 488)
$form.MinimumSize = New-Object System.Drawing.Size(600, 400)
$form.BackColor = Get-ThemeColor $UiTheme.Surface.Primary
$form.ForeColor = Get-ThemeColor $UiTheme.Window.Foreground
if (Test-Path $IconPath -PathType Leaf) {
    try { $form.Icon = New-Object System.Drawing.Icon($IconPath) } catch { }
}

# Bounds are in 96 dpi design units. Keep a single scrollable column on small screens.
function New-WindowControl($Parent, [string]$Kind, [int]$X, [int]$Y, [int]$W, [int]$H, [string]$Anchor = 'Top,Left') {
    $item = New-Object "System.Windows.Forms.$Kind"
    $item.SetBounds($X, $Y, $W, $H)
    $Parent.Controls.Add($item)
    $item.Anchor = $Anchor
    if ($Kind -eq 'Label') {
        $item.TextAlign = 'MiddleLeft'
        $item.AutoEllipsis = $true
    }
    if ($Kind -eq 'Button') {
        $item.FlatStyle = 'Flat'
        $item.FlatAppearance.BorderColor = Get-ThemeColor $UiTheme.Header.SecondaryText
        $item.BackColor = Get-ThemeColor $UiTheme.Surface.Primary
    }
    return $item
}

$stretch = 'Top,Left,Right'
$rightEdge = 'Top,Right'
$muted = Get-ThemeColor $UiTheme.Text.Muted
$accent = Get-ThemeColor $UiTheme.Action.Primary
$strong = New-Object System.Drawing.Font('Segoe UI Semibold', 10)
$content = New-WindowControl $form Panel 0 0 720 488
$content.MinimumSize = New-Object System.Drawing.Size(720, 0)
$picture = New-WindowControl $content PictureBox 20 12 30 30
$picture.SizeMode = 'Zoom'
if (Test-Path $IconPngPath -PathType Leaf) {
    try { $picture.Image = [System.Drawing.Image]::FromFile($IconPngPath) } catch { }
}
$header = New-WindowControl $content Label 58 10 330 34
$header.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 14)
$lblLanguage = New-WindowControl $content Label 470 14 92 25 $rightEdge
$lblLanguage.TextAlign = 'MiddleRight'
$lblLanguage.ForeColor = $muted
$cmbLanguage = New-WindowControl $content ComboBox 572 15 128 25 $rightEdge
$cmbLanguage.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDownList
[void]$cmbLanguage.Items.Add('English')
[void]$cmbLanguage.Items.Add('Deutsch')
$script:LanguageChangeInternal = $true
$cmbLanguage.SelectedIndex = if ($script:Language -eq 'de') { 1 } else { 0 }
$script:LanguageChangeInternal = $false

$lblPrg = New-WindowControl $content Label 18 58 116 24
$txtPrg = New-WindowControl $content TextBox 138 59 438 24 $stretch
$btnPrg = New-WindowControl $content Button 586 56 114 29 $rightEdge
$lblOutput = New-WindowControl $content Label 18 94 116 24
$txtOutput = New-WindowControl $content TextBox 138 95 438 24 $stretch
$btnOutput = New-WindowControl $content Button 586 92 114 29 $rightEdge

$lblSys = New-WindowControl $content Label 18 133 210 22
$txtSys = New-WindowControl $content TextBox 20 157 204 24
$txtSys.Text = '49152'
$lblStart = New-WindowControl $content Label 248 133 210 22
$numStart = New-WindowControl $content NumericUpDown 250 157 206 24
$numStart.Minimum = 1
$numStart.Maximum = 9999999
$numStart.Value = 1
$lblEnd = New-WindowControl $content Label 480 133 218 22
$numEnd = New-WindowControl $content NumericUpDown 482 157 218 24 $stretch
$numEnd.Minimum = 1
$numEnd.Maximum = 9999999
$numEnd.Value = 2400
$sysHelp = New-WindowControl $content Label 18 181 226 22
$sysHelp.ForeColor = $muted
$rangeHelp = New-WindowControl $content Label 248 181 452 22 $stretch
$rangeHelp.ForeColor = $muted

$toggleAdvanced = New-WindowControl $content CheckBox 20 211 166 28
$toggleAdvanced.Appearance = 'Button'
$toggleAdvanced.FlatStyle = 'Flat'
$toggleAdvanced.FlatAppearance.BorderSize = 0
$toggleAdvanced.ForeColor = $accent
$toggleAdvanced.TextAlign = 'MiddleLeft'
$chkOverwrite = New-WindowControl $content CheckBox 250 211 450 28 $stretch

$groupAdvanced = New-WindowControl $content Panel 0 244 720 48 $stretch
$groupAdvanced.BackColor = Get-ThemeColor $UiTheme.Window.Background
$groupAdvanced.Visible = $false
$lblBasic = New-WindowControl $groupAdvanced Label 18 12 198 24
$numBasic = New-WindowControl $groupAdvanced NumericUpDown 220 13 110 24
$numBasic.Minimum = 0
$numBasic.Maximum = 100000
$numBasic.Value = 250
$lblPostSysOffset = New-WindowControl $groupAdvanced Label 366 12 190 24
$numPostSysOffset = New-WindowControl $groupAdvanced NumericUpDown 570 13 130 24 $rightEdge
$numPostSysOffset.Minimum = 0
$numPostSysOffset.Maximum = 100000
$numPostSysOffset.Value = 10

# Status, diagnostics and file actions stay visible independently of both toggles.
$lower = New-WindowControl $content Panel 0 244 720 244 $stretch
$lblMapping = New-WindowControl $lower Label 18 0 682 25 $stretch
$lblMapping.ForeColor = $muted
$actions = New-WindowControl $lower Panel 0 32 720 56 $stretch
$actions.BackColor = Get-ThemeColor $UiTheme.Window.Background
$btnSetup = New-WindowControl $actions Button 20 12 193 32
$lblRuntimeStatus = New-WindowControl $actions Label 221 6 214 44 $stretch
$btnStart = New-WindowControl $actions Button 438 10 158 36 $rightEdge
$btnStart.FlatAppearance.BorderSize = 0
$btnStart.BackColor = $accent
$btnStart.ForeColor = Get-ThemeColor $UiTheme.Action.PrimaryText
$btnStart.Font = $strong
$btnCancel = New-WindowControl $actions Button 604 10 96 36 $rightEdge
$btnCancel.Enabled = $false

$lblProgress = New-WindowControl $lower Label 18 93 682 25 $stretch
$lblProgress.Font = $strong
$progress = New-WindowControl $lower ProgressBar 20 122 680 10 $stretch
$progress.Minimum = 0
$progress.Maximum = 100
$lblProgressDetails = New-WindowControl $lower Label 18 135 682 25 $stretch
$lblProgressDetails.ForeColor = $muted
$lblPersistentError = New-WindowControl $lower Label 18 159 682 36 $stretch
$lblPersistentError.ForeColor = Get-ThemeColor $UiTheme.Text.Error
$toggleLog = New-WindowControl $lower CheckBox 20 198 165 31
$toggleLog.Appearance = 'Button'
$toggleLog.FlatStyle = 'Flat'
$toggleLog.FlatAppearance.BorderSize = 0
$toggleLog.ForeColor = $accent
$toggleLog.TextAlign = 'MiddleLeft'
$btnOpenLog = New-WindowControl $lower Button 296 198 205 31 $rightEdge
$btnOpenLog.Enabled = $false
$btnOpenLog.Add_Click({ Open-TextFile $script:LastCaptureLogPath })
$btnOpenOutput = New-WindowControl $lower Button 510 198 190 31 $rightEdge
$btnOpenOutput.Add_Click({ Open-OutputFolder })
$txtLog = New-WindowControl $content TextBox 20 488 680 135 $stretch
$txtLog.Multiline = $true
$txtLog.Height = 135
$txtLog.ScrollBars = 'Vertical'
$txtLog.ReadOnly = $true
$txtLog.Font = New-Object System.Drawing.Font('Consolas', 9)
$txtLog.BackColor = Get-ThemeColor $UiTheme.Surface.Log
$txtLog.Visible = $false

function Update-DisclosureText {
    $advancedText = if ($script:Language -eq 'de') { 'Erweitert' } else { 'Advanced' }
    $logText = if ($script:Language -eq 'de') { 'Protokoll' } else { 'Log' }
    $toggleAdvanced.Text = $(if ($toggleAdvanced.Checked) { '-  ' } else { '+  ' }) + $advancedText
    $toggleLog.Text = $(if ($toggleLog.Checked) { '-  ' } else { '+  ' }) + $logText
}

function Update-WindowSections {
    $oldHeight = $content.Height
    $groupAdvanced.Visible = $toggleAdvanced.Checked
    $lower.Top = if ($toggleAdvanced.Checked) { $groupAdvanced.Bottom } else { $groupAdvanced.Top }
    $txtLog.Top = $lower.Bottom
    $txtLog.Visible = $toggleLog.Checked
    $content.Height = if ($toggleLog.Checked) { $txtLog.Bottom + $picture.Top } else { $lower.Bottom }
    Update-DisclosureText
    if ($form.WindowState -eq 'Normal') {
        $work = [System.Windows.Forms.Screen]::FromControl($form).WorkingArea
        $delta = $content.Height - $oldHeight
        $target = [Math]::Max($content.Height + $form.Height - $form.ClientSize.Height, $form.Height + $delta)
        $form.Height = [Math]::Min($work.Height, $target)
        if ($form.Bottom -gt $work.Bottom) { $form.Top = $work.Bottom - $form.Height }
    }
}

$toggleAdvanced.Add_CheckedChanged({ Update-WindowSections })
$toggleLog.Add_CheckedChanged({ Update-WindowSections })
$form.Add_ClientSizeChanged({
    if ($form.WindowState -ne 'Minimized') {
        $content.Width = [Math]::Max($content.MinimumSize.Width, $form.ClientSize.Width)
    }
})
$form.ResumeLayout($true)

function Apply-LocalizedText {
    if ($null -eq $form -or $form.IsDisposed) { return }
    $form.Text = if ($script:CaptureRunning) { Get-UiText 'appTitleRunning' } else { Get-UiText 'appTitle' }
    $header.Text = Get-UiText 'header'
    $btnPrg.Text = if ($script:Language -eq 'de') { 'Durchsuchen...' } else { 'Browse...' }
    $btnOutput.Text = $btnPrg.Text
    Update-DisclosureText
    $lblLanguage.Text = Get-UiText 'language'
    $lblPrg.Text = Get-UiText 'prgFile'
    $lblOutput.Text = Get-UiText 'outputFolder'
    $lblSys.Text = Get-UiText 'sysEntry'
    $sysHelp.Text = Get-UiText 'sysHelp'
    $lblStart.Text = Get-UiText 'firstFrame'
    $lblEnd.Text = Get-UiText 'lastFrame'
    $rangeHelp.Text = Get-UiText 'rangeHelp'
    $lblBasic.Text = Get-UiText 'basicWaitFrames'
    $lblPostSysOffset.Text = Get-UiText 'postSysOffset'
    $chkOverwrite.Text = Get-UiText 'overwrite'
    $btnSetup.Text = Get-UiText 'setupRuntime'
    $btnStart.Text = if ($script:Language -eq 'de') { 'PNG exportieren' } else { 'Export PNGs' }
    $btnCancel.Text = Get-UiText 'cancel'
    $btnOpenLog.Text = Get-UiText 'openLastLog'
    $btnOpenOutput.Text = Get-UiText 'openOutput'
    Update-FrameMapping
    [void](Update-RuntimeUiState)
    if (-not $script:CaptureRunning) {
        $lblProgress.Text = Get-UiText 'ready'
        $lblProgressDetails.Text = Get-UiText 'progressInitial'
    }
    elseif ($script:CaptureTotal -gt 0) {
        Update-CaptureProgress -Current $script:CaptureCurrent -Total $script:CaptureTotal -Frame $script:CaptureLastFrame -Filename $script:CaptureLastFilename
    }
}

$cmbLanguage.Add_SelectedIndexChanged({
    if ($script:LanguageChangeInternal) { return }
    $newLanguage = if ($cmbLanguage.SelectedIndex -eq 1) { 'de' } else { 'en' }
    if ($newLanguage -eq $script:Language) { return }
    Load-Locale $newLanguage
    Save-UserSettings
    Apply-LocalizedText
})

$numStart.Add_ValueChanged({ Update-FrameMapping })
$numEnd.Add_ValueChanged({ Update-FrameMapping })
$numPostSysOffset.Add_ValueChanged({ Update-FrameMapping })
Update-FrameMapping
Apply-LocalizedText

$btnPrg.Add_Click({
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Filter = Get-UiText 'prgDialogFilter'
    if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        $txtPrg.Text = $dialog.FileName
        if ([string]::IsNullOrWhiteSpace($txtOutput.Text)) {
            $txtOutput.Text = Join-Path (
                Split-Path -Parent $dialog.FileName
            ) (([IO.Path]::GetFileNameWithoutExtension($dialog.FileName)) + '_frames')
        }
    }
})

$btnOutput.Add_Click({
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = Get-UiText 'outputDialogDescription'
    $dialog.ShowNewFolderButton = $true
    if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        $txtOutput.Text = $dialog.SelectedPath
    }
})

$btnSetup.Add_Click({
    try {
        Add-Log (Get-UiText 'setupStartingLog')
        $setupLog = Join-Path $AppRoot 'runtime-setup.log'
        $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$SetupScript`" -LogPath `"$setupLog`" -Language `"$script:Language`""
        $process = Start-Process `
            -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
            -ArgumentList $arguments -Wait -PassThru
        if ($process.ExitCode -eq 0 -and (Update-RuntimeUiState)) {
            Add-Log (Get-UiText 'setupSuccessLog')
            [System.Windows.Forms.MessageBox]::Show(
                (Get-UiText 'setupSuccessMessage'),
                (Get-UiText 'header'),
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Information
            ) | Out-Null
        }
        else {
            Show-Error (Format-UiText 'setupFailed' @($process.ExitCode))
        }
    }
    catch { Show-Error $_.Exception.Message }
})

$btnCancel.Add_Click({
    if ($script:CaptureRunning) {
        Add-Log (Get-UiText 'cancelRequestedLog')
        Request-CaptureCancel
    }
})

$btnStart.Add_Click({
    if ($script:CaptureRunning) { return }
    try {
        if (-not (Update-RuntimeUiState)) {
            Add-Log (Get-UiText 'setupMissingLog')
            [System.Windows.Forms.MessageBox]::Show(
                (Get-UiText 'setupRequiredMessage'),
                (Get-UiText 'header'),
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Information
            ) | Out-Null
            return
        }
        if (-not (Test-Path $txtPrg.Text -PathType Leaf)) { throw (Get-UiText 'selectPrg') }
        if ([IO.Path]::GetExtension($txtPrg.Text).ToLowerInvariant() -ne '.prg') {
            throw (Get-UiText 'invalidPrgExtension')
        }
        if ([string]::IsNullOrWhiteSpace($txtOutput.Text)) { throw (Get-UiText 'selectOutput') }
        if ([decimal]$numEnd.Value -lt [decimal]$numStart.Value) {
            throw (Get-UiText 'invalidFrameRange')
        }
        if ([string]::IsNullOrWhiteSpace($txtSys.Text)) { throw (Get-UiText 'selectSys') }
        if ($txtSys.Text.Trim() -notmatch '^(\$[0-9A-Fa-f]+|0[xX][0-9A-Fa-f]+|[0-9]+)$') {
            throw (Get-UiText 'invalidSys')
        }

        New-Item -ItemType Directory -Force -Path $txtOutput.Text | Out-Null
        $resolvedOutput = [IO.Path]::GetFullPath($txtOutput.Text)
        $script:LastCaptureLogPath = Join-Path $resolvedOutput 'capture.log'
        $script:LastManifestPath = Join-Path $resolvedOutput 'manifest.json'
        $script:LastIncompletePath = Join-Path $resolvedOutput 'CAPTURE_INCOMPLETE.json'
        $script:LastWorkerError = $null
        $script:LastWorkerStderr.Clear()
        $btnOpenLog.Enabled = $false
        $lblPersistentError.Text = ''

        Remove-CaptureCancel
        $runToken = [Guid]::NewGuid().ToString('N')
        $script:ConfigPath = Join-Path ([IO.Path]::GetTempPath()) ("c64-frame-capture-$runToken.json")
        $script:CaptureStatusPath = Join-Path ([IO.Path]::GetTempPath()) ("c64-frame-capture-$runToken.status.json")
        $script:CaptureCancelPath = Join-Path ([IO.Path]::GetTempPath()) ("c64-frame-capture-$runToken.cancel")
        $script:CaptureStatusSequence = 0
        $script:CaptureTerminalType = $null
        $script:CaptureTerminalRecord = $null
        $script:CaptureLastStatusAt = [DateTime]::UtcNow
        $script:CaptureWorkerPid = 0

        Remove-Item -Force $script:CaptureStatusPath -ErrorAction SilentlyContinue
        Remove-Item -Force $script:CaptureCancelPath -ErrorAction SilentlyContinue

        $config = [ordered]@{
            prgPath = [IO.Path]::GetFullPath($txtPrg.Text)
            outputDirectory = $resolvedOutput
            sysAddress = $txtSys.Text.Trim()
            startFrame = [int]$numStart.Value
            endFrame = [int]$numEnd.Value
            basicWaitFrames = [int]$numBasic.Value
            postSysOffsetFrames = [int]$numPostSysOffset.Value
            overwrite = [bool]$chkOverwrite.Checked
            language = $script:Language
            statusPath = $script:CaptureStatusPath
            cancelPath = $script:CaptureCancelPath
        }
        $config | ConvertTo-Json | Set-Content -Path $script:ConfigPath -Encoding UTF8

        Stop-CaptureMonitor
        $script:CaptureFinalized = $false

        $startInfo = New-Object System.Diagnostics.ProcessStartInfo
        $startInfo.FileName = $NodeExe
        $startInfo.Arguments = "`"$Worker`" `"$script:ConfigPath`""
        $startInfo.WorkingDirectory = $AppRoot
        $startInfo.UseShellExecute = $false
        $startInfo.RedirectStandardOutput = $false
        $startInfo.RedirectStandardError = $false
        $startInfo.CreateNoWindow = $true

        $process = New-Object System.Diagnostics.Process
        $process.StartInfo = $startInfo
        $script:CaptureRunning = $true
        $script:CaptureStartedAt = [DateTime]::Now
        $script:CaptureCurrent = 0
        $script:CaptureTotal = ([int]$numEnd.Value - [int]$numStart.Value + 1)
        $script:CaptureLastFrame = 0
        $script:CaptureLastFilename = ''
        $script:CaptureLastProgressLog = 0
        $progress.Value = 0
        $lblProgress.Text = Get-UiText 'captureWorkerStarting'
        $lblProgressDetails.Text = "0 / $($script:CaptureTotal) Frames | $(Get-UiText 'progressInitial')"
        $txtLog.Clear()
        Set-ControlsEnabled $false
        Set-CaptureUiRunning $true
        Add-Log (Format-UiText 'captureWorkerExpected' @($script:CaptureTotal))
        # Keine PowerShell-Eventhandler auf Prozess-Hintergrundthreads verwenden.
        # Der Worker schreibt seinen letzten Status in eine Datei; der WinForms-Timer
        # liest diese ausschliesslich auf dem GUI-Thread.
        try {
            if (-not $process.Start()) {
                throw (Get-UiText 'workerStartFailed')
            }
        }
        finally {
            # Kein Windows-Prozesshandle im GUI-Zustand behalten.
            try { $process.Dispose() } catch {}
        }
        # Script-Scope ist verbindlich: Ein lokaler Timer aus dem Click-Handler
        # verliert nach dessen Rueckkehr seine Bindung und fuehrte in v1.1.0 zum Null-Crash.
        $script:CaptureTimer = New-Object System.Windows.Forms.Timer
        $script:CaptureTimer.Interval = 250
        $script:CaptureTimer.Add_Tick({
            try {
                Poll-CaptureStatus
                Test-CaptureWatchdog
                if ($script:CaptureFinalized) {
                    Stop-CaptureMonitor
                    return
                }

                # Der Statusdatensatz des Workers ist die einzige Quelle fuer den
                # normalen Abschluss. Die GUI behaelt nach dem Start keinen Windows-Prozesshandle.
                $terminalType = [string]$script:CaptureTerminalType
                if ([string]::IsNullOrWhiteSpace($terminalType)) { return }

                $script:CaptureFinalized = $true
                Stop-CaptureMonitor
                $script:CaptureRunning = $false
                $script:CaptureLastStatusAt = $null
                $script:CaptureWorkerPid = 0
                Set-ControlsEnabled $true
                Set-CaptureUiRunning $false

                if ($terminalType -eq 'cancelled') {
                    $lblProgress.Text = Get-UiText 'captureAborted'
                    $lblProgressDetails.Text = Format-UiText 'captureAbortedDetails' @((Format-Duration (Get-CaptureElapsed)))
                    Add-Log (Get-UiText 'captureAbortedLog')
                    Show-CaptureAborted
                }
                elseif ($terminalType -eq 'complete') {
                    $progress.Value = 100
                    $lblProgress.Text = Get-UiText 'captureCompleted'
                    $lblProgressDetails.Text = Format-UiText 'captureCompletedDetails' @((Format-Duration (Get-CaptureElapsed)), $script:CaptureCurrent)
                    $btnOpenLog.Enabled = [IO.File]::Exists($script:LastCaptureLogPath)
                    Add-Log (Get-UiText 'captureCompletedLog')
                    Show-CaptureComplete
                }
                else {
                    $exitCode = 1
                    $lblProgress.Text = Get-UiText 'captureFailed'
                    $lblProgressDetails.Text = Format-UiText 'captureFailedDetails' @((Format-Duration (Get-CaptureElapsed)))
                    $lblPersistentError.Text = Get-UiText 'captureFailedShort'
                    $btnOpenLog.Enabled = [IO.File]::Exists($script:LastCaptureLogPath)
                    Add-Log (Get-UiText 'captureFailed')
                    Show-CaptureFailure $exitCode
                }

                Remove-CaptureConfig
                Remove-CaptureStatus
                if (-not $script:CaptureWatchdogTriggered) {
                    Remove-CaptureCancel
                }
            }
            catch {
                $message = $_.Exception.Message
                Add-Log (Format-UiText 'monitoringRetryLog' @($message))
                # Keep the capture running. Unacknowledged status records are retried
                # on the next tick; the watchdog handles a genuinely stalled worker.
            }
        })
        $script:CaptureTimer.Start()
    }
    catch {
        $message = $_.Exception.Message
        Request-CaptureCancel
        Reset-CaptureState
        $lblPersistentError.Text = $message
        Add-Log (Format-UiText 'workerErrorLog' @($message))
        Show-Error $message
    }
})

$form.Add_FormClosing({
    if ($script:CaptureRunning) {
        $answer = [System.Windows.Forms.MessageBox]::Show(
            (Get-UiText 'confirmCloseMessage'),
            (Get-UiText 'confirmCloseTitle'),
            [System.Windows.Forms.MessageBoxButtons]::YesNo,
            [System.Windows.Forms.MessageBoxIcon]::Warning
        )
        if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) {
            $_.Cancel = $true
            return
        }
        Request-CaptureCancel
    }
    Stop-CaptureMonitor
    Remove-CaptureConfig
    Remove-CaptureStatus
    Remove-CaptureCancel
})

$form.Add_FormClosed({
    Write-StartupLog 'Main window closed.'
})

if (Update-RuntimeUiState) {
    Add-Log (Get-UiText 'runtimePresentLog')
}
else {
    Add-Log (Get-UiText 'runtimeMissingLog')
}

Write-StartupLog 'GUI initialization completed; entering Application.Run.'
[System.Windows.Forms.Application]::Run($form)
Write-StartupLog 'Application.Run returned normally.'
[Environment]::ExitCode = 0
