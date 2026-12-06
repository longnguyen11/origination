'use strict';

const fs = require('node:fs');

// Decode a .env file. Handles UTF-8, UTF-8 with BOM, and UTF-16 LE/BE with BOM
// (Windows PowerShell's `>` redirect writes UTF-16 LE).
function decode(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

// Minimal .env loader. Never overrides a variable that is already set, even to empty.
// Returns { found, bytes, names } for diagnostics. Values are never returned or logged.
function loadEnvFile(file, env = process.env) {
  if (!fs.existsSync(file)) return { found: false, bytes: 0, names: [] };
  const buf = fs.readFileSync(file);
  const names = [];
  for (const line of decode(buf).split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    names.push(m[1]);
    let val = m[2];
    if (/^(['"]).*\1$/.test(val)) val = val.slice(1, -1);
    if (env[m[1]] === undefined) env[m[1]] = val;
  }
  return { found: true, bytes: buf.length, names };
}

// One line that says why a .env gave no Plaid config, without any values.
function describeEnvFile(info) {
  if (!info.found) return '.env not found';
  if (info.bytes === 0) return '.env exists but is empty (0 bytes). Save the file, then restart';
  const need = ['PLAID_CLIENT_ID', 'PLAID_SECRET'].filter((n) => !info.names.includes(n));
  return need.length ? `.env has no ${need.join(' or ')} line` : '.env has both names';
}

module.exports = { loadEnvFile, describeEnvFile };
