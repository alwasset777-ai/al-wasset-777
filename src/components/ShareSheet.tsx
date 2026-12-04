// 📤 Feuille de partage : toutes les réseaux en un clic (l'affiche + le texte).
// Ordinateur (Mac/PC) : le partage système n'affiche pas Facebook/WhatsApp… → on copie l'image (ou on la
// télécharge), on copie/préremplit le texte et on ouvre directement la page de publication du réseau.
// Téléphone : le partage système avec le fichier (les applications installées s'affichent).
import React, { useMemo, useState } from 'react';
import { Copy, Download, Share2, X } from 'lucide-react';
import { siFacebook, siGmail, siInstagram, siMessenger, siPinterest, siSnapchat, siTelegram, siThreads, siTiktok, siWhatsapp, siX } from 'simple-icons';
import { downloadFile, shareImage } from '../services/studioApi';
import { useBackClose } from '../hooks/useBackClose';

const e = encodeURIComponent;
type Mode = 'paste' | 'upload'; // paste = l'image est collée (⌘V) ; upload = l'image est téléchargée puis choisie

interface Net {
  id: string;
  name: string;
  bg: string;
  icon: React.ReactNode;
  mode: Mode;
  url: (text: string) => string;
  textInUrl?: boolean; // le texte est déjà prérempli
}

const svg = (path: string) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const SHARE_NETS: Net[] = [
  { id: 'whatsapp', name: 'WhatsApp', bg: '#25d366', icon: svg(siWhatsapp.path), mode: 'paste', textInUrl: true, url: (t) => `https://web.whatsapp.com/send?text=${e(t)}` },
  { id: 'facebook', name: 'Facebook', bg: '#0866ff', icon: svg(siFacebook.path), mode: 'paste', url: () => 'https://www.facebook.com/' },
  { id: 'instagram', name: 'Instagram', bg: 'linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)', icon: svg(siInstagram.path), mode: 'upload', url: () => 'https://www.instagram.com/' },
  { id: 'tiktok', name: 'TikTok', bg: '#111111', icon: svg(siTiktok.path), mode: 'upload', url: () => 'https://www.tiktok.com/upload' },
  { id: 'messenger', name: 'Messenger', bg: 'linear-gradient(45deg,#0695ff,#a334fa,#ff6968)', icon: svg(siMessenger.path), mode: 'paste', url: () => 'https://www.messenger.com/' },
  { id: 'telegram', name: 'Telegram', bg: '#26a5e4', icon: svg(siTelegram.path), mode: 'paste', url: () => 'https://web.telegram.org/a/' },
  { id: 'x', name: 'X', bg: '#000000', icon: svg(siX.path), mode: 'paste', textInUrl: true, url: (t) => `https://x.com/intent/post?text=${e(t.slice(0, 270))}` },
  { id: 'threads', name: 'Threads', bg: '#111111', icon: svg(siThreads.path), mode: 'paste', textInUrl: true, url: (t) => `https://www.threads.net/intent/post?text=${e(t.slice(0, 490))}` },
  { id: 'linkedin', name: 'LinkedIn', bg: '#0a66c2', icon: <span className="font-black text-lg leading-none">in</span>, mode: 'paste', textInUrl: true, url: (t) => `https://www.linkedin.com/feed/?shareActive=true&text=${e(t)}` },
  { id: 'pinterest', name: 'Pinterest', bg: '#e60023', icon: svg(siPinterest.path), mode: 'upload', url: () => 'https://www.pinterest.com/pin-builder/' },
  { id: 'snapchat', name: 'Snapchat', bg: '#fffc00', icon: <span className="text-black">{svg(siSnapchat.path)}</span>, mode: 'upload', url: () => 'https://web.snapchat.com/' },
  { id: 'email', name: 'البريد', bg: '#ea4335', icon: svg(siGmail.path), mode: 'upload', textInUrl: true, url: (t) => `mailto:?subject=${e(t.split('\n')[0].slice(0, 120))}&body=${e(t)}` },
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

// Téléphone/tablette (doigt) avec partage de fichiers → partage système ; sinon (souris) → nos boutons directs.
export function useMobileShare(blob: Blob, name: string) {
  return useMemo(() => {
    try {
      const touch = typeof matchMedia === 'function' && !matchMedia('(pointer: fine)').matches;
      return touch && !!navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] });
    } catch {
      return false;
    }
  }, [blob, name]);
}

