[CmdletBinding()]
param(
    [switch]$LauncherMode,
    [string]$LogPath,
    [ValidateSet('en','de')][string]$Language = 'en'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$AppRoot = Split-Path -Parent $PSScriptRoot
$RuntimeRoot = Join-Path $AppRoot 'runtime'
$PackagesRoot = Join-Path $AppRoot 'packages'
$NodeModulesRoot = Join-Path $AppRoot 'node_modules'
$NodeVersion = '24.18.0'
$NodeArchive = "node-v$NodeVersion-win-x64.zip"
$NodeUrl = "https://nodejs.org/download/release/v$NodeVersion/$NodeArchive"
$NodeSha256 = '0ae68406b42d7725661da979b1403ec9926da205c6770827f33aac9d8f26e821'
$NodeFolder = Join-Path $RuntimeRoot "node-v$NodeVersion-win-x64"
$NodeExe = Join-Path $NodeFolder 'node.exe'
$NpmCli = Join-Path $NodeFolder 'node_modules\npm\bin\npm-cli.js'
$NpmCache = Join-Path $RuntimeRoot 'npm-cache'
$ReadyFile = Join-Path $RuntimeRoot 'READY.txt'
$RuntimeCheck = Join-Path $PSScriptRoot 'runtime-check.mjs'
$RuntimeCheckJson = Join-Path $RuntimeRoot 'runtime-check-last.json'
$SetupLockPath = Join-Path $RuntimeRoot 'setup.lock'

$HostPackageSpec = 'romdevtools@0.87.1'
$CorePackageSpec = 'romdev-core-vice@0.10.0'
$LocalHostPackage = Join-Path $PackagesRoot 'romdevtools-0.87.1.tgz'
$LocalCorePackage = Join-Path $PackagesRoot 'romdev-core-vice-0.10.0.tgz'
$HostPackageJson = Join-Path $NodeModulesRoot 'romdevtools\package.json'
$HostEntry = Join-Path $NodeModulesRoot 'romdevtools\src\host\index.js'
$CorePackageJson = Join-Path $NodeModulesRoot 'romdev-core-vice\package.json'
$CoreEntry = Join-Path $NodeModulesRoot 'romdev-core-vice\index.js'

if ([string]::IsNullOrWhiteSpace($LogPath)) {
    $LogPath = Join-Path $AppRoot 'runtime-setup.log'
}
$script:SetupLog = [IO.Path]::GetFullPath($LogPath)
$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$script:LogInitialized = $false
$script:SetupLock = $null
$script:TempRoot = $null

function Get-SetupText([string]$Key) {
    $de = ($Language -eq 'de')
    switch ($Key) {
        'alreadyRunning' { if ($de) { return 'FEHLER: Ein anderes Runtime-Setup laeuft bereits.' } else { return 'ERROR: Another runtime setup is already running.' } }
        'success' { if ($de) { return 'Runtime-Setup erfolgreich.' } else { return 'Runtime setup completed successfully.' } }
        'failed' { if ($de) { return 'Runtime-Setup fehlgeschlagen. Protokoll:' } else { return 'Runtime setup failed. Log:' } }
        default { return $Key }
    }
}

function Initialize-SetupLog {
    $directory = Split-Path -Parent $script:SetupLog
    if (-not [string]::IsNullOrWhiteSpace($directory)) {
        New-Item -ItemType Directory -Force -Path $directory | Out-Null
    }
    [IO.File]::WriteAllText($script:SetupLog, '', $script:Utf8NoBom)
    $script:LogInitialized = $true
}

function Write-Log {
    param(
        [Parameter(Mandatory=$true)][string]$Message,
        [ValidateSet('INFO','WARN','ERROR','STEP')][string]$Level = 'INFO'
    )

    $line = '[{0}] [{1}] {2}' -f (Get-Date -Format o), $Level, $Message
    if ($script:LogInitialized) {
        $written = $false
        for ($attempt = 1; $attempt -le 5 -and -not $written; $attempt += 1) {
            try {
                [IO.File]::AppendAllText(
                    $script:SetupLog,
                    $line + [Environment]::NewLine,
                    $script:Utf8NoBom
                )
                $written = $true
            }
            catch {
                if ($attempt -eq 5) { throw }
                Start-Sleep -Milliseconds (100 * $attempt)
            }
        }
    }

    switch ($Level) {
        'ERROR' { Write-Host $line -ForegroundColor Red }
        'WARN'  { Write-Host $line -ForegroundColor Yellow }
        'STEP'  { Write-Host "`n$line" -ForegroundColor Cyan }
        default { Write-Host $line }
    }
}

function Write-LogBlock {
    param([string]$Text, [string]$Prefix)
    if ([string]::IsNullOrWhiteSpace($Text)) { return }
    foreach ($line in ($Text -split "`r?`n")) {
        if (-not [string]::IsNullOrWhiteSpace($line)) {
            Write-Log -Message ("{0}{1}" -f $Prefix, $line)
        }
    }
}

function Add-Backslashes {
    param([System.Text.StringBuilder]$Builder, [int]$Count)
    if ($Count -le 0) { return }
    for ($index = 0; $index -lt $Count; $index += 1) { [void]$Builder.Append([char]92) }
}

function Quote-NativeArgument {
    param([AllowEmptyString()][string]$Argument)
    if ($null -eq $Argument) { return '""' }
    if ($Argument -notmatch '[\s"]') { return $Argument }

    $builder = New-Object System.Text.StringBuilder
    [void]$builder.Append('"')
    $backslashes = 0

    foreach ($character in $Argument.ToCharArray()) {
        if ($character -eq [char]92) {
            $backslashes += 1
            continue
        }
        if ($character -eq '"') {
            Add-Backslashes -Builder $builder -Count (($backslashes * 2) + 1)
            [void]$builder.Append('"')
            $backslashes = 0
            continue
        }
        Add-Backslashes -Builder $builder -Count $backslashes
        $backslashes = 0
        [void]$builder.Append($character)
    }

    Add-Backslashes -Builder $builder -Count ($backslashes * 2)
    [void]$builder.Append('"')
    return $builder.ToString()
}

function Invoke-NativeProcess {
    param(
        [Parameter(Mandatory=$true)][string]$FilePath,
        [Parameter(Mandatory=$true)][string[]]$Arguments,
        [Parameter(Mandatory=$true)][string]$Description,
        [int]$TimeoutSeconds = 600,
        [string]$WorkingDirectory = $AppRoot
    )

    if (-not (Test-Path $FilePath -PathType Leaf)) {
        throw "Program not found: $FilePath"
    }

    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $FilePath
    $startInfo.WorkingDirectory = $WorkingDirectory
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.Arguments = (($Arguments | ForEach-Object { Quote-NativeArgument ([string]$_) }) -join ' ')

    Write-Log -Message ("Starting: {0}" -f $Description)
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo

    try {
        if (-not $process.Start()) {
            throw "Process could not be started: $Description"
        }
        $stdoutTask = $process.StandardOutput.ReadToEndAsync()
        $stderrTask = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
            try { $process.Kill() } catch {}
            throw "Timeout after $TimeoutSeconds seconds: $Description"
        }
        $process.WaitForExit()
        $stdout = $stdoutTask.Result
        $stderr = $stderrTask.Result
        Write-LogBlock -Text $stdout -Prefix 'stdout: '
        Write-LogBlock -Text $stderr -Prefix 'stderr: '

        return [PSCustomObject]@{
            ExitCode = $process.ExitCode
            StdOut = $stdout
            StdErr = $stderr
        }
    }
    finally {
        $process.Dispose()
    }
}

