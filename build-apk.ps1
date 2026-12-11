<#
.SYNOPSIS
  1-Command Zero-Error Offline Android APK Builder for AtithiFlow Mobile (Windows)
  - Syncs mobile to ultra-short path C:\a (prevents Windows 260-char MAX_PATH Ninja crash)
  - Injects CMake buildStagingDirectory C:/c & CMAKE_OBJECT_PATH_MAX=180 (hashes long RN 0.88 codegen paths)
  - Forces single-arch arm64-v8a + offline JS bundle (debuggableVariants = [])
  - Stops stale Gradle daemons and builds standalone APK -> ../MVP/AtithiFlow.apk
#>

param(
    [switch]$CleanPrebuild
)

$ErrorActionPreference = "Stop"
$sw = [System.Diagnostics.Stopwatch]::StartNew()

$MobileSrc = $PSScriptRoot
$BuildDir = "C:\a"
$CxxDir = "C:\c"
$OutputApk = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path "AtithiFlow.apk"

$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "C:\Users\Comrade\AppData\Local\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:CI = "1"
if (-not $env:SENTRY_AUTH_TOKEN) {
    $env:SENTRY_DISABLE_AUTO_UPLOAD = "true"
    $env:SENTRY_DISABLE_NATIVE_DEBUG_UPLOAD = "true"
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  ATITHIFLOW OFFLINE APK BUILDER (arm64-v8a)" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "Source : $MobileSrc"
Write-Host "Staging: $BuildDir (CMake: $CxxDir)"
Write-Host "Output : $OutputApk"

New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null
New-Item -ItemType Directory -Force -Path $CxxDir | Out-Null

# Copy source + node_modules while preserving android/ & gradle cache unless -CleanPrebuild
$excludeDirs = @(".git", ".expo", "android\app\build", "android\app\.cxx")
if (-not $CleanPrebuild -and (Test-Path (Join-Path $BuildDir "android"))) {
    $excludeDirs += "android"
}

Write-Host "[1/4] Syncing project to ultra-short path $BuildDir ..."
robocopy $MobileSrc $BuildDir /E /MT:16 /R:1 /W:1 /XD $excludeDirs /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) {
    throw "Robocopy failed with exit code $LASTEXITCODE"
}

Push-Location $BuildDir
try {
    if ($CleanPrebuild -or -not (Test-Path (Join-Path $BuildDir "android"))) {
        Write-Host "[2/4] Generating native Android project (expo prebuild)..."
        if ($CleanPrebuild -and (Test-Path (Join-Path $BuildDir "android"))) {
            Remove-Item -Recurse -Force (Join-Path $BuildDir "android")
        }
        npx expo prebuild --platform android
        if ($LASTEXITCODE -ne 0) { throw "expo prebuild failed" }
    } else {
        Write-Host "[2/4] Reusing existing android/ project (pass -CleanPrebuild to regenerate)"
    }

    Write-Host "[3/4] Applying Gradle single-arch, CMake short-object-path, & offline bundle config..."
    $gradlePropsPath = Join-Path $BuildDir "android\gradle.properties"
    $props = Get-Content $gradlePropsPath -Raw
    $props = $props -replace "reactNativeArchitectures=.*", "reactNativeArchitectures=arm64-v8a"
    if ($props -notmatch "org\.gradle\.jvmargs=") {
        $props += "`r`norg.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m`r`n"
    }
    Set-Content -Path $gradlePropsPath -Value $props -NoNewline

    $appGradlePath = Join-Path $BuildDir "android\app\build.gradle"
    $appGradle = Get-Content $appGradlePath -Raw
    if ($appGradle -notmatch "debuggableVariants\s*=\s*\[\]") {
        $appGradle = $appGradle -replace "(//\s*debuggableVariants\s*=.*)", "`$1`r`n    debuggableVariants = []"
    }
    if ($appGradle -notmatch "CMAKE_OBJECT_PATH_MAX") {
        $appGradle = $appGradle -replace "(buildConfigField\s+`"String`",\s+`"REACT_NATIVE_RELEASE_LEVEL`".*)", "`$1`r`n        externalNativeBuild {`r`n            cmake {`r`n                arguments `"-DCMAKE_OBJECT_PATH_MAX=180`"`r`n            }`r`n        }"
    }
    if ($appGradle -notmatch "buildStagingDirectory") {
        $appGradle = $appGradle -replace "(namespace\s+'com\.atithiflow\.app')", "`$1`r`n    externalNativeBuild {`r`n        cmake {`r`n            buildStagingDirectory file(`"C:/c`")`r`n        }`r`n    }"
    }
    Set-Content -Path $appGradlePath -Value $appGradle -NoNewline

    Write-Host "[4/4] Cleaning stale Gradle daemons & compiling standalone APK..."
    Set-Location (Join-Path $BuildDir "android")
    .\gradlew.bat --stop | Out-Null
    .\gradlew.bat assembleDebug -PreactNativeArchitectures=arm64-v8a
    if ($LASTEXITCODE -ne 0) { throw "Gradle build failed" }

    $apkSrc = Join-Path $BuildDir "android\app\build\outputs\apk\debug\app-debug.apk"
    if (-not (Test-Path $apkSrc)) { throw "Built APK not found at $apkSrc" }

    Copy-Item $apkSrc $OutputApk -Force
    $sw.Stop()
    $sizeMb = [Math]::Round((Get-Item $OutputApk).Length / 1MB, 2)
    Write-Host ""
    Write-Host "[SUCCESS] AtithiFlow.apk ready in $($sw.Elapsed.ToString('mm\:ss')) ($sizeMb MB)" -ForegroundColor Green
    Write-Host "Saved to: $OutputApk" -ForegroundColor Green
}
finally {
    Pop-Location
}
