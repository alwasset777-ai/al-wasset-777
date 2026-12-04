// 📤 Feuille de partage : tous les réseaux, l'affiche ET le texte.
// - Téléphone (doigt) : partage système avec le fichier (WhatsApp, statut, Instagram… avec la photo).
// - Ordinateur, WhatsApp / Telegram / e-mail : partage système du Mac/PC avec le fichier → l'application
//   installée reçoit la VRAIE image + le texte (WhatsApp Mac : « Modifier les extensions… » une fois).
// - Ordinateur, autres réseaux (sites web) : un navigateur ne peut pas joindre une image à un autre site.
//   On copie l'image (ou on la télécharge), on ouvre la page, et un guide reste affiché avec les étapes.
import React, { useMemo, useState } from 'react';
import { Copy, Download, ExternalLink, Share2, X } from 'lucide-react';
import { siFacebook, siGmail, siInstagram, siMessenger, siPinterest, siSnapchat, siTelegram, siThreads, siTiktok, siWhatsapp, siX } from 'simple-icons';
import { downloadFile } from '../services/studioApi';
import { useBackClose } from '../hooks/useBackClose';

const e = encodeURIComponent;
type Mode = 'paste' | 'upload' | 'system';

interface Net {
  id: string;
  name: string;
  bg: string;
  icon: React.ReactNode;
  mode: Mode; // paste = image collée (⌘V) ; upload = fichier choisi ; system = partage du système avec le fichier
  url: (text: string) => string;
  textInUrl?: boolean;
  where?: string; // où coller / ajouter la photo sur le site
}

const svg = (path: string) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const SHARE_NETS: Net[] = [
  // واتساب فالحاسوب ماشي «system»: قائمة الماك غالباً ما فيهاش واتساب ← الصورة كتتنسخ + تطبيق واتساب كيتحل (لصق)
  { id: 'whatsapp', name: 'WhatsApp', bg: '#25d366', icon: svg(siWhatsapp.path), mode: 'paste', textInUrl: true, url: (t) => `https://web.whatsapp.com/send?text=${e(t)}`, where: 'اختار المحادثة' },
  { id: 'facebook', name: 'Facebook', bg: '#0866ff', icon: svg(siFacebook.path), mode: 'paste', url: () => 'https://www.facebook.com/', where: 'ضغط «Quoi de neuf ?» (ولا «Créer une publication» فالصفحة/المجموعة)' },
  { id: 'instagram', name: 'Instagram', bg: 'linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)', icon: svg(siInstagram.path), mode: 'upload', url: () => 'https://www.instagram.com/', where: 'ضغط «➕ Créer» ← «Sélectionner sur l’ordinateur»' },
  { id: 'tiktok', name: 'TikTok', bg: '#111111', icon: svg(siTiktok.path), mode: 'upload', url: () => 'https://www.tiktok.com/tiktokstudio/upload', where: 'ضغط «Sélectionner» ولا جرّ الملف للصفحة' },
  { id: 'messenger', name: 'Messenger', bg: 'linear-gradient(45deg,#0695ff,#a334fa,#ff6968)', icon: svg(siMessenger.path), mode: 'paste', url: () => 'https://www.messenger.com/', where: 'اختار المحادثة وضغط فخانة الكتابة' },
  { id: 'telegram', name: 'Telegram', bg: '#26a5e4', icon: svg(siTelegram.path), mode: 'system', url: () => 'https://web.telegram.org/a/', where: 'اختار المحادثة وضغط فخانة الكتابة' },
  { id: 'x', name: 'X', bg: '#000000', icon: svg(siX.path), mode: 'paste', textInUrl: true, url: (t) => `https://x.com/intent/post?text=${e(t.slice(0, 270))}`, where: 'ضغط فخانة المنشور (النص معمّر)' },
  { id: 'threads', name: 'Threads', bg: '#111111', icon: svg(siThreads.path), mode: 'paste', textInUrl: true, url: (t) => `https://www.threads.net/intent/post?text=${e(t.slice(0, 490))}`, where: 'ضغط فخانة المنشور (النص معمّر)' },
  { id: 'linkedin', name: 'LinkedIn', bg: '#0a66c2', icon: <span className="font-black text-lg leading-none">in</span>, mode: 'paste', textInUrl: true, url: (t) => `https://www.linkedin.com/feed/?shareActive=true&text=${e(t)}`, where: 'ضغط فخانة المنشور (النص معمّر)' },
  { id: 'pinterest', name: 'Pinterest', bg: '#e60023', icon: svg(siPinterest.path), mode: 'upload', url: () => 'https://www.pinterest.com/pin-builder/', where: 'ضغط على الخانة ديال الصورة' },
  { id: 'snapchat', name: 'Snapchat', bg: '#fffc00', icon: <span className="text-black">{svg(siSnapchat.path)}</span>, mode: 'upload', url: () => 'https://www.snapchat.com/', where: 'Snapchat ما كيقبلش القصص من الحاسوب: صيفط الصورة لتيليفونك (AirDrop) ونشرها من التطبيق' },
  { id: 'email', name: 'البريد', bg: '#ea4335', icon: svg(siGmail.path), mode: 'system', textInUrl: true, url: (t) => `mailto:?subject=${e(t.split('\n')[0].slice(0, 120))}&body=${e(t)}`, where: 'اختار «Mail»' },
];