function Test-GzipFile {
    param([string]$Path)
    if (-not (Test-Path $Path -PathType Leaf)) { return $false }
    $stream = [IO.File]::OpenRead($Path)
    try {
        if ($stream.Length -lt 2) { return $false }
        return ($stream.ReadByte() -eq 0x1F -and $stream.ReadByte() -eq 0x8B)
    }
    finally { $stream.Dispose() }
}

function Test-InstalledPackage {
    param(
        [string]$PackageJsonPath,
        [string]$EntryPath,
        [string]$ExpectedVersion
    )
    if (-not (Test-Path $PackageJsonPath -PathType Leaf)) { return $false }
    if (-not (Test-Path $EntryPath -PathType Leaf)) { return $false }
    try {
        $package = Get-Content -Raw -Path $PackageJsonPath | ConvertFrom-Json
        return ([string]$package.version -eq $ExpectedVersion)
    }
    catch { return $false }
}

function Get-PackageSource {
    param([string]$RegistrySpec, [string]$LocalArchive)
    if (Test-GzipFile $LocalArchive) {
        Write-Log -Message "Using local package archive: $LocalArchive"
        return $LocalArchive
    }
    Write-Log -Message "Using npm registry: $RegistrySpec"
    return $RegistrySpec
}

function Invoke-DownloadWithRetry {
    param([string]$Uri, [string]$Destination, [int]$Attempts = 3)
    for ($attempt = 1; $attempt -le $Attempts; $attempt += 1) {
        try {
            Remove-Item -Force $Destination -ErrorAction SilentlyContinue
            Write-Log -Message "Download attempt $attempt/${Attempts}: $Uri"
            Invoke-WebRequest -Uri $Uri -OutFile $Destination -UseBasicParsing -TimeoutSec 120
            if (-not (Test-Path $Destination -PathType Leaf)) {
                throw 'Download did not create a file.'
            }
            return
        }
        catch {
            Write-Log -Message ("Download attempt failed: {0}" -f $_.Exception.Message) -Level WARN
            if ($attempt -eq $Attempts) { throw }
            Start-Sleep -Seconds (2 * $attempt)
        }
    }
}