export const ShareSheet: React.FC<{ blob: Blob; url: string; name: string; text: string; onClose: () => void; onToast: (m: string) => void }> = ({ blob, url, name, text, onClose, onToast }) => {
  useBackClose(true, onClose);
  const mobile = useMobileShare(blob, name);
  const [done, setDone] = useState<string | null>(null);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const paste = isMac ? '⌘V' : 'Ctrl+V';

  const go = (n: Net) => {
    if (mobile) {
      // Téléphone : le partage système avec l'image (l'application choisie s'ouvre avec la photo + le texte).
      shareImage(blob, name, text).catch(() => {});
      return;
    }
    if (n.mode === 'paste') {
      copyImage(blob).then((ok) => {
        if (!ok) downloadFile(blob, name);
        onToast(ok ? `✓ الصورة منسوخة — فـ${n.name} دير «لصق» (${paste}) فالمنشور${n.textInUrl ? '' : '، ومن بعد «📋 نسخ النص»'}` : `✓ الصورة تحمّلات — زيدها فـ${n.name}`);
      });
    } else {
      downloadFile(blob, name);
      copyText(text).then((ok) => onToast(`✓ الصورة تحمّلات${ok ? ' والنص تنسخ' : ''} — فـ${n.name} اختار الصورة من «التحميلات»`));
    }
    window.open(n.url(text), '_blank', 'noopener');
    setDone(n.id);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose} role="dialog" aria-label="شارك الإعلان">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto" dir="rtl" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-center gap-3">
          <img src={url} alt="" className="w-14 h-14 rounded-xl object-cover shadow" />
          <div className="flex-1 min-w-0">
            <h3 className="font-black text-lg">📤 شارك الإعلان</h3>
            <p className="text-xs text-[#888] font-bold">{mobile ? 'اختار التطبيق — الصورة والنص كيمشيو معاه' : 'ضغطة وحدة: الصفحة كتتحل والصورة واجدة'}</p>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-[#f1f1f1] flex items-center justify-center cursor-pointer" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-3" id="share-nets">
          {SHARE_NETS.map((n) => (
            <button key={n.id} data-net={n.id} onClick={() => go(n)} className="flex flex-col items-center gap-1.5 cursor-pointer">
              <span className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow ${done === n.id ? 'ring-4 ring-[#25d366]/40' : ''}`} style={{ background: n.bg }}>
                {n.icon}
              </span>
              <span className="text-[11px] font-bold text-[#333]">{n.name}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => copyText(text).then((ok) => onToast(ok ? '✓ تنسخ النص' : 'ما قدرتش ننسخ النص'))} className="py-2.5 rounded-2xl bg-[#f4f4f4] font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer" data-act="copy-text">
            <Copy className="w-4 h-4" /> نسخ النص
          </button>
          <button onClick={() => downloadFile(blob, name)} className="py-2.5 rounded-2xl bg-[#121212] text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer" data-act="download">
            <Download className="w-4 h-4" /> تحميل
          </button>
          <button
            onClick={() => shareImage(blob, name, text).then((how) => how === 'downloaded' && onToast('✓ الصورة تحمّلات')).catch(() => {})}
            className="py-2.5 rounded-2xl bg-[#f4f4f4] font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            data-act="system"
          >
            <Share2 className="w-4 h-4" /> أخرى
          </button>
        </div>
        {!mobile && (
          <div className="text-[11px] text-[#888] leading-relaxed space-y-1">
            <p>
              💡 <bdi dir="ltr">WhatsApp · Facebook · Messenger · Telegram · X</bdi> ← الصورة كتتنسخ: دير «لصق» (<bdi dir="ltr">{paste}</bdi>) فالمنشور.
            </p>
            <p>
              💡 <bdi dir="ltr">Instagram · TikTok · Pinterest · Snapchat</bdi> ← الصورة كتتحمّل والنص كيتنسخ: اختار الصورة من «التحميلات».
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
