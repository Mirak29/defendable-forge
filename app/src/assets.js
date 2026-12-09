// Serves the speech model files to the panel, in chunks small enough for one
// resolver response (5 MB once base64-encoded). The files ship with the
// server code (manifest app.package.extraFiles), not with the Custom UI
// resources, so they do not count in the weekly resource quota.
import { open, stat } from 'node:fs/promises'
import path from 'node:path'

export const CHUNK_BYTES = 3 * 1024 * 1024

// Only these files can be read: the name is a key, never a path.
const ASSETS = {
  'config.json': 'model/whisper-tiny/config.json',
  'generation_config.json': 'model/whisper-tiny/generation_config.json',
  'preprocessor_config.json': 'model/whisper-tiny/preprocessor_config.json',
  'tokenizer.json': 'model/whisper-tiny/tokenizer.json',
  'tokenizer_config.json': 'model/whisper-tiny/tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx': 'model/whisper-tiny/onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx': 'model/whisper-tiny/onnx/decoder_model_merged_quantized.onnx',
  'ort-wasm-simd-threaded.wasm': 'model/ort/ort-wasm-simd-threaded.wasm',
}

export function partCount(size) {
  return Math.max(1, Math.ceil(size / CHUNK_BYTES))
}

// Returns one chunk of a known asset: { name, size, part, parts, data(base64) }.
export async function readAssetPart(name, part, root = process.cwd()) {
  const relative = ASSETS[name]
  if (!relative) return { error: `unknown asset ${name}` }
  const file = path.join(root, relative)
  const { size } = await stat(file)
  const parts = partCount(size)
  if (!Number.isInteger(part) || part < 0 || part >= parts) return { error: `part ${part} out of range` }
  const handle = await open(file, 'r')
  try {
    const length = Math.min(CHUNK_BYTES, size - part * CHUNK_BYTES)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, part * CHUNK_BYTES)
    return { name, size, part, parts, data: buffer.toString('base64') }
  } finally {
    await handle.close()
  }
}
