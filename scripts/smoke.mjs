#!/usr/bin/env node
/**
 * Smoke test ejecutable contra cualquier base URL.
 *   node scripts/smoke.mjs http://localhost:3000
 * Lo usa el desarrollador en local; en AKS lo ejecuta la composite action
 * `smoke-test` del framework a traves de un port-forward.
 */
const baseUrl = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);
const expectedBody = process.env.SMOKE_EXPECTED_BODY ?? 'Hola Mibanco Challenge';

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    return true;
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.message}`);
    return false;
  }
}

const results = [];

results.push(
  await check('GET /health devuelve 200 y status ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    if (res.status !== 200) throw new Error(`esperado 200, recibido ${res.status}`);
    const body = await res.json();
    if (body.status !== 'ok') throw new Error(`esperado status=ok, recibido ${body.status}`);
  }),
);

results.push(
  await check(`GET / contiene "${expectedBody}"`, async () => {
    const res = await fetch(`${baseUrl}/`);
    if (res.status !== 200) throw new Error(`esperado 200, recibido ${res.status}`);
    const text = await res.text();
    if (!text.includes(expectedBody)) throw new Error(`cuerpo inesperado: ${text.slice(0, 120)}`);
  }),
);

if (results.includes(false)) {
  console.error(`\nSmoke test FALLIDO contra ${baseUrl}`);
  process.exit(1);
}
console.log(`\nSmoke test OK contra ${baseUrl}`);
