<#
.SYNOPSIS
  1-Command Signed Play Store Release AAB Builder for AtithiFlow Mobile (Windows)
  - Reads upload keystore credentials from ../MVP/playstore-keystore/KEYSTORE_BACKUP_DO_NOT_SHARE.txt
  - Syncs mobile to ultra-short path C:\a (prevents Windows 260-char MAX_PATH Ninja crash)
  - Builds signed multi-arch (armeabi-v7a + arm64-v8a) release bundle -> ../MVP/AtithiFlow-release.aab
  - Verifies signature with jarsigner
#>

param(
    [switch]$CleanPrebuild,
    [switch]$MultiArch
)

$ErrorActionPreference = "Stop"
$sw = [System.Diagnostics.Stopwatch]::StartNew()

$MobileSrc = $PSScriptRoot
$MvpRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$KsDir = Join-Path $MvpRoot "playstore-keystore"
$KsInfoFile = Join-Path $KsDir "KEYSTORE_BACKUP_DO_NOT_SHARE.txt"
$BuildDir = "C:\a"
$CxxDir = "C:\c"
$OutputAab = Join-Path $MvpRoot "AtithiFlow-release.aab"

if (-not (Test-Path $KsInfoFile)) {
    throw "Missing keystore backup config at $KsInfoFile. Generate an upload keystore first."
}

$ksConfig = @{}
foreach ($line in (Get-Content $KsInfoFile)) {
    if ($line -match "^([^=]+)=(.*)$") {
        $ksConfig[$Matches[1].Trim()] = $Matches[2].Trim()
    }
}

$KsPath = $ksConfig["KEYSTORE_PATH"]
$KeyAlias = $ksConfig["KEY_ALIAS"]
$StorePass = $ksConfig["STORE_PASSWORD"]
$KeyPass = $ksConfig["KEY_PASSWORD"]
if (-not (Test-Path $KsPath) -or -not $KeyAlias -or -not $StorePass -or -not $KeyPass) {
    throw "Incomplete keystore configuration in $KsInfoFile"
}

$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "C:\Users\Comrade\AppData\Local\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:CI = "1"
$env:NODE_ENV = "production"
$env:CMAKE_BUILD_PARALLEL_LEVEL = "2"
if (-not $env:SENTRY_AUTH_TOKEN) {
    $env:SENTRY_DISABLE_AUTO_UPLOAD = "true"
    $env:SENTRY_DISABLE_NATIVE_DEBUG_UPLOAD = "true"
}
$Arch = if ($MultiArch) { "armeabi-v7a,arm64-v8a" } else { "arm64-v8a" }

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  ATITHIFLOW PLAY STORE RELEASE AAB BUILDER" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "Source : $MobileSrc"
Write-Host "Staging: $BuildDir (CMake: $CxxDir)"
Write-Host "Output : $OutputAab"

New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null
New-Item -ItemType Directory -Force -Path $CxxDir | Out-Null

$excludeDirs = @(".git", ".expo", "android\app\build", "android\app\.cxx")
if (-not $CleanPrebuild -and (Test-Path (Join-Path $BuildDir "android"))) {
    $excludeDirs += "android"
}

Write-Host "[1/5] Syncing project to ultra-short path $BuildDir ..."
robocopy $MobileSrc $BuildDir /E /MT:16 /R:1 /W:1 /XD $excludeDirs /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) {
    throw "Robocopy failed with exit code $LASTEXITCODE"
}

