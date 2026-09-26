$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$workspaceRoot = Split-Path -Parent $projectRoot
$defaultCompiler = 'C:\Users\Naszt\.cache\codex-emsdk\upstream\emscripten\em++.exe'
$compiler = if ($env:EMXX) { $env:EMXX } elseif (Test-Path -LiteralPath $defaultCompiler) { $defaultCompiler } else { 'em++' }
$source = Join-Path $PSScriptRoot 'formal_wasm.cpp'
$output = Join-Path $projectRoot 'tree\covering-formal.mjs'
$compat = Join-Path $PSScriptRoot 'compat'
$examples = Join-Path $workspaceRoot '01_主线\形式化验证\examples'

$embed = @(
  '40.nrec', '40.cproof',
  '42.nrec', '42.cproof', '42.nrep',
  '43.nrec', '43.cproof',
  '44.nrec', '44.cproof', '44.nrep',
  'finite_classic.box'
)
$arguments = @(
  $source,
  '-std=c++20',
  '-O3',
  '-I', $compat,
  '--bind',
  '-sMODULARIZE=1',
  '-sEXPORT_ES6=1',
  '-sENVIRONMENT=worker',
  '-sALLOW_MEMORY_GROWTH=1',
  '-sMAXIMUM_MEMORY=2147483648',
  '-sDISABLE_EXCEPTION_CATCHING=0',
  '-sFILESYSTEM=1',
  '-sSINGLE_FILE=1',
  '-sASSERTIONS=0'
)
foreach ($name in $embed) {
  $arguments += '--embed-file'
  $arguments += "$(Join-Path $examples $name)@/app/examples/$name"
}
$arguments += '-o'
$arguments += $output

& $compiler @arguments
if ($LASTEXITCODE -ne 0) { throw "Emscripten 形式化内核编译失败，退出码 $LASTEXITCODE" }
Write-Output "generated $output"