function Ensure-PortableNode {
    if (Test-Path $NodeExe -PathType Leaf) {
        $versionResult = Invoke-NativeProcess -FilePath $NodeExe -Arguments @('--version') -Description 'Node version check' -TimeoutSeconds 30
        if ($versionResult.ExitCode -eq 0 -and $versionResult.StdOut.Trim() -eq "v$NodeVersion" -and (Test-Path $NpmCli -PathType Leaf)) {
            Write-Log -Message "Portable Node runtime v$NodeVersion is complete."
            return
        }
        Write-Log -Message 'Existing Node runtime is incomplete or has the wrong version and will be repaired.' -Level WARN
        Remove-Item -Recurse -Force $NodeFolder -ErrorAction SilentlyContinue
    }

    Write-Log -Message "Installing Node.js $NodeVersion locally." -Level STEP
    $archivePath = Join-Path $script:TempRoot $NodeArchive
    $extractRoot = Join-Path $script:TempRoot 'node-extract'
    Invoke-DownloadWithRetry -Uri $NodeUrl -Destination $archivePath

    $actualHash = (Get-FileHash -Algorithm SHA256 -Path $archivePath).Hash.ToLowerInvariant()
    if ($actualHash -ne $NodeSha256) {
        throw "Node archive SHA-256 mismatch. Expected: $NodeSha256; actual: $actualHash"
    }
    Write-Log -Message "Node archive SHA-256 verified: $actualHash"

    New-Item -ItemType Directory -Force -Path $extractRoot | Out-Null
    Expand-Archive -Path $archivePath -DestinationPath $extractRoot -Force
    $stagedNodeFolder = Join-Path $extractRoot "node-v$NodeVersion-win-x64"
    if (-not (Test-Path (Join-Path $stagedNodeFolder 'node.exe') -PathType Leaf) -or
        -not (Test-Path (Join-Path $stagedNodeFolder 'node_modules\npm\bin\npm-cli.js') -PathType Leaf)) {
        throw 'The extracted Node archive is incomplete.'
    }

    Remove-Item -Recurse -Force $NodeFolder -ErrorAction SilentlyContinue
    Move-Item -Path $stagedNodeFolder -Destination $NodeFolder

    $verify = Invoke-NativeProcess -FilePath $NodeExe -Arguments @('--version') -Description 'Final Node verification' -TimeoutSeconds 30
    if ($verify.ExitCode -ne 0 -or $verify.StdOut.Trim() -ne "v$NodeVersion") {
        throw "Portable Node runtime could not be verified. Output: $($verify.StdOut) $($verify.StdErr)"
    }
}

function Ensure-RequiredPackages {
    $hostReady = Test-InstalledPackage $HostPackageJson $HostEntry '0.87.1'
    $coreReady = Test-InstalledPackage $CorePackageJson $CoreEntry '0.10.0'
    if ($hostReady -and $coreReady) {
        Write-Log -Message 'Both required packages are complete and have the exact versions.'
        return
    }

    Write-Log -Message 'Installing both required packages in one npm run.' -Level STEP
    if (-not $hostReady) {
        Remove-Item -Recurse -Force (Join-Path $NodeModulesRoot 'romdevtools') -ErrorAction SilentlyContinue
    }
    if (-not $coreReady) {
        Remove-Item -Recurse -Force (Join-Path $NodeModulesRoot 'romdev-core-vice') -ErrorAction SilentlyContinue
    }

    $hostSource = Get-PackageSource -RegistrySpec $HostPackageSpec -LocalArchive $LocalHostPackage
    $coreSource = Get-PackageSource -RegistrySpec $CorePackageSpec -LocalArchive $LocalCorePackage
    $npmArguments = @(
        $NpmCli,
        'install',
        '--ignore-scripts',
        '--omit=optional',
        '--no-audit',
        '--no-fund',
        '--save-exact',
        '--no-package-lock',
        '--cache', $NpmCache,
        '--registry', 'https://registry.npmjs.org/',
        '--fetch-retries', '3',
        '--fetch-retry-mintimeout', '1000',
        '--fetch-retry-maxtimeout', '10000',
        '--fetch-timeout', '60000',
        $hostSource,
        $coreSource
    )

    $result = Invoke-NativeProcess -FilePath $NodeExe -Arguments $npmArguments -Description 'Required package installation' -TimeoutSeconds 900
    if ($result.ExitCode -ne 0) {
        throw "npm installation failed with exit code $($result.ExitCode). Details: $script:SetupLog"
    }

    if (-not (Test-InstalledPackage $HostPackageJson $HostEntry '0.87.1')) {
        throw "romdevtools 0.87.1 is incomplete. Missing host entry: $HostEntry"
    }
    if (-not (Test-InstalledPackage $CorePackageJson $CoreEntry '0.10.0')) {
        throw "romdev-core-vice 0.10.0 is incomplete. Missing core entry: $CoreEntry"
    }
}

