$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$defaultCompiler = 'C:\Users\Naszt\.cache\codex-emsdk\upstream\emscripten\em++.exe'
$compiler = if ($env:EMXX) { $env:EMXX } elseif (Test-Path -LiteralPath $defaultCompiler) { $defaultCompiler } else { 'em++' }
& $compiler (Join-Path $PSScriptRoot 'construction_view.cpp') `
  -std=c++20 -O2 -I (Join-Path $PSScriptRoot 'compat') --bind `
  -sMODULARIZE=1 -sEXPORT_ES6=1 '-sENVIRONMENT=web,worker,node' `
  -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 `
  -sFILESYSTEM=0 -sSINGLE_FILE=1 -sASSERTIONS=0 `
  -o (Join-Path $projectRoot 'tree/construction-view.mjs')
if ($LASTEXITCODE -ne 0) { throw '构造显示内核编译失败' }
Write-Output 'generated tree/construction-view.mjs'
