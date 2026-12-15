import { cleanName, cleanSlug, toSearchText } from '../utils/text.js';

describe('category text helpers', () => {
  it('cleans Vietnamese slugs', () => {
    expect(cleanSlug('  Thông tin  tổng quan!! ')).toBe('thong-tin-tong-quan');
    expect(cleanSlug('Đăng ký / Đổi mật khẩu')).toBe('dang-ky-doi-mat-khau');
    expect(cleanSlug('!!!')).toBe('');
  });

  it('treats composed and decomposed input the same', () => {
    const composed = 'Hướng dẫn'.normalize('NFC');
    const decomposed = composed.normalize('NFD');
    expect(cleanName(decomposed)).toBe(composed);
    expect(cleanSlug(decomposed)).toBe('huong-dan');
    expect(toSearchText(decomposed)).toBe('huong dan');
  });

  it('collapses whitespace in names and keeps accents', () => {
    expect(cleanName('  Bàn   làm  việc ')).toBe('Bàn làm việc');
  });
});