Push-Location $BuildDir
$TempKsDest = Join-Path $BuildDir "android\app\atithiflow-upload.jks"
try {
    if ($CleanPrebuild -or -not (Test-Path (Join-Path $BuildDir "android"))) {
        Write-Host "[2/5] Generating native Android project (expo prebuild --clean)..."
        if (Test-Path (Join-Path $BuildDir "android")) {
            Remove-Item -Recurse -Force (Join-Path $BuildDir "android")
        }
        npx expo prebuild --platform android --clean
        if ($LASTEXITCODE -ne 0) { throw "expo prebuild failed" }
    } else {
        Write-Host "[2/5] Reusing existing android/ project (pass -CleanPrebuild to regenerate)"
    }

    Write-Host "[3/5] Configuring Play Store multi-arch, CMake short-object-path & release signing..."
    Copy-Item $KsPath $TempKsDest -Force

    $gradlePropsPath = Join-Path $BuildDir "android\gradle.properties"
    $props = Get-Content $gradlePropsPath -Raw
    $props = $props -replace "reactNativeArchitectures=.*", "reactNativeArchitectures=$Arch"
    $props = $props -replace "org\.gradle\.parallel=.*", "org.gradle.parallel=false"
    $props = $props -replace "android\.enableMinifyInReleaseBuilds=.*", "android.enableMinifyInReleaseBuilds=false"
    if ($props -match "org\.gradle\.jvmargs=.*") {
        $props = $props -replace "org\.gradle\.jvmargs=.*", "org.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=384m"
    } else {
        $props += "`r`norg.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=384m`r`n"
    }
    $props = ($props -split "`r?`n" | Where-Object { $_ -notmatch "^ATITHIFLOW_UPLOAD_" }) -join "`r`n"
    $props += @"
`r`nATITHIFLOW_UPLOAD_STORE_FILE=atithiflow-upload.jks
ATITHIFLOW_UPLOAD_KEY_ALIAS=$KeyAlias
ATITHIFLOW_UPLOAD_STORE_PASSWORD=$StorePass
ATITHIFLOW_UPLOAD_KEY_PASSWORD=$KeyPass
"@
    Set-Content -Path $gradlePropsPath -Value $props -NoNewline

    $appGradlePath = Join-Path $BuildDir "android\app\build.gradle"
    $appGradle = Get-Content $appGradlePath -Raw
    if ($appGradle -notmatch "CMAKE_OBJECT_PATH_MAX") {
        $appGradle = $appGradle -replace "(buildConfigField\s+`"String`",\s+`"REACT_NATIVE_RELEASE_LEVEL`".*)", "`$1`r`n        externalNativeBuild {`r`n            cmake {`r`n                arguments `"-DCMAKE_OBJECT_PATH_MAX=180`"`r`n            }`r`n        }"
    }
    if ($appGradle -notmatch "buildStagingDirectory") {
        $appGradle = $appGradle -replace "(namespace\s+'com\.atithiflow\.app')", "`$1`r`n    externalNativeBuild {`r`n        cmake {`r`n            buildStagingDirectory file(`"C:/c`")`r`n        }`r`n    }"
    }
    if ($appGradle -notmatch "ATITHIFLOW_UPLOAD_STORE_FILE") {
        $releaseSigningBlock = @"
        release {
            if (project.hasProperty('ATITHIFLOW_UPLOAD_STORE_FILE')) {
                storeFile file(ATITHIFLOW_UPLOAD_STORE_FILE)
                storePassword ATITHIFLOW_UPLOAD_STORE_PASSWORD
                keyAlias ATITHIFLOW_UPLOAD_KEY_ALIAS
                keyPassword ATITHIFLOW_UPLOAD_KEY_PASSWORD
            }
        }
"@
        $appGradle = $appGradle -replace "(signingConfigs\s*\{)", "`$1`r`n$releaseSigningBlock"
        $appGradle = $appGradle -replace "(release\s*\{[\s\S]*?signingConfig\s+)signingConfigs\.debug", "`${1}signingConfigs.release"
    }
    Set-Content -Path $appGradlePath -Value $appGradle -NoNewline

    Write-Host "[4/5] Compiling signed release Android App Bundle ($Arch, low-RAM safe mode)..."
    Set-Location (Join-Path $BuildDir "android")
    .\gradlew.bat --stop | Out-Null
    .\gradlew.bat bundleRelease --no-daemon --max-workers=1 --console=plain "-PreactNativeArchitectures=$Arch"
    if ($LASTEXITCODE -ne 0) { throw "Gradle bundleRelease failed" }

    $aabSrc = Join-Path $BuildDir "android\app\build\outputs\bundle\release\app-release.aab"
    if (-not (Test-Path $aabSrc)) { throw "Built AAB not found at $aabSrc" }

    Copy-Item $aabSrc $OutputAab -Force

    Write-Host "[5/5] Verifying AAB cryptographic signature..."
    & "$env:JAVA_HOME\bin\jarsigner.exe" -verify $OutputAab
    if ($LASTEXITCODE -ne 0) { throw "jarsigner signature verification failed" }

    $sw.Stop()
    $sizeMb = [Math]::Round((Get-Item $OutputAab).Length / 1MB, 2)
    Write-Host ""
    Write-Host "[SUCCESS] Signed AtithiFlow-release.aab ready in $($sw.Elapsed.ToString('mm\:ss')) ($sizeMb MB)" -ForegroundColor Green
    Write-Host "Saved to: $OutputAab" -ForegroundColor Green
}
finally {
    if (Test-Path $TempKsDest) {
        Remove-Item $TempKsDest -Force -ErrorAction SilentlyContinue
    }
    Pop-Location
}
