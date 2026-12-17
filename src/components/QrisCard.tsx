import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Eye, QrCode } from 'lucide-react';
import {
  OFFICIAL_DANA_QR_IMAGE,
  OFFICIAL_DANA_QR_URL,
  OFFICIAL_GOPAY_QR_IMAGE,
} from '../data/defaultCatalog';
import { formatRupiah } from '../utils/pricing';

interface QrisCardProps {
  payload: string;
  merchantName: string;
  nmid: string;
  amount: number;
  invoiceCode: string;
  mode?: 'qris' | 'dana';
}

export function QrisCard({
  payload,
  merchantName,
  nmid,
  amount,
  invoiceCode,
  mode = 'qris',
}: QrisCardProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [showOriginalCard, setShowOriginalCard] = useState(false);

  useEffect(() => {
    setShowOriginalCard(false);
  }, [mode]);

  const effectiveQrValue = mode === 'dana' ? OFFICIAL_DANA_QR_URL : payload;
  const originalCardImage =
    mode === 'dana' ? OFFICIAL_DANA_QR_IMAGE : OFFICIAL_GOPAY_QR_IMAGE;

  useEffect(() => {
    let active = true;
    if (!effectiveQrValue) return;

    QRCode.toDataURL(effectiveQrValue, {
      width: 280,
      margin: 2,
      color: {
        dark: '#0B1120',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [effectiveQrValue]);

  const handleCopyAmount = async () => {
    try {
      await navigator.clipboard.writeText(String(Math.round(amount)));
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col items-center text-center">
      <div className="w-full flex items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-4">
        <div className="flex items-center gap-2 text-left">
          <QrCode
            className={`w-4 h-4 shrink-0 ${
              mode === 'dana' ? 'text-sky-600' : 'text-amber-600'
            }`}
          />
          <div>
            <p className="text-xs font-semibold text-slate-900">
              {mode === 'dana'
                ? 'QR Transfer Resmi DANA'
                : 'QRIS Merchant Resmi (Semua E-Wallet & Bank)'}
            </p>
            <p className="text-[11px] text-slate-500">
              {mode === 'dana'
                ? 'Scan langsung menggunakan aplikasi DANA'
                : 'Scan via GoPay, DANA, OVO, ShopeePay, BCA, Mandiri, BRI, BNI'}
            </p>
          </div>
        </div>
        {mode !== 'dana' && nmid && (
          <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
            {nmid}
          </span>
        )}
      </div>

      <p className="text-sm font-semibold text-slate-900 mb-0.5">
        {mode === 'dana' ? 'ALFA NUR' : merchantName}
      </p>
      <p className="text-xs text-slate-500 mb-3 font-mono-tabular">
        Invoice: {invoiceCode}
      </p>

      {showOriginalCard ? (
        <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl mb-3 max-w-[260px] w-full">
          <img
            src={originalCardImage}
            alt={
              mode === 'dana'
                ? 'Kartu QR DANA Resmi ALFA NUR'
                : `Kartu QRIS GoPay Merchant ${merchantName}`
            }
            referrerPolicy="no-referrer"
            className="w-full max-h-[340px] object-contain rounded-lg mx-auto"
          />
        </div>
      ) : (
        <div className="p-3 bg-white border border-slate-200 rounded-xl mb-3 shadow-xs">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={
                mode === 'dana'
                  ? `QR DANA ${invoiceCode}`
                  : `QRIS Pembayaran ${invoiceCode}`
              }
              className="w-52 h-52 block"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-52 h-52 bg-slate-100 rounded-lg flex items-center justify-center text-xs text-slate-500">
              Menyiapkan Kode QR...
            </div>
          )}
        </div>
      )}

      {/* Action buttons for mobile gallery scan & copy amount */}
      <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
        {(dataUrl || showOriginalCard) && (
          <a
            href={showOriginalCard ? originalCardImage : dataUrl}
            download={`${invoiceCode}-${mode === 'dana' ? 'QR-DANA' : 'QRIS'}.png`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Simpan QR
          </a>
        )}
        <button
          type="button"
          onClick={() => setShowOriginalCard((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          {showOriginalCard ? 'Lihat QR Cepat' : 'Lihat Kartu QR Asli'}
        </button>
      </div>

      <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mb-3 flex items-center justify-between gap-3">
        <div className="text-left">
          <p className="text-[11px] text-slate-500">
            {mode === 'dana' ? 'Nominal Transfer Tepat' : 'Total Tagihan Otomatis'}
          </p>
          <p className="text-base font-bold text-sky-700 font-mono-tabular">
            {formatRupiah(amount)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopyAmount}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
          aria-label="Salin nominal pembayaran"
        >
          {copiedAmount ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              Tersalin
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Salin Nominal
            </>
          )}
        </button>
      </div>

      <p className="text-xs text-slate-500 leading-relaxed">
        {mode === 'dana'
          ? `Scan QR di atas lewat aplikasi DANA dan masukkan nominal tepat ${formatRupiah(amount)}, lalu klik tombol konfirmasi pembayaran.`
          : `Nominal ${formatRupiah(amount)} sudah terkunci otomatis di kode QRIS merchant resmi toko. Setelah berhasil bayar, klik tombol konfirmasi di bawah.`}
      </p>
    </div>
  );
}
