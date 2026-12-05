import { describe, expect, it } from 'vitest';
import { detectLang, fold, sentences, stem, terms } from '../src/lib/text';

describe('text', () => {
  it('folds Vietnamese diacritics', () => {
    expect(fold('Cây nhị phân tìm kiếm đơn')).toBe('Cay nhi phan tim kiem don');
  });
  it('folds Spanish accents cleanly', () => {
    expect(fold('El átomo, la tabla periódica y los isótopos de hidrógeno')).toBe(
      'El atomo, la tabla periodica y los isotopos de hidrogeno',
    );
    expect(terms('¿Qué es un isótopo?')).toEqual(terms('Que es un isotopo'));
  });
  it('accented and unaccented queries produce the same terms', () => {
    expect(terms('sắp xếp nhanh')).toEqual(terms('sap xep nhanh'));
    expect(terms('sắp xếp nhanh')).toContain('sap_xep');
  });
  it('keeps "lá" (leaf) while dropping the copula "là"', () => {
    expect(terms('nút lá là gì')).toContain('la');
    expect(terms('nó là')).not.toContain('la');
  });
  it('stems English/Spanish plurals and scientific forms without touching Vietnamese', () => {
    expect(stem('mitochondrion')).toBe('mitochondria');
    expect(stem('mitochondria')).toBe('mitochondria');
    expect(stem('isótopos')).toBe('isótopo');
    expect(stem('electrones')).toBe('electron');
    expect(stem('cells')).toBe('cell');
    expect(stem('bodies')).toBe('body');
    expect(stem('processes')).toBe('process');
    expect(stem('nucleus')).toBe('nucleus');
    expect(stem('photosynthesis')).toBe('photosynthesis');
    expect(stem('thủ')).toBe('thủ');
    expect(stem('đô')).toBe('đô');
  });
  it('detects document language for vi, en, es, and fr', () => {
    expect(detectLang('Sắp xếp nhanh là một thuật toán chia để trị dùng chốt để phân hoạch mảng.')).toBe('vi');
    expect(detectLang('The cell is the basic structural and functional unit of all forms of life and organisms.')).toBe('en');
    expect(detectLang('El átomo es la unidad fundamental de los elementos químicos y está formado por protones y neutrones.')).toBe('es');
    expect(detectLang('La cellule est l’unité structurale et fonctionnelle de tous les organismes vivants dans la nature.')).toBe('fr');
  });
  it('sentence spans are exact substrings and keep O(n log n) and e.g. intact', () => {
    const s = 'Sắp xếp trộn có độ phức tạp O(n log n). Hệ số tải thường là 0,75! Xong?';
    const sp = sentences(s);
    expect(sp.map((x) => x.text)).toEqual(['Sắp xếp trộn có độ phức tạp O(n log n).', 'Hệ số tải thường là 0,75!', 'Xong?']);
    for (const x of sp) expect(s.slice(x.start, x.end)).toBe(x.text);

    const en = 'RNA is used for information transport (e.g., mRNA) and enzymatic functions. DNA stores genetic material.';
    expect(sentences(en).map((x) => x.text)).toEqual([
      'RNA is used for information transport (e.g., mRNA) and enzymatic functions.',
      'DNA stores genetic material.',
    ]);
  });
});
