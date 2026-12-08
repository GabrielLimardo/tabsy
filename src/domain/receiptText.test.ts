import { describe, expect, it } from 'vitest';
import { parseReceiptText, priceToCents } from './receiptText';

describe('priceToCents', () => {
  it('entiende coma y punto decimal, miles y negativos', () => {
    expect(priceToCents('1,25')).toBe(125);
    expect(priceToCents('1.25')).toBe(125);
    expect(priceToCents('1.234,56')).toBe(123456);
    expect(priceToCents('1,234.56')).toBe(123456);
    expect(priceToCents('-0,50')).toBe(-50);
    expect(priceToCents('$ 12,00')).toBe(1200);
    expect(priceToCents('12')).toBeNull();
  });
});

describe('parseReceiptText', () => {
  it('ticket de supermercado español', () => {
    const r = parseReceiptText(`MERCADONA, S.A.
C/ MAYOR 12 MADRID
TEL 912345678
12/03/2026 18:45 OP: 123456
FACTURA SIMPLIFICADA: 2345-012-123456
Descripción P. Unit Importe
1 LECHE ENTERA 1L 1,05 A
2 PAN BARRA 0,60 1,20 A
1 ACEITE OLIVA 5,95 B
DESCUENTO 0,50
TOTAL (€) 7,70
TARJETA BANCARIA 7,70
IVA BASE CUOTA
4% 6,48 0,26`);
    expect(r.merchant).toBe('MERCADONA, S.A.');
    expect(r.date).toBe('2026-03-12');
    expect(r.total).toBe(770);
    expect(r.items).toEqual([
      { name: 'LECHE ENTERA 1L', amount: 105 },
      { name: 'PAN BARRA', amount: 120 },
      { name: 'ACEITE OLIVA', amount: 595 },
      { name: 'DESCUENTO', amount: -50 },
    ]);
  });

  it('ticket argentino con $ y miles con punto', () => {
    const r = parseReceiptText(`Café Tortoni
Fecha: 05/11/26
2 x Café con leche $ 4.500,00
Medialunas $ 3.200,00
Subtotal $ 7.700,00
Propina 770,00
Total $ 8.470,00`);
    expect(r.merchant).toBe('Café Tortoni');
    expect(r.date).toBe('2026-11-05');
    expect(r.total).toBe(847000);
    expect(r.items).toEqual([
      { name: 'Café con leche', amount: 450000 },
      { name: 'Medialunas', amount: 320000 },
      { name: 'Propina', amount: 77000 },
    ]);
  });

  it('texto sin precios no inventa productos', () => {
    expect(parseReceiptText('hola\nnada que ver').items).toEqual([]);
  });
});
