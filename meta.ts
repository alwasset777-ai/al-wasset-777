// Publication sur la Page Facebook et le compte Instagram professionnel via l'API Graph de Meta (gratuite).
// Les jetons restent côté serveur (variables d'environnement Vercel), jamais dans le navigateur.
// Une seule variable suffit : META_PAGE_ACCESS_TOKEN (jeton de la Page, ou jeton utilisateur longue durée).
// La Page et le compte Instagram relié sont trouvés automatiquement (META_PAGE_ID / META_IG_USER_ID restent possibles).
const GRAPH = `${process.env.META_GRAPH_URL || 'https://graph.facebook.com'}/${process.env.META_GRAPH_VERSION || 'v21.0'}`;
const TOKEN = (process.env.META_PAGE_ACCESS_TOKEN || '').trim();
const ENV_PAGE_ID = (process.env.META_PAGE_ID || '').trim();
const ENV_IG_ID = (process.env.META_IG_USER_ID || '').trim();

interface MetaCtx {
  pageId: string;
  pageName: string;
  pageToken: string;
  igId: string;
  igName: string;
}
export interface MetaStatus {
  facebook: boolean;
  instagram: boolean;
  page?: string; // nom de la Page reliée (affiché dans le studio)
  ig?: string; // @compte Instagram
  error?: string;
}

async function getJson(path: string, params: Record<string, string>, token: string): Promise<any> {
  const qs = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${GRAPH}/${path}?${qs}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `Erreur Meta (${res.status})`);
  return data;
}

async function postGraph(path: string, body: URLSearchParams | FormData): Promise<any> {
  const res = await fetch(`${GRAPH}/${path}`, { method: 'POST', body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `Erreur Meta (${res.status})`);
  return data;
}

// Découverte (mise en cache) : jeton de Page → la Page elle-même ; jeton utilisateur → ses Pages (la bonne, ou la 1re).
let ctxPromise: Promise<MetaCtx> | null = null;
let ctxAt = 0;
async function discover(): Promise<MetaCtx> {
  const IG = 'instagram_business_account{id,username}';
  const me = await getJson('me', { fields: `id,name,${IG}` }, TOKEN).catch(() => null);
  // Jeton de Page : /me est la Page (elle a « instagram_business_account » ou pas, mais pas de « accounts »)
  const pages = await getJson('me/accounts', { fields: `id,name,access_token,${IG}`, limit: '50' }, TOKEN).catch(() => null);
  const list: any[] = pages?.data || [];
  if (list.length) {
    const page = list.find((p) => p.id === ENV_PAGE_ID) || list[0];
    return { pageId: page.id, pageName: page.name || '', pageToken: page.access_token || TOKEN, igId: ENV_IG_ID || page.instagram_business_account?.id || '', igName: page.instagram_business_account?.username || '' };
  }
  if (!me?.id) throw new Error('مفتاح Meta غير صالح أو منتهي');
  return { pageId: ENV_PAGE_ID || me.id, pageName: me.name || '', pageToken: TOKEN, igId: ENV_IG_ID || me.instagram_business_account?.id || '', igName: me.instagram_business_account?.username || '' };
}
function ctx(): Promise<MetaCtx> {
  if (!TOKEN) return Promise.reject(new Error('Page Facebook non configurée (META_PAGE_ACCESS_TOKEN)'));
  // On redécouvre toutes les 30 min (ou après une erreur)
  if (!ctxPromise || Date.now() - ctxAt > 30 * 60000) {
    ctxAt = Date.now();
    ctxPromise = discover().catch((e) => {
      ctxPromise = null;
      throw e;
    });
  }
  return ctxPromise;
}

// État pour le studio : rapide, jamais d'exception.
export async function getMetaStatus(): Promise<MetaStatus> {
  if (!TOKEN) return { facebook: false, instagram: false };
  try {
    const c = await Promise.race([ctx(), new Promise<never>((_, ko) => setTimeout(() => ko(new Error('Meta lent')), 5000))]);
    return { facebook: true, instagram: !!c.igId, page: c.pageName, ig: c.igName };
  } catch (e) {
    return { facebook: false, instagram: false, error: (e as Error).message.slice(0, 160) };
  }
}
// Compatibilité (ancien code) : indique seulement si un jeton est présent.
export const metaStatus = { facebook: Boolean(TOKEN), instagram: Boolean(TOKEN) };

function jpegForm(c: MetaCtx, jpegBase64: string, extra: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  form.append('access_token', c.pageToken);
  form.append('source', new Blob([Buffer.from(jpegBase64, 'base64')], { type: 'image/jpeg' }), 'alwasset.jpg');
  return form;
}

// Facebook : photo avec légende, depuis une URL publique ou un fichier envoyé directement.
export async function publishFacebook(caption: string, image: { url?: string; jpegBase64?: string }): Promise<string> {
  const c = await ctx();
  if (image.url) {
    const data = await postGraph(`${c.pageId}/photos`, new URLSearchParams({ url: image.url, caption, access_token: c.pageToken }));
    return data.post_id || data.id;
  }
  if (image.jpegBase64) {
    const data = await postGraph(`${c.pageId}/photos`, jpegForm(c, image.jpegBase64, { caption }));
    return data.post_id || data.id;
  }
  const data = await postGraph(`${c.pageId}/feed`, new URLSearchParams({ message: caption, access_token: c.pageToken }));
  return data.id;
}

// Instagram veut un lien public vers l'image : sans hébergement à nous, on dépose la photo sur la Page
// en « non publiée » (invisible) et on donne à Instagram le lien de cette photo chez Meta.
async function hostOnPage(c: MetaCtx, jpegBase64: string): Promise<string> {
  const up = await postGraph(`${c.pageId}/photos`, jpegForm(c, jpegBase64, { published: 'false' }));
  const info = await getJson(up.id, { fields: 'images' }, c.pageToken);
  const best = (info.images || []).sort((a: any, b: any) => (b.width || 0) - (a.width || 0))[0];
  if (!best?.source) throw new Error("Instagram : lien de l'image introuvable");
  return best.source;
}

// Instagram : image JPEG publique (lien, ou fichier envoyé → hébergé chez Meta).
export async function publishInstagram(caption: string, image: string | { url?: string; jpegBase64?: string }): Promise<string> {
  const c = await ctx();
  if (!c.igId) throw new Error('Compte Instagram professionnel non relié à la Page');
  const img = typeof image === 'string' ? { url: image } : image;
  const imageUrl = img.url || (img.jpegBase64 ? await hostOnPage(c, img.jpegBase64) : '');
  if (!imageUrl) throw new Error('Instagram exige une image');
  const container = await postGraph(`${c.igId}/media`, new URLSearchParams({ image_url: imageUrl, caption, access_token: c.pageToken }));
  // Attendre que Meta ait traité l'image avant de publier.
  for (let i = 0; i < 15; i++) {
    const { status_code } = await getJson(container.id, { fields: 'status_code' }, c.pageToken);
    if (status_code === 'FINISHED') break;
    if (status_code === 'ERROR') throw new Error("Instagram a refusé l'image");
    await new Promise((r) => setTimeout(r, 2000));
  }
  const published = await postGraph(`${c.igId}/media_publish`, new URLSearchParams({ creation_id: container.id, access_token: c.pageToken }));
  return published.id;
}
