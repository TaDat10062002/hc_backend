// Bỏ dấu tiếng Việt và chuyển chữ thường. Ghép lại NFC để chữ viết khác giữ nguyên độ dài.
const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFC');

export const cleanName = (value: string) =>
  value.normalize('NFC').replace(/\s+/g, ' ').trim();

export const toSearchText = (value: string) => fold(cleanName(value));

export const cleanSlug = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// Dùng chung cho DTO tạo và sửa category và section.
export const toName = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? cleanName(value) : value;

export const toSlug = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? cleanSlug(value) : value;

export const ICON_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
