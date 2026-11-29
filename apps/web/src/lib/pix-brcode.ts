/**
 * Static Pix BR Code (EMV merchant-presented QR code) encoding and decoding.
 * Layout follows the BR Code specification: ID + two-digit length + value, closed by a
 * CRC16-CCITT (polynomial 0x1021, initial value 0xFFFF) over the whole payload including "6304".
 */

function field(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function sanitize(value: string, maxLength: number): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .-]/g, '')
    .toUpperCase()
    .slice(0, maxLength);
}

export function buildPixBrCode(params: {
  key: string;
  merchantName: string;
  merchantCity: string;
  /** Decimal string with a dot separator, for example "19.90". */
  amount?: string;
  txid?: string;
}): string {
  const merchantAccount = field('00', 'br.gov.bcb.pix') + field('01', params.key);
  const payload =
    field('00', '01') +
    field('26', merchantAccount) +
    field('52', '0000') +
    field('53', '986') +
    (params.amount ? field('54', params.amount) : '') +
    field('58', 'BR') +
    field('59', sanitize(params.merchantName, 25) || 'NYX') +
    field('60', sanitize(params.merchantCity, 15) || 'SAO PAULO') +
    field('62', field('05', params.txid ?? '***')) +
    '6304';
  return `${payload}${crc16(payload)}`;
}

function parseFields(payload: string): Map<string, string> {
  const fields = new Map<string, string>();
  let position = 0;
  while (position < payload.length) {
    const id = payload.slice(position, position + 2);
    const length = Number(payload.slice(position + 2, position + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(length)) {
      throw new Error('Malformed BR Code');
    }
    const value = payload.slice(position + 4, position + 4 + length);
    if (value.length !== length) {
      throw new Error('Malformed BR Code');
    }
    fields.set(id, value);
    position += 4 + length;
  }
  return fields;
}

/**
 * Decodes a static Pix BR Code. Throws when the checksum or structure is invalid.
 */
export function parsePixBrCode(rawPayload: string): { key: string; amount: string | null } {
  const payload = rawPayload.trim();
  const crcIndex = payload.lastIndexOf('6304');
  if (crcIndex < 0 || payload.length !== crcIndex + 8) {
    throw new Error('Missing BR Code checksum');
  }
  if (crc16(payload.slice(0, crcIndex + 4)) !== payload.slice(crcIndex + 4).toUpperCase()) {
    throw new Error('Invalid BR Code checksum');
  }

  const fields = parseFields(payload.slice(0, crcIndex));
  const merchantAccount = fields.get('26');
  if (!merchantAccount) {
    throw new Error('BR Code does not contain a Pix key');
  }
  const accountFields = parseFields(merchantAccount);
  const key = accountFields.get('01');
  if (accountFields.get('00')?.toLowerCase() !== 'br.gov.bcb.pix' || !key) {
    throw new Error('BR Code does not contain a Pix key');
  }
  return { key, amount: fields.get('54') ?? null };
}
