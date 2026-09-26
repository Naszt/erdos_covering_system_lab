let modulePromise = null;

async function formalModule() {
  if (!modulePromise) {
    modulePromise = import('./covering-formal.mjs?v=20260906b')
      .then(({ default: createModule }) => createModule());
  }
  return modulePromise;
}

self.addEventListener('message', async (event) => {
  const { requestId, command, input, id, block, first, second, third } = event.data || {};
  try {
    const module = await formalModule();
    const result = JSON.parse(module.runFormalCommand(
      String(command || ''),
      String(input || ''),
      Number(id) || 0,
      String(block || ''),
      Number(first) || 0,
      Number(second) || 0,
      Number(third) || 0
    ));
    self.postMessage({ requestId, result });
  } catch (error) {
    self.postMessage({
      requestId,
      result: { ok: false, code: 1, output: '', error: error && error.message ? error.message : String(error) }
    });
  }
});