function Invoke-RuntimePreflight {
    Write-Log -Message 'Checking direct LibretroHost import and VICE WASM core.' -Level STEP
    $result = Invoke-NativeProcess -FilePath $NodeExe -Arguments @($RuntimeCheck) -Description 'Runtime and VICE core preflight' -TimeoutSeconds 180
    [IO.File]::WriteAllText($RuntimeCheckJson, $result.StdOut, $script:Utf8NoBom)

    if ($result.ExitCode -ne 0) {
        throw "Runtime or VICE core preflight failed. Details: $RuntimeCheckJson"
    }

    try {
        $json = $result.StdOut | ConvertFrom-Json
    }
    catch {
        throw "Runtime preflight returned invalid JSON: $($_.Exception.Message)"
    }
    if (-not $json.ok -or -not $json.coreInitialization.ok) {
        throw 'Runtime preflight did not report successful core initialization.'
    }
    return $json
}

function Write-ReadyFile {
    param($RuntimeResult)
    $ready = [ordered]@{
        schemaVersion = 1
        completedAt = (Get-Date -Format o)
        node = "v$NodeVersion"
        romdevtools = '0.87.1'
        romdevCoreVice = '0.10.0'
        coreInitialized = $true
        runtimeCheck = 'runtime/runtime-check-last.json'
    }
    $temporary = "$ReadyFile.tmp-$PID"
    [IO.File]::WriteAllText($temporary, (($ready | ConvertTo-Json -Depth 4) + [Environment]::NewLine), $script:Utf8NoBom)
    Remove-Item -Force $ReadyFile -ErrorAction SilentlyContinue
    Move-Item -Path $temporary -Destination $ReadyFile
}

try {
    New-Item -ItemType Directory -Force -Path $RuntimeRoot | Out-Null
    New-Item -ItemType Directory -Force -Path $PackagesRoot | Out-Null
    New-Item -ItemType Directory -Force -Path $NpmCache | Out-Null
    $script:SetupLock = [IO.File]::Open(
        $SetupLockPath,
        [IO.FileMode]::OpenOrCreate,
        [IO.FileAccess]::ReadWrite,
        [IO.FileShare]::None
    )
}
catch {
    Write-Host (Get-SetupText 'alreadyRunning') -ForegroundColor Red
    exit 2
}

$exitCode = 0
try {
    Initialize-SetupLog
    Write-Log -Message "Setup started. LauncherMode=$LauncherMode"

    if (-not [Environment]::Is64BitOperatingSystem) {
        throw 'Windows 10/11 x64 is required.'
    }

    Remove-Item -Force $ReadyFile -ErrorAction SilentlyContinue
    $script:TempRoot = Join-Path $RuntimeRoot ("_setup_tmp_{0}_{1}" -f $PID, [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $script:TempRoot | Out-Null

    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Ensure-PortableNode
    Ensure-RequiredPackages
    $runtimeResult = Invoke-RuntimePreflight
    Write-ReadyFile -RuntimeResult $runtimeResult

    Write-Log -Message 'Runtime setup completed; both dependencies and the VICE core were verified.'
    Write-Host ("`n" + (Get-SetupText 'success')) -ForegroundColor Green
}
catch {
    $exitCode = 1
    Remove-Item -Force $ReadyFile -ErrorAction SilentlyContinue
    $details = $_.Exception.ToString()
    try {
        Write-Log -Message $details -Level ERROR
    }
    catch {
        Write-Host "ERROR: $details" -ForegroundColor Red
        Write-Host "Additional logging error: $($_.Exception.Message)" -ForegroundColor Red
    }
    Write-Host ("`n" + (Get-SetupText 'failed') + " $script:SetupLog") -ForegroundColor Red
}
finally {
    if ($script:TempRoot -and (Test-Path $script:TempRoot)) {
        Remove-Item -Recurse -Force $script:TempRoot -ErrorAction SilentlyContinue
    }
    if ($script:SetupLock) {
        try { $script:SetupLock.Dispose() } catch {}
        $script:SetupLock = $null
        Remove-Item -Force $SetupLockPath -ErrorAction SilentlyContinue
    }
}

exit $exitCode
