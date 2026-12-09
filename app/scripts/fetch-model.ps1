# Downloads the Whisper tiny files the app ships with its server code.
# The model is not committed (42 MB); run this once after cloning.
# Source: https://huggingface.co/onnx-community/whisper-tiny (MIT licence).
$ErrorActionPreference = 'Stop'
$base = 'https://huggingface.co/onnx-community/whisper-tiny/resolve/main'
$target = Join-Path $PSScriptRoot '..\model\whisper-tiny'
$files = @(
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx'
)
# The ONNX Runtime WASM binary, served by the resolver like the model.
$ort = Join-Path $PSScriptRoot '..\node_modules\onnxruntime-web\dist\ort-wasm-simd-threaded.wasm'
$ortTarget = Join-Path $PSScriptRoot '..\model\ort'
New-Item -ItemType Directory -Force $ortTarget | Out-Null
Copy-Item $ort $ortTarget -Force
# Its small JS loader ships with the panel (Custom UI resource).
Copy-Item ($ort -replace '\.wasm$', '.mjs') (Join-Path $PSScriptRoot '..\static') -Force

foreach ($file in $files) {
  $out = Join-Path $target $file
  New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
  if (-not (Test-Path $out)) { Invoke-WebRequest "$base/$file" -OutFile $out }
  '{0,-45} {1,8:N1} MB' -f $file, ((Get-Item $out).Length / 1MB)
}
