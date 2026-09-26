(function (root) {
  'use strict';

  const scriptUrl = document.currentScript.src;
  const moduleUrl = new URL('covering-parser.mjs?v=20260906b', scriptUrl).href;
  let modulePromise = null;

  class CppParserError extends Error {
    constructor(message) {
      super(message);
      this.name = 'CppParserError';
    }
  }

  function loadModule() {
    if (!modulePromise) {
      modulePromise = import(moduleUrl)
        .then(({ default: createModule }) => createModule())
        .catch((error) => {
          modulePromise = null;
          throw error;
        });
    }
    return modulePromise;
  }

  async function parseDocument(source, signal) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let module;
    try {
      module = await loadModule();
    } catch (error) {
      throw new CppParserError(`无法载入 covering.hpp 的 WebAssembly：${error.message}`);
    }
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');

    let result;
    try {
      result = JSON.parse(module.parseCovering(String(source || '')));
    } catch (error) {
      throw new CppParserError(`C++ 解析器返回了无法读取的结果：${error.message}`);
    }
    if (!result.ok) throw new CppParserError(result.error || 'C++ 解析失败');
    return result;
  }

  async function parse(source, signal) {
    return (await parseDocument(source, signal)).ast;
  }

  async function proveDocument(source, signal) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let module;
    try {
      module = await loadModule();
    } catch (error) {
      throw new CppParserError(`无法载入 covering.hpp 的 WebAssembly：${error.message}`);
    }
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let result;
    try {
      result = JSON.parse(module.proveCovering(String(source || '')));
    } catch (error) {
      throw new CppParserError(`C++ 证明器返回了无法读取的结果：${error.message}`);
    }
    if (!result.ok) throw new CppParserError(result.error || 'C++ 证明失败');
    return result;
  }

  async function analyzeDocument(source, options, signal) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let module;
    try {
      module = await loadModule();
    } catch (error) {
      throw new CppParserError(`无法载入 covering.hpp 的 WebAssembly：${error.message}`);
    }
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let result;
    try {
      result = JSON.parse(module.analyzeCovering(
        String(source || ''),
        Boolean(options && options.finiteExit)
      ));
    } catch (error) {
      throw new CppParserError(`C++ 形式化内核返回了无法读取的结果：${error.message}`);
    }
    if (!result.ok) throw new CppParserError(result.error || 'C++ 形式化验证失败');
    return result;
  }

  async function rewriteDocument(operation, left, right, options, signal) {
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let module;
    try {
      module = await loadModule();
    } catch (error) {
      throw new CppParserError(`无法载入 covering.hpp 的 WebAssembly：${error.message}`);
    }
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let result;
    try {
      result = JSON.parse(module.rewriteCovering(
        String(operation || ''),
        String(left || ''),
        String(right || ''),
        Boolean(options && options.finiteExit)
      ));
    } catch (error) {
      throw new CppParserError(`C++ 改写器返回了无法读取的结果：${error.message}`);
    }
    if (!result.ok) throw new CppParserError(result.error || 'C++ 改写失败');
    return result;
  }

  root.CoveringCppParser = {
    CppParserError,
    parse,
    parseDocument,
    proveDocument,
    analyzeDocument,
    rewriteDocument
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