// JPEG → PNG (le presse-papiers des navigateurs n'accepte que le PNG pour les images)
async function toPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('png'))), 'image/png'));
}

// Copie de l'image : à appeler pendant le clic (Safari exige le geste de l'utilisateur).
function copyImage(blob: Blob): Promise<boolean> {
  try {
    const CI = (window as any).ClipboardItem;
    if (!CI || !navigator.clipboard?.write) return Promise.resolve(false);
    return navigator.clipboard.write([new CI({ 'image/png': toPng(blob) })]).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}
const copyText = (t: string) => navigator.clipboard?.writeText(t).then(() => true, () => false) ?? Promise.resolve(false);

// Le système sait partager ce fichier (Safari Mac, Chrome/Edge récents, téléphones)
export function useFileShare(blob: Blob, name: string) {
  return useMemo(() => {
    try {
      const file = new File([blob], name, { type: blob.type });
      const can = !!navigator.canShare?.({ files: [file] });
      const touch = typeof matchMedia === 'function' && !matchMedia('(pointer: fine)').matches;
      return { can, mobile: touch && can };
    } catch {
      return { can: false, mobile: false };
    }
  }, [blob, name]);
}

interface Guide {
  net: Net;
  steps: string[];
  ok: boolean; // l'étape automatique a réussi (image copiée / partage ouvert)
}

export const ShareSheet: React.FC<{ blob: Blob; url: string; name: string; text: string; onClose: () => void; onToast: (m: string) => void }> = ({ blob, url, name, text, onClose, onToast }) => {
  useBackClose(true, onClose);
  const { can, mobile } = useFileShare(blob, name);
  const [guide, setGuide] = useState<Guide | null>(null);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const paste = isMac ? '⌘V' : 'Ctrl+V';
  const file = () => new File([blob], name, { type: blob.type });

  // Partage système avec le fichier (dans le clic). Annulé → rien ; impossible → téléchargement.
  const sysShare = () =>
    navigator.share({ files: [file()], text }).then(
      () => true,
      (err) => {
        if (err?.name !== 'AbortError') downloadFile(blob, name);
        return err?.name === 'AbortError';
      },
    );

  // واتساب بلا «الإضافة» ديال الماك: الصورة كتتنسخ + تطبيق واتساب (ولا الموقع) كيتحل ← «لصق» فالمحادثة
  const waDirect = (n: Net) => {
    copyImage(blob).then((ok) => {
      if (!ok) downloadFile(blob, name);
      setGuide({
        net: n,
        ok,
        steps: ok
          ? ['تطبيق واتساب تحلّ والنص معمّر — اختار المحادثة ولا المجموعة', `ضغط فخانة الكتابة ودير «لصق» (${paste}) ← الصورة كتبان مع النص`, 'ضغط «إرسال» ✓']
          : ['الصورة تحمّلات (Téléchargements)', 'فواتساب اختار المحادثة وجرّ الصورة ليها (ولا 📎)', 'ضغط «إرسال» ✓'],
      });
    });
    if (isMac) window.location.href = `whatsapp://send?text=${e(text)}`;
    else window.open(n.url(text), '_blank', 'noopener');
  };
  const toPhone = () => {
    sysShare();
    setGuide({ net: { ...SHARE_NETS[0], name: 'التيليفون', mode: 'system' }, ok: true, steps: ['فالقائمة اللي بانت اختار «AirDrop» ← التيليفون ديالك', 'فالتيليفون الصورة كتتحفظ فالصور', 'من التيليفون: «مشاركة» ← واتساب (حتى «الحالة»)، فيسبوك، إنستغرام، تيك توك… كلشي مباشر'] });
  };

  const go = (n: Net) => {
    if (mobile) {
      sysShare();
      return;
    }
    if (n.mode === 'system' && can) {
      sysShare();
      const app = n.id === 'email' ? 'Mail' : n.name;
      setGuide({
        net: n,
        ok: true,
        steps: [
          `فالقائمة اللي بانت اختار «${app}» — الصورة والنص كيمشيو معاه`,
          `إلا ما كانش «${app}» فالقائمة: ضغط «Modifier les extensions…» (ولا «Plus») وشعّل ${app} — مرة وحدة`,
          n.id === 'whatsapp' ? 'ولا ضغط «💬 بلا الإضافة» تحت: الصورة كتتنسخ وواتساب كيتحل' : `${n.where || ''}`,
          n.id === 'whatsapp' ? 'الحالة (Statut) كتتزاد من التيليفون ← «📱 صيفطو للتيليفون»' : '',
        ].filter(Boolean),
      });
      return;
    }
    if (n.id === 'whatsapp') {
      waDirect(n);
      return;
    }
    const page = () => window.open(n.url(text), '_blank', 'noopener');
    if (n.mode === 'paste' || n.mode === 'system') {
      copyImage(blob).then((ok) => {
        if (!ok) downloadFile(blob, name);
        setGuide({
          net: n,
          ok,
          steps: ok
            ? [`فـ${n.name}: ${n.where || 'ضغط فخانة المنشور'}`, `دير «لصق» (${paste}) ← الصورة كتبان`, n.textInUrl ? 'النص معمّر ← ضغط «نشر»' : 'رجع هنا ضغط «📋 نسخ النص» ولصقو تحت الصورة، ومن بعد «نشر»']
            : [`الصورة تحمّلات (Téléchargements)`, `فـ${n.name}: ${n.where || 'ضغط فخانة المنشور'} وزيد الصورة (📷)`, 'ضغط «📋 نسخ النص» ولصقو، ومن بعد «نشر»'],
        });
      });
      page();
      return;
    }
    // upload : le site demande de choisir le fichier
    downloadFile(blob, name);
    copyText(text).then((ok) =>
      setGuide({
        net: n,
        ok: true,
        steps: [
          'الصورة تحمّلات (Téléchargements)' + (ok ? ' والنص تنسخ' : ''),
          `فـ${n.name}: ${n.where || 'زيد الصورة'}`,
          ...(n.id === 'snapchat' ? [] : ['اختار الصورة من «Téléchargements»', `فالوصف دير «لصق» (${paste}) ← النص`]),
        ],
      }),
    );
    if (n.id !== 'snapchat') page();
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose} role="dialog" aria-label="شارك الإعلان">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto" dir="rtl" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-center gap-3">
          <img src={url} alt="" className="w-14 h-14 rounded-xl object-cover shadow" />
          <div className="flex-1 min-w-0">
            <h3 className="font-black text-lg">📤 شارك الإعلان</h3>
            <p className="text-xs text-[#888] font-bold">{mobile ? 'اختار التطبيق — الصورة والنص كيمشيو معاه' : 'الصورة والنص كاملين — تبع الخطوات اللي كتبان'}</p>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-[#f1f1f1] flex items-center justify-center cursor-pointer" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-3" id="share-nets">
          {SHARE_NETS.map((n) => (
            <button key={n.id} data-net={n.id} onClick={() => go(n)} className="flex flex-col items-center gap-1.5 cursor-pointer">
              <span className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow ${guide?.net.id === n.id ? 'ring-4 ring-[#25d366]/40' : ''}`} style={{ background: n.bg }}>
                {n.icon}
              </span>
              <span className="text-[11px] font-bold text-[#333]">{n.name}</span>
            </button>
          ))}
        </div>
        {guide && (
          <div className="rounded-2xl border-2 border-[#25d366] bg-[#f0fbf4] p-3 space-y-2" id="share-guide" aria-live="polite">
            <div className="font-black text-sm">
              {guide.ok ? '✓' : '⬇️'} {guide.net.name} — شنو دير دابا:
            </div>
            <ol className="list-decimal pr-5 text-[13px] font-bold text-[#333] space-y-1">
              {guide.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => copyText(text).then((ok) => onToast(ok ? '✓ تنسخ النص' : 'ما قدرتش ننسخ النص'))} className="px-3 py-2 rounded-xl bg-white border font-black text-xs flex items-center gap-1 cursor-pointer" data-act="guide-text">
                <Copy className="w-4 h-4" /> نسخ النص
              </button>
              {guide.net.mode !== 'system' && guide.net.id !== 'snapchat' && (
                <button onClick={() => window.open(guide.net.url(text), '_blank', 'noopener')} className="px-3 py-2 rounded-xl bg-white border font-black text-xs flex items-center gap-1 cursor-pointer">
                  <ExternalLink className="w-4 h-4" /> حل {guide.net.name}
                </button>
              )}
              {guide.net.id === 'whatsapp' && (
                <button onClick={() => waDirect(guide.net)} className="px-3 py-2 rounded-xl bg-white border font-black text-xs flex items-center gap-1 cursor-pointer" data-act="wa-direct">
                  💬 بلا الإضافة
                </button>
              )}
              {guide.net.mode === 'system' && can && (
                <button onClick={() => sysShare()} className="px-3 py-2 rounded-xl bg-white border font-black text-xs flex items-center gap-1 cursor-pointer">
                  <Share2 className="w-4 h-4" /> عاود
                </button>
              )}
            </div>
          </div>
        )}
        {!mobile && can && (
          <button onClick={toPhone} className="w-full py-2.5 rounded-2xl border border-dashed border-[#25d366] bg-[#f6fffa] text-[#0f5132] font-black text-[13px] cursor-pointer" data-act="phone">
            📱 صيفطو للتيليفون (AirDrop) — من تمّ كيمشي مباشرة لأي تطبيق، حتى الستوري
          </button>
        )}
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => copyText(text).then((ok) => onToast(ok ? '✓ تنسخ النص' : 'ما قدرتش ننسخ النص'))} className="py-2.5 rounded-2xl bg-[#f4f4f4] font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer" data-act="copy-text">
            <Copy className="w-4 h-4" /> نسخ النص
          </button>
          <button onClick={() => downloadFile(blob, name)} className="py-2.5 rounded-2xl bg-[#121212] text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer" data-act="download">
            <Download className="w-4 h-4" /> تحميل
          </button>
          <button
            onClick={() => (can ? sysShare() : (downloadFile(blob, name), onToast('✓ الصورة تحمّلات')))}
            className="py-2.5 rounded-2xl bg-[#f4f4f4] font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            data-act="system"
          >
            <Share2 className="w-4 h-4" /> أخرى
          </button>
        </div>
        {!mobile && !guide && (
          <p className="text-[11px] text-[#888] leading-relaxed">
            💡 <bdi dir="ltr">WhatsApp · Telegram · Mail</bdi> ← كتمشي الصورة نيشان للتطبيق ديال الحاسوب. المواقع (<bdi dir="ltr">Facebook · Instagram…</bdi>) ← الصورة كتتنسخ/كتتحمّل والخطوات كتبان هنا.
          </p>
        )}
      </div>
    </div>
  );
};
