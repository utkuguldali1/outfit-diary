// Shared loader for MediaPipe Tasks Vision (runs fully in the browser).
// The library and models are fetched once on first use, then cached for offline use.
const VER = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`;

let base = null;
export async function vision() {
  if (!base) {
    base = (async () => {
      const lib = await import(LIB);
      const files = await lib.FilesetResolver.forVisionTasks(WASM);
      return { lib, files };
    })().catch((e) => { base = null; throw e; });
  }
  return base;
}

// Creates a task, preferring the GPU and falling back to the CPU.
// cpuOnly: quantized models (int8) fail to dequantize on the GPU delegate.
export async function createTask(Task, options, { cpuOnly = false } = {}) {
  const { files } = await vision();
  if (cpuOnly) return Task.createFromOptions(files, { ...options, baseOptions: { ...options.baseOptions, delegate: 'CPU' } });
  try { return await Task.createFromOptions(files, { ...options, baseOptions: { ...options.baseOptions, delegate: 'GPU' } }); }
  catch { return Task.createFromOptions(files, { ...options, baseOptions: { ...options.baseOptions, delegate: 'CPU' } }); }
}
