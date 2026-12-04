const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

// Execute the actual module with isolated environment variables, including its
// initialization of all three upstream origins. No network requests are needed.
const source = readFileSync(require.resolve('../api/_shared/upstreams.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function loadUpstreams(env) {
  const exports = {};
  runInNewContext(outputText, { exports, process: { env } });
  return exports;
}

for (const [chain, prefix] of [
  ['omachain-mainnet', ''],
  ['omachain-testnet', 'test.'],
  ['omachain-devnet', 'dev.'],
]) {
  test(`${chain} selects all service origins`, () => {
    const upstreams = loadUpstreams({ OMATRUST_ACTIVE_CHAIN: chain });
    assert.equal(upstreams.BACKEND_ORIGIN, `https://${prefix}backend.omatrust.org`);
    assert.equal(upstreams.REPUTATION_ORIGIN, `https://${prefix}app.omatrust.org`);
    assert.equal(upstreams.REGISTRY_ORIGIN, `https://${prefix}registry.omatrust.org`);
  });
}

for (const chain of [undefined, '', ' ', 'omachain-typo', 'toString', '__proto__']) {
  test(`rejects missing or invalid chain: ${JSON.stringify(chain)}`, () => {
    for (const overrides of [
      {},
      {
        OMATRUST_BACKEND_DOMAIN: 'https://custom.example/',
        OMATRUST_REPUTATION_DOMAIN: 'localhost:3001',
        OMATRUST_REGISTRY_DOMAIN: '127.0.0.1:3002',
      },
    ]) {
      assert.throws(
        () => loadUpstreams({ ...overrides, OMATRUST_ACTIVE_CHAIN: chain }),
        /OMATRUST_ACTIVE_CHAIN must be explicitly set to omachain-mainnet, omachain-testnet, or omachain-devnet/
      );
    }
  });
}

test('preserves domain and local overrides with an explicit valid chain', () => {
  const upstreams = loadUpstreams({
    OMATRUST_ACTIVE_CHAIN: 'omachain-testnet',
    OMATRUST_BACKEND_DOMAIN: 'custom.example',
    OMATRUST_REPUTATION_DOMAIN: 'https://custom-app.example/',
    OMATRUST_REGISTRY_DOMAIN: 'localhost:3001/',
  });
  assert.equal(upstreams.BACKEND_ORIGIN, 'https://test.custom.example');
  assert.equal(upstreams.REPUTATION_ORIGIN, 'https://custom-app.example');
  assert.equal(upstreams.REGISTRY_ORIGIN, 'http://localhost:3001');
  assert.equal(upstreams.buildServiceUrl('127.0.0.1:3002/'), 'http://127.0.0.1:3002');
});
