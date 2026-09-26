'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const source = path.join(projectRoot, 'cpp', 'parser_bridge.cpp');
const executable = path.join(os.tmpdir(), `covering-formal-bridge-${process.pid}${process.platform === 'win32' ? '.exe' : ''}`);
const finder = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['g++'], { encoding: 'utf8' });

if (finder.status !== 0) throw new Error('找不到 g++，无法执行形式化桥接测试');
const compiler = finder.stdout.split(/\r?\n/).find(Boolean).trim();
const environment = { ...process.env };
environment.PATH = `${path.dirname(compiler)}${path.delimiter}${environment.PATH || ''}`;

const build = spawnSync(compiler, ['-std=c++20', '-O0', '-o', executable, source], {
  cwd: projectRoot,
  encoding: 'utf8',
  env: environment
});
if (build.status !== 0) throw new Error(`形式化桥接编译失败：\n${build.stderr || build.stdout}`);

function run(args, input) {
  const result = spawnSync(executable, args, { input, encoding: 'utf8', env: environment });
  assert.equal(result.status, 0, result.stderr || `${args.join(' ')} failed`);
  const value = JSON.parse(result.stdout);
  assert.equal(value.ok, true, value.error);
  return value;
}

try {
  const recursive = '5^\\uparrow(1,2^\\uparrow,3^\\uparrow,0)+7^\\uparrow(1,2^\\uparrow,3^\\uparrow,5^\\uparrow\\_3,5^\\uparrow\\_32^\\uparrow,5^\\uparrow\\_33^\\uparrow)';
  const analyzed = run(['analyze'], recursive);
  assert.equal(analyzed.plus.finished, true);
  assert.equal(analyzed.plus.resultText, '1');
  assert.equal(analyzed.sub.ok, false);
  assert.equal(analyzed.audit.distinct.ok, true);
  assert.equal(analyzed.audit.finiteExit.ok, true);
  assert.equal(analyzed.audit.cones.length, 12);

  const finite = run(['analyze'], '2(1,2_0)+3(1,2_1,2_{11})');
  assert.equal(finite.plus.finished, true);
  assert.equal(finite.sub.finished, true);

  const first = '5^\\uparrow(1,2^\\uparrow,3^\\uparrow,0)';
  const second = '7^\\uparrow(1,2^\\uparrow,3^\\uparrow,5^\\uparrow\\_3,5^\\uparrow\\_32^\\uparrow,5^\\uparrow\\_33^\\uparrow)';
  const added = run(['rewrite', 'plus', first], '0');
  assert.equal(added.afterText, '5↑(1,1,1,0)');
  const complement = run(['rewrite', 'complement', '', 'finite'], added.afterText);
  assert.equal(complement.afterText, '5↑(0,0,0,1)');
  const removed = run(['rewrite', 'sub', second, 'finite'], complement.afterText);
  assert.equal(removed.afterText, '0');

  const unfolded = run(['rewrite', 'unfold', ''], '2↑');
  assert.equal(unfolded.afterText, '2(1,2↑(1))');
} finally {
  fs.rmSync(executable, { force: true });
}

console.log('formal bridge passed: plus, sub, audit, complement and unfolding');
