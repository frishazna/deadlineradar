import React from 'react';
import {
  CheckCircle2,
  Eye,
  Lightbulb,
  MessageSquare,
  ShieldAlert,
  X,
} from 'lucide-react';

interface HciInfoModalProps {
  onClose: () => void;
}

export const HciInfoModal: React.FC<HciInfoModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Prinsip Perancangan Interaksi DeadlineRadar"
    >
      <div className="w-full max-w-[540px] max-h-[90vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Landasan HCI &amp; Riset (n = 7)</h2>
            <p className="text-[11px] text-slate-500">
              Pemetaan kebutuhan mahasiswa ke prinsip usability Nielsen
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto thin-scrollbar flex-1 min-h-0 space-y-3 text-xs">
          <div className="rounded-2xl bg-slate-900 text-slate-100 p-3 space-y-1.5">
            <div className="font-bold text-sky-300">Ringkasan Survei Pengguna (n = 7)</div>
            <ul className="space-y-1 text-[11px] text-slate-200 list-disc pl-4">
              <li><strong>7/7</strong> pernah telat mengumpulkan tugas &rarr; Radar prioritas berdasarkan hitung mundur urgensi.</li>
              <li><strong>6/7</strong> lupa cek CeLOE &rarr; Impor <code>.ics</code> CeLOE + status waktu sinkronisasi terakhir di header.</li>
              <li><strong>6/7</strong> memilih input tempel pesan &rarr; Tab default <strong>Tempel WA</strong> dengan 1 tombol clipboard.</li>
              <li><strong>4/7</strong> khawatir ekstraksi tidak akurat &rarr; Sorotan fragmen regex + tingkat keyakinan + form edit sebelum simpan.</li>
              <li><strong>2/7</strong> malas buka aplikasi baru &rarr; Mobile-first ringan, tanpa login, PWA manifest, dan ekspor ringkasan WA.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="p-3 rounded-2xl border border-slate-200 flex items-start gap-2.5">
              <Eye className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">1. Visibility of System Status</div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Header menampilkan jumlah tugas Terlewat, Mendesak (&le;72 jam), progres selesai, waktu terakhir impor CeLOE, status penyimpanan lokal, dan sorotan hasil deteksi regex secara real-time.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl border border-slate-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">2. Error Prevention</div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Pratinjau dapat diedit sebelum disimpan, deteksi tugas duplikat (UID <code>.ics</code> &amp; kemiripan judul), tombol simpan nonaktif bila tanggal/judul kosong, dan konfirmasi di dalam halaman (tanpa dialog browser).
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl border border-slate-200 flex items-start gap-2.5">
              <Lightbulb className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">3. Recognition over Recall</div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Chip mata kuliah yang pernah dipakai, tombol pintasan tanggal (Hari Ini/Besok), label waktu relatif (&ldquo;Besok, 23:59 • 28 jam lagi&rdquo;), panduan ekspor CeLOE 3 langkah, dan contoh pesan siap klik.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl border border-slate-200 flex items-start gap-2.5">
              <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">4. Feedback</div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Notifikasi non-blocking langsung muncul setiap aksi (impor, simpan, selesai, hapus) dilengkapi tombol <strong>Urungkan</strong> (Undo) serta indikator kesalahan spesifik bila format <code>.ics</code> tidak valid.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Mengerti, Kembali ke Radar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
