import { describe, expect, it } from 'vitest';
import { buildReport, scrub } from './errorReports';

describe('informes de fallos: limpieza', () => {
  it('saca URLs, rutas con ids, correos y tokens largos', () => {
    const s = scrub('Fallo en https://tabsy-2b313.web.app/#/g/AbCdEfGhIjKlMnOpQrStUv?tab=x de ana@mail.com id AbCdEfGhIjKlMnOpQrStUvWx', 1000);
    expect(s).not.toMatch(/tabsy-2b313|AbCdEf|ana@|mail\.com/);
  });

  it('de la pila deja solo archivo:línea:columna', () => {
    const s = scrub('at f (https://tabsy-2b313.web.app/assets/index-DdFcg0YX.js:10:20)', 1000);
    expect(s).toBe('at f (index-DdFcg0YX.js:10:20)');
  });

  it('arma el informe con tope de largo y sin datos extra', () => {
    const err = new Error('x'.repeat(1000));
    const r = buildReport(err, 'error', '1.3.0', 'web', 5);
    expect(Object.keys(r).sort()).toEqual(['at', 'kind', 'message', 'platform', 'stack', 'version']);
    expect(r.message.length).toBeLessThanOrEqual(300);
    expect(r.stack.length).toBeLessThanOrEqual(2000);
    expect(buildReport('texto', 'rejection', '1.3.0', 'android', 5).message).toBe('texto');
  });
});
