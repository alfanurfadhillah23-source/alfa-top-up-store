export interface QrisPayloadInput {
  merchantName: string;
  merchantCity: string;
  merchantAccount: string;
  nmid: string;
  amount: number;
  invoiceCode: string;
}

interface EmvTlvTag {
  tag: string;
  value: string;
}

function formatTlv(tag: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${tag}${len}${value}`;
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvTlv(payload: string): EmvTlvTag[] | null {
  const tags: EmvTlvTag[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const tag = payload.slice(i, i + 2);
    const lenStr = payload.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null;
    const len = Number(lenStr);
    const valEnd = i + 4 + len;
    if (valEnd > payload.length) return null;
    tags.push({ tag, value: payload.slice(i + 4, valEnd) });
    i = valEnd;
  }
  return tags;
}

export function validateOfficialQrisString(rawPayload: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = rawPayload.trim();
  if (!trimmed) {
    return { valid: false, error: 'String QRIS kosong.' };
  }
  if (!trimmed.startsWith('000201')) {
    return { valid: false, error: 'String QRIS harus diawali dengan 000201 (standar EMVCo QRIS).' };
  }
  if (trimmed.length < 40 || trimmed.length > 512) {
    return { valid: false, error: 'Panjang string QRIS tidak valid.' };
  }

  const crcTagIdx = trimmed.length - 8;
  if (trimmed.slice(crcTagIdx, crcTagIdx + 4) !== '6304') {
    return { valid: false, error: 'String QRIS harus diakhiri checksum CRC16 (6304XXXX).' };
  }

  const expectedCrc = computeCrc16Ccitt(trimmed.slice(0, -4));
  const actualCrc = trimmed.slice(-4).toUpperCase();
  if (expectedCrc !== actualCrc) {
    return { valid: false, error: 'Checksum CRC16 string QRIS tidak cocok. Pastikan menyalin QRIS utuh tanpa terpotong.' };
  }

  const parsed = parseEmvTlv(trimmed);
  if (!parsed) {
    return { valid: false, error: 'Struktur tag TLV QRIS tidak valid.' };
  }

  const hasCountry = parsed.some((t) => t.tag === '58' && t.value.toUpperCase() === 'ID');
  const hasMerchantTag = parsed.some((t) => {
    const n = Number(t.tag);
    return n >= 26 && n <= 51;
  });
  if (!hasCountry || !hasMerchantTag) {
    return { valid: false, error: 'String QRIS harus memuat tag merchant Indonesia (Tag 26-51 & 58=ID).' };
  }

  return { valid: true };
}

/**
 * Converts a genuine registered static merchant QRIS payload (e.g. from DANA Bisnis or GoPay Merchant)
 * into a dynamic QRIS string with the exact IDR transaction amount while keeping all authentic
 * merchant routing tags intact. Returns '' if the static QRIS string is missing or invalid.
 */
export function convertStaticQrisToDynamic(
  staticQris: string,
  amount: number
): string {
  const check = validateOfficialQrisString(staticQris);
  if (!check.valid) return '';

  const parsed = parseEmvTlv(staticQris.trim());
  if (!parsed) return '';

  const amountStr = Math.max(100, Math.round(amount)).toString();
  const rebuilt: string[] = [];
  let amountInserted = false;

  for (const entry of parsed) {
    if (entry.tag === '63' || entry.tag === '54') {
      continue;
    }
    if (entry.tag === '01') {
      rebuilt.push(formatTlv('01', '12'));
      continue;
    }
    if (entry.tag === '58' && !amountInserted) {
      rebuilt.push(formatTlv('54', amountStr));
      amountInserted = true;
    }
    rebuilt.push(formatTlv(entry.tag, entry.value));
  }

  if (!amountInserted) {
    rebuilt.push(formatTlv('54', amountStr));
  }

  const body = `${rebuilt.join('')}6304`;
  return `${body}${computeCrc16Ccitt(body)}`;
}

/**
 * Legacy helper retained strictly for structural EMVCo CRC16 unit verification;
 * not used to render unverified payment QR codes to buyers.
 */
export function buildQrisPayload(input: QrisPayloadInput): string {
  const cleanAccount = input.merchantAccount.replace(/[^0-9]/g, '') || '0895385979529';
  const cleanNmid = input.nmid.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').trim().slice(0, 24) || 'ID10200385979529';
  const cleanName = input.merchantName.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').trim().slice(0, 25) || 'ALFA TOPUP STORE';
  const cleanCity = input.merchantCity.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').trim().slice(0, 15) || 'JAKARTA';
  const cleanInvoice = input.invoiceCode.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').trim().slice(0, 25) || 'ALFAORDER';
  const amountStr = Math.max(100, Math.round(input.amount)).toString();

  const merchantInfo = [
    formatTlv('00', 'ID.CO.QRIS.WWW'),
    formatTlv('01', `93600915${cleanAccount.slice(-10)}`),
    formatTlv('02', cleanNmid),
    formatTlv('03', 'UMI'),
  ].join('');

  const withoutCrc = [
    formatTlv('00', '01'),
    formatTlv('01', '12'),
    formatTlv('26', merchantInfo),
    formatTlv('52', '5816'),
    formatTlv('53', '360'),
    formatTlv('54', amountStr),
    formatTlv('58', 'ID'),
    formatTlv('59', cleanName),
    formatTlv('60', cleanCity),
    formatTlv('62', formatTlv('01', cleanInvoice)),
    '6304',
  ].join('');

  return `${withoutCrc}${computeCrc16Ccitt(withoutCrc)}`;
}
