// Test helper: voice.ts touches the browser's speech objects when it loads.
// Importing this module first gives it harmless fakes.
globalThis.window = {} as never
globalThis.speechSynthesis = { getVoices: () => [], addEventListener() {}, cancel() {}, speak() {} } as never
