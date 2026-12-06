'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const scriptsRoot = path.join(root, 'scripts');
const testFiles = [
  'dn360-unit.test.js',
  'dbx160a-unit.test.js',
  'spx990-unit.test.js',
  'master-limiter-unit.test.js'
];
let failures = 0;

function runNode(args, label) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`${label} failed: ${result.error.message}`);
    failures++;
  } else if (result.status !== 0) {
    console.error(`${label} exited with code ${result.status}.`);
    failures++;
  }
}

function checkJavaScript(directory) {
  fs.readdirSync(directory, { withFileTypes: true }).forEach(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) checkJavaScript(file);
    else if (entry.isFile() && file.endsWith('.js')) runNode(['--check', file], `Syntax check ${path.relative(root, file)}`);
  });
}

checkJavaScript(scriptsRoot);
checkJavaScript(path.join(root, 'tests'));
testFiles.forEach(file => runNode([path.join(root, 'tests', file)], `DSP test ${file}`));
if (failures) process.exitCode = 1;
else console.log('All JavaScript syntax and DSP tests passed.');
