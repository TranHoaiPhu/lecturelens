import { describe, expect, it } from 'vitest';
import { fold, sentences, terms } from '../src/lib/text';

describe('text', () => {
  it('folds Vietnamese diacritics', () => {
    expect(fold('Cây nhị phân tìm kiếm đơn')).toBe('Cay nhi phan tim kiem don');
  });
  it('accented and unaccented queries produce the same terms', () => {
    expect(terms('sắp xếp nhanh')).toEqual(terms('sap xep nhanh'));
    expect(terms('sắp xếp nhanh')).toContain('sap_xep');
  });
  it('keeps "lá" (leaf) while dropping the copula "là"', () => {
    expect(terms('nút lá là gì')).toContain('la');
    expect(terms('nó là')).not.toContain('la');
  });
  it('sentence spans are exact substrings and keep O(n log n) intact', () => {
    const s = 'Sắp xếp trộn có độ phức tạp O(n log n). Hệ số tải thường là 0,75! Xong?';
    const sp = sentences(s);
    expect(sp.map((x) => x.text)).toEqual(['Sắp xếp trộn có độ phức tạp O(n log n).', 'Hệ số tải thường là 0,75!', 'Xong?']);
    for (const x of sp) expect(s.slice(x.start, x.end)).toBe(x.text);
  });
});
