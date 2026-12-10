import { Channel } from '../index';

export type XtreamCategoryType = 'live' | 'vod' | 'series';

export interface XtreamCredentials {
    baseUrl: string;
    username: string;
    password: string;
    apiBaseUrl: string;
    epgUrl: string;
    m3uFallbackUrl: string;
    suggestedName: string;
    host: string;
}

export interface XtreamCategory {
    id: string;
    name: string;
    type: XtreamCategoryType;
    key: string; // `${type}:${id}`
}

export interface XtreamAccountInfo {
    status: string;
    expDate?: string;
    maxConnections?: string;
    activeCons?: string;
    serverVersion?: string;
}

export interface XtreamCatalog {
    credentials: XtreamCredentials;
    account: XtreamAccountInfo;
    liveCategories: XtreamCategory[];
    vodCategories: XtreamCategory[];
    seriesCategories: XtreamCategory[];
    epgAvailable: boolean;
}

export interface XtreamExtractionProgress {
    phase: string;
    processed: number;
    total: number;
    extractedCount: number;
}

export interface XtreamExtractionOptions {
    fetchVodDetails: boolean;
    enrichWithTmdb: boolean;
    tmdbApiKey?: string;
    includeYearInMovieName?: boolean;
}

export interface XtreamExtractionResult {
    channels: Channel[];
    m3uContent: string;
    stats: {
        live: number;
        vod: number;
        series: number;
        episodes: number;
        withTmdbId: number;
        withEsPoster: number;
        withAudio: number;
    };
}

const ISO_LANG_MAP: Record<string, string> = {
    spa: 'Español',
    es: 'Español',
    esp: 'Español',
    cast: 'Castellano',
    lat: 'Latino',
    eng: 'Inglés',
    en: 'Inglés',
    ing: 'Inglés',
    fre: 'Francés',
    fra: 'Francés',
    fr: 'Francés',
    por: 'Portugués',
    pt: 'Portugués',
    ita: 'Italiano',
    it: 'Italiano',
    ger: 'Alemán',
    deu: 'Alemán',
    de: 'Alemán',
    jpn: 'Japonés',
    ja: 'Japonés',
    kor: 'Coreano',
    ko: 'Coreano',
    rus: 'Ruso',
    ru: 'Ruso',
    zho: 'Chino',
    chi: 'Chino',
    zh: 'Chino',
    cat: 'Catalán',
    ca: 'Catalán',
    glg: 'Gallego',
    gl: 'Gallego',
    eus: 'Euskera',
    baq: 'Euskera',
    eu: 'Euskera',
    ara: 'Árabe',
    ar: 'Árabe',
    hin: 'Hindi',
    hi: 'Hindi',
    tur: 'Turco',
    tr: 'Turco',
    pol: 'Polaco',
    pl: 'Polaco',
    dut: 'Neerlandés',
    nld: 'Neerlandés',
    nl: 'Neerlandés',
    swe: 'Sueco',
    sv: 'Sueco',
    nor: 'Noruego',
    no: 'Noruego',
    dan: 'Danés',
    da: 'Danés',
    fin: 'Finés',
    fi: 'Finés',
};

const addUnique = (list: string[], value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (!list.some((item) => item.toLowerCase() === clean.toLowerCase())) {
        list.push(clean);
    }
};

const extractTagsFromText = (text: string): string[] => {
    if (!text) return [];
    const found: string[] = [];

    if (/\b(?:tri[\s-]?audio|trial\s*audio)\b/i.test(text)) addUnique(found, 'Tri-Audio');
    if (/\b(?:multi[\s-]?audio|multi)\b/i.test(text)) addUnique(found, 'Multi-Audio');
    if (/\bdual\b/i.test(text)) addUnique(found, 'Dual');
    if (/(?:[\(\[\|\/\-]\s*|\b)(?:castellano|cast|españa|espana)(?:\s*[\)\]\|\/\-]|\b)/i.test(text)) {
        addUnique(found, 'Castellano');
    }
    if (/(?:[\(\[\|\/\-]\s*|\b)(?:latino|lat)(?:\s*[\)\]\|\/\-]|\b)/i.test(text)) {
        addUnique(found, 'Latino');
    }
    if (/(?:[\(\[\|\/\-]\s*|\b)(?:vose|subtitulad[oa]s?|sub[\s-]?es|sub)(?:\s*[\)\]\|\/\-]|\b)/i.test(text)) {
        addUnique(found, 'VOSE');
    }
    if (/(?:[\(\[]\s*)(?:esp|es)(?:\s*[\)\]])/i.test(text)) {
        addUnique(found, 'Español');
    }
    if (/(?:[\(\[]\s*)(?:eng|ing|en)(?:\s*[\)\]])/i.test(text)) {
        addUnique(found, 'Inglés');
    }
    if (/(?:[\(\[]\s*)(?:fre|fra|fr)(?:\s*[\)\]])/i.test(text)) {
        addUnique(found, 'Francés');
    }
    if (/(?:[\(\[]\s*)(?:por|pt)(?:\s*[\)\]])/i.test(text)) {
        addUnique(found, 'Portugués');
    }
    if (/(?:[\(\[]\s*)(?:ita|it)(?:\s*[\)\]])/i.test(text)) {
        addUnique(found, 'Italiano');
    }

    return found;
};

/**
 * Detecta los idiomas de audio combinando:
 * 1) Metadatos ffprobe de Xtream (`info.audio`, objeto o array)
 * 2) Etiquetas en el nombre original (`(LAT)`, `(CAST)`, `[TRIAL AUDIO]`, `[DUAL]`, etc.)
 * 3) Etiquetas en el nombre de la categoría del proveedor
 */
export const detectAudioLanguages = (params: {
    audioMeta?: unknown;
    title?: string;
    categoryName?: string;
}): string => {
    const languages: string[] = [];

    // 1. Pistas reales de ffprobe (Xtream info.audio)
    const tracks = Array.isArray(params.audioMeta)
        ? params.audioMeta
        : params.audioMeta && typeof params.audioMeta === 'object'
            ? [params.audioMeta]
            : [];

    for (const track of tracks) {
        if (!track || typeof track !== 'object') continue;
        const tags = (track as any).tags;
        if (!tags || typeof tags !== 'object') continue;

        const rawTitle = typeof tags.title === 'string' ? tags.title : '';
        const rawLang = typeof tags.language === 'string' ? tags.language.trim().toLowerCase() : '';

        // Primero intentar variante concreta en tags.title (p.ej. "Castellano", "Latino")
        const titleHints = extractTagsFromText(rawTitle);
        if (titleHints.length > 0) {
            titleHints.forEach((h) => addUnique(languages, h));
        } else if (rawLang && rawLang !== 'und' && rawLang !== 'unknown' && rawLang !== 'unk') {
            const mapped = ISO_LANG_MAP[rawLang] || rawLang.toUpperCase();
            addUnique(languages, mapped);
        }
    }

    // 2. Etiquetas en el título original
    const titleTags = extractTagsFromText(params.title || '');
    for (const tag of titleTags) {
        addUnique(languages, tag);
    }

    // 3. Etiquetas en el nombre de la categoría (si aporta variante o si sigue vacío)
    const catTags = extractTagsFromText(params.categoryName || '');
    for (const tag of catTags) {
        if (languages.length === 0 || tag === 'Latino' || tag === 'Castellano' || tag === 'VOSE') {
            addUnique(languages, tag);
        }
    }

    // Si tenemos "Español" genérico (de ffprobe "spa") y además "Latino" o "Castellano", quitar redundancia
    const hasSpecificSpanish = languages.includes('Latino') || languages.includes('Castellano');
    const normalized = hasSpecificSpanish
        ? languages.filter((l) => l !== 'Español')
        : languages;

    return normalized.join(', ');
};

export const parseXtreamCredentials = (rawUrl: string): XtreamCredentials | null => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    try {
        const u = new URL(trimmed);
        const baseUrl = `${u.protocol}//${u.host}`;

        // Formato V1: /get.php?username=X&password=Y o /player_api.php?username=X&password=Y
        if (
            (u.pathname.endsWith('/get.php') || u.pathname.endsWith('/player_api.php')) &&
            u.searchParams.get('username') &&
            u.searchParams.get('password')
        ) {
            const username = u.searchParams.get('username')!.trim();
            const password = u.searchParams.get('password')!.trim();
            return {
                baseUrl,
                username,
                password,
                apiBaseUrl: `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
                epgUrl: `${baseUrl}/xmltv.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
                m3uFallbackUrl: `${baseUrl}/get.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&type=m3u_plus`,
                suggestedName: `Xtream-${username}`,
                host: u.host,
            };
        }

        // Formato V2: host:port/username/password[/type]
        const parts = u.pathname.split('/').filter(Boolean);
        const isXtreamV2 =
            (parts.length === 2 || parts.length === 3) &&
            !trimmed.includes('get.php') &&
            !trimmed.includes('player_api.php') &&
            !/\.(m3u8?|txt|xml)$/i.test(u.pathname) &&
            !u.hostname.includes('github') &&
            !u.hostname.includes('dropbox') &&
            !u.hostname.includes('pastebin') &&
            Array.from(u.searchParams.keys()).length === 0;

        if (isXtreamV2) {
            const [username, password] = parts;
            return {
                baseUrl,
                username,
                password,
                apiBaseUrl: `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
                epgUrl: `${baseUrl}/xmltv.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
                m3uFallbackUrl: `${baseUrl}/get.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&type=m3u_plus`,
                suggestedName: `Xtream-${username}`,
                host: u.host,
            };
        }
    } catch {
        return null;
    }

    return null;
};

const proxyFetchJson = async <T = any>(targetUrl: string, signal?: AbortSignal): Promise<T> => {
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
    const response = await fetch(proxyUrl, { cache: 'no-store', signal });
    if (!response.ok) {
        const detail = (await response.text().catch(() => '')).trim();
        throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`);
    }
    const text = await response.text();
    try {
        return JSON.parse(text) as T;
    } catch {
        throw new Error('La respuesta del servidor Xtream no es un JSON válido.');
    }
};

const checkEpgHasChannels = async (epgUrl: string, signal?: AbortSignal): Promise<boolean> => {
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const combinedSignal = signal
            ? (typeof AbortSignal !== 'undefined' && 'any' in AbortSignal
                ? (AbortSignal as any).any([signal, controller.signal])
                : controller.signal)
            : controller.signal;

        const proxyUrl = `/api/proxy?url=${encodeURIComponent(epgUrl)}`;
        const response = await fetch(proxyUrl, {
            cache: 'no-store',
            headers: { Range: 'bytes=0-4095' },
            signal: combinedSignal,
        });
        clearTimeout(timeout);
        if (!response.ok) return false;
        const snippet = (await response.text()).slice(0, 4096);
        return snippet.includes('<channel') || snippet.includes('<programme');
    } catch {
        return false;
    }
};

export const fetchXtreamCatalog = async (
    creds: XtreamCredentials,
    signal?: AbortSignal
): Promise<XtreamCatalog> => {
    const authData = await proxyFetchJson<any>(creds.apiBaseUrl, signal);
    const userInfo = authData?.user_info;
    if (!userInfo || String(userInfo.auth) === '0') {
        throw new Error(userInfo?.message || 'Credenciales Xtream inválidas o cuenta inactiva.');
    }

    const [liveRaw, vodRaw, seriesRaw, epgAvailable] = await Promise.all([
        proxyFetchJson<any[]>(`${creds.apiBaseUrl}&action=get_live_categories`, signal).catch(() => []),
        proxyFetchJson<any[]>(`${creds.apiBaseUrl}&action=get_vod_categories`, signal).catch(() => []),
        proxyFetchJson<any[]>(`${creds.apiBaseUrl}&action=get_series_categories`, signal).catch(() => []),
        checkEpgHasChannels(creds.epgUrl, signal),
    ]);

    const mapCategories = (raw: any[], type: XtreamCategoryType): XtreamCategory[] => {
        if (!Array.isArray(raw)) return [];
        return raw
            .filter((item) => item && item.category_id !== undefined)
            .map((item) => {
                const id = String(item.category_id);
                const name = String(item.category_name || `Categoría ${id}`).trim();
                return { id, name, type, key: `${type}:${id}` };
            });
    };

    const formatExpDate = (ts: any): string | undefined => {
        const n = Number(ts);
        if (!Number.isFinite(n) || n <= 0) return undefined;
        try {
            return new Date(n * 1000).toLocaleDateString('es-ES');
        } catch {
            return undefined;
        }
    };

    return {
        credentials: creds,
        account: {
            status: String(userInfo.status || 'Active'),
            expDate: formatExpDate(userInfo.exp_date),
            maxConnections: userInfo.max_connections ? String(userInfo.max_connections) : undefined,
            activeCons: userInfo.active_cons !== undefined ? String(userInfo.active_cons) : undefined,
            serverVersion: authData?.server_info?.version ? String(authData.server_info.version) : undefined,
        },
        liveCategories: mapCategories(liveRaw, 'live'),
        vodCategories: mapCategories(vodRaw, 'vod'),
        seriesCategories: mapCategories(seriesRaw, 'series'),
        epgAvailable,
    };
};

// --- Helpers internos para limpieza de títulos y TMDB ---

const extractImageFileName = (url: string): string => {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        const last = parsed.pathname.split('/').filter(Boolean).pop() || '';
        return last.toLowerCase();
    } catch {
        const clean = url.split('?')[0].split('#')[0];
        return (clean.split('/').filter(Boolean).pop() || '').toLowerCase();
    }
};

const cleanTitleForSearch = (raw: string): string => {
    return (raw || '')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\((?:lat|cast|esp|es|eng|ing|en|dual|multi|vose|sub|4k|uhd|fhd|hd|sd|cam|\d{4})\)/gi, ' ')
        .replace(/^(?:es|esp|lat|cast|en|usa)\s*[:|\-]\s*/i, '')
        .replace(/\b(?:4k|uhd|fhd|hd|1080p|720p|hevc|h265|x265|dual|multi|tri[\s-]?audio|trial\s*audio)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const extractYearFromString = (value?: string): string => {
    if (!value) return '';
    const match = String(value).match(/\b(19\d{2}|20\d{2})\b/);
    return match ? match[1] : '';
};

const parseTmdbIdValue = (val: unknown, fallbackUrl?: string): number | null => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.trunc(val);
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/^\d+$/.test(trimmed)) {
            const parsed = Number.parseInt(trimmed, 10);
            if (parsed > 0) return parsed;
        }
    }
    if (typeof fallbackUrl === 'string') {
        const match = fallbackUrl.match(/themoviedb\.org\/(?:movie|tv)\/(\d+)/i);
        if (match) {
            const parsed = Number.parseInt(match[1], 10);
            if (parsed > 0) return parsed;
        }
    }
    return null;
};

interface TmdbEsDetail {
    tmdbId: number;
    titleEs: string;
    year: string;
    posterEs: string;
    hasEsTextPoster: boolean;
    backdrop: string;
    rating: string;
    overview: string;
    allImageFileNames: Set<string>;
}

const fetchTmdbDetailEs = async (
    tmdbId: number,
    mediaType: 'movie' | 'tv',
    apiKey: string,
    signal?: AbortSignal
): Promise<TmdbEsDetail | null> => {
    const params = new URLSearchParams({
        api_key: apiKey,
        language: 'es-ES',
        append_to_response: 'images',
        include_image_language: 'es,null,en',
    });

    try {
        const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}?${params.toString()}`, {
            headers: { Accept: 'application/json' },
            signal,
        });
        if (!res.ok) return null;
        const data = await res.json();

        const posters: Array<{ file_path: string; iso_639_1?: string | null }> = Array.isArray(data.images?.posters)
            ? data.images.posters
            : [];
        const backdrops: Array<{ file_path: string }> = Array.isArray(data.images?.backdrops)
            ? data.images.backdrops
            : [];

        const allImageFileNames = new Set<string>();
        [
            data.poster_path,
            data.backdrop_path,
            ...posters.map((p) => p.file_path),
            ...backdrops.map((b) => b.file_path),
        ].forEach((fp) => {
            if (typeof fp !== 'string') return;
            const fname = fp.split('/').filter(Boolean).pop();
            if (fname) allImageFileNames.add(fname.toLowerCase());
        });

        const esPoster = posters.find((p) => p.iso_639_1 === 'es');
        const selectedPosterPath = esPoster?.file_path || data.poster_path || posters[0]?.file_path || '';
        const posterEs = selectedPosterPath ? `https://image.tmdb.org/t/p/w500${selectedPosterPath}` : '';
        const backdrop = data.backdrop_path ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}` : '';
        const titleEs = String(data.title || data.name || '').trim();
        const year = extractYearFromString(data.release_date || data.first_air_date);
        const rating = typeof data.vote_average === 'number' && data.vote_average > 0 ? data.vote_average.toFixed(1) : '';
        const overview = String(data.overview || '').trim();

        return {
            tmdbId,
            titleEs,
            year,
            posterEs,
            hasEsTextPoster: Boolean(esPoster?.file_path),
            backdrop,
            rating,
            overview,
            allImageFileNames,
        };
    } catch {
        return null;
    }
};

const searchTmdbEntityEs = async (
    cleanTitle: string,
    year: string,
    mediaType: 'movie' | 'tv',
    xtreamImageUrls: string[],
    apiKey: string,
    signal?: AbortSignal
): Promise<TmdbEsDetail | null> => {
    if (!cleanTitle) return null;

    const imageFileNames = new Set(
        xtreamImageUrls.map(extractImageFileName).filter(Boolean)
    );

    const doSearch = async (withYear: boolean): Promise<any[]> => {
        const params = new URLSearchParams({
            api_key: apiKey,
            language: 'es-ES',
            query: cleanTitle,
            include_adult: 'false',
        });
        if (withYear && year) {
            params.set(mediaType === 'movie' ? 'year' : 'first_air_date_year', year);
        }
        try {
            const res = await fetch(`https://api.themoviedb.org/3/search/${mediaType}?${params.toString()}`, {
                headers: { Accept: 'application/json' },
                signal,
            });
            if (!res.ok) return [];
            const data = await res.json();
            return Array.isArray(data.results) ? data.results : [];
        } catch {
            return [];
        }
    };

    let results = await doSearch(true);
    if (results.length === 0 && year) {
        results = await doSearch(false);
    }
    if (results.length === 0) return null;

    // 1. Coincidencia exacta por nombre de archivo de poster/backdrop de TMDB en los resultados
    if (imageFileNames.size > 0) {
        const directMatch = results.find((r) => {
            const p = r.poster_path ? String(r.poster_path).split('/').pop()?.toLowerCase() : '';
            const b = r.backdrop_path ? String(r.backdrop_path).split('/').pop()?.toLowerCase() : '';
            return (p && imageFileNames.has(p)) || (b && imageFileNames.has(b));
        });
        if (directMatch?.id) {
            return await fetchTmdbDetailEs(directMatch.id, mediaType, apiKey, signal);
        }
    }

    // 2. Comprobar hasta 2 candidatos top (rápido: si el #1 coincide en imagen o año, no consulta más)
    const topCandidates = results.slice(0, 2);
    let firstDetail: TmdbEsDetail | null = null;
    for (let i = 0; i < topCandidates.length; i++) {
        const candidate = topCandidates[i];
        if (!candidate?.id) continue;
        const detail = await fetchTmdbDetailEs(candidate.id, mediaType, apiKey, signal);
        if (!detail) continue;
        if (!firstDetail) firstDetail = detail;

        if (imageFileNames.size > 0) {
            for (const fname of Array.from(imageFileNames)) {
                if (detail.allImageFileNames.has(fname)) {
                    return detail;
                }
            }
            // Si el primer resultado ya coincide en el año exacto y no hubo match de imagen, aceptarlo rápido
            if (i === 0 && year && detail.year === year) {
                return detail;
            }
        } else {
            return detail;
        }
    }

    return firstDetail;
};

interface TmdbSeasonEsDetail {
    seasonPosterEs: string;
    episodeStills: Map<number, string>;
}

const fetchTmdbSeasonEs = async (
    tvId: number,
    seasonNumber: number,
    apiKey: string,
    signal?: AbortSignal
): Promise<TmdbSeasonEsDetail | null> => {
    const params = new URLSearchParams({
        api_key: apiKey,
        language: 'es-ES',
        append_to_response: 'images',
        include_image_language: 'es,null,en',
    });

    try {
        const res = await fetch(`https://api.themoviedb.org/3/tv/${tvId}/season/${seasonNumber}?${params.toString()}`, {
            headers: { Accept: 'application/json' },
            signal,
        });
        if (!res.ok) return null;
        const data = await res.json();

        const posters: Array<{ file_path: string; iso_639_1?: string | null }> = Array.isArray(data.images?.posters)
            ? data.images.posters
            : [];
        const esPoster = posters.find((p) => p.iso_639_1 === 'es');
        const selectedPath = esPoster?.file_path || data.poster_path || posters[0]?.file_path || '';
        const seasonPosterEs = selectedPath ? `https://image.tmdb.org/t/p/w500${selectedPath}` : '';

        const episodeStills = new Map<number, string>();
        if (Array.isArray(data.episodes)) {
            for (const ep of data.episodes) {
                if (typeof ep?.episode_number === 'number' && ep.still_path) {
                    episodeStills.set(ep.episode_number, `https://image.tmdb.org/t/p/w500${ep.still_path}`);
                }
            }
        }

        return { seasonPosterEs, episodeStills };
    } catch {
        return null;
    }
};

const runWithConcurrency = async <T>(
    items: T[],
    concurrency: number,
    worker: (item: T, index: number) => Promise<void>,
    signal?: AbortSignal
): Promise<void> => {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (cursor < items.length) {
            if (signal?.aborted) throw new DOMException('Operación cancelada por el usuario', 'AbortError');
            const currentIndex = cursor++;
            await worker(items[currentIndex], currentIndex);
        }
    });
    await Promise.all(workers);
};

const sanitizeAttr = (val?: string): string => {
    if (!val) return '';
    return String(val).replace(/\r?\n/g, ' ').replace(/"/g, "'").trim();
};

export const serializeChannelsToM3U = (channels: Channel[]): string => {
    let content = '#EXTM3U\n';
    for (const channel of channels) {
        let attributes = '';
        if (channel.tvgId) attributes += ` tvg-id="${sanitizeAttr(channel.tvgId)}"`;
        if (channel.tvgName) attributes += ` tvg-name="${sanitizeAttr(channel.tvgName)}"`;
        if (channel.tvgLogo) attributes += ` tvg-logo="${sanitizeAttr(channel.tvgLogo)}"`;
        if (channel.rating) attributes += ` rating="${sanitizeAttr(channel.rating)}"`;
        if (channel.groupTitle) attributes += ` group-title="${sanitizeAttr(channel.groupTitle)}"`;
        if (channel.director) attributes += ` tvg-director="${sanitizeAttr(channel.director)}"`;
        if (channel.releaseDate) attributes += ` tvg-release-date="${sanitizeAttr(channel.releaseDate)}"`;
        if (channel.genre) attributes += ` tvg-genre="${sanitizeAttr(channel.genre)}"`;
        if (channel.streamingPlatform) attributes += ` tvg-platform="${sanitizeAttr(channel.streamingPlatform)}"`;
        if (channel.cast) attributes += ` tvg-cast="${sanitizeAttr(channel.cast)}"`;
        if (channel.overview) attributes += ` tvg-overview="${sanitizeAttr(channel.overview)}"`;
        if (channel.duration) attributes += ` tvg-duration="${sanitizeAttr(channel.duration)}"`;
        if (channel.poster) attributes += ` tvg-poster="${sanitizeAttr(channel.poster)}"`;
        if (channel.backdrop) attributes += ` tvg-backdrop="${sanitizeAttr(channel.backdrop)}"`;
        if (channel.trailer) attributes += ` tvg-trailer="${sanitizeAttr(channel.trailer)}"`;
        if (channel.audioLanguages) attributes += ` tvg-audio="${sanitizeAttr(channel.audioLanguages)}"`;
        content += `#EXTINF:-1${attributes},${sanitizeAttr(channel.name)}\n${channel.url}\n`;
    }
    return content;
};

const formatTrailerUrl = (raw?: string): string | undefined => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return undefined;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://www.youtube.com/watch?v=${trimmed}`;
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const extractXtreamSelection = async (
    creds: XtreamCredentials,
    selectedCategories: XtreamCategory[],
    options: XtreamExtractionOptions,
    onProgress?: (progress: XtreamExtractionProgress) => void,
    signal?: AbortSignal
): Promise<XtreamExtractionResult> => {
    const liveCats = selectedCategories.filter((c) => c.type === 'live');
    const vodCats = selectedCategories.filter((c) => c.type === 'vod');
    const seriesCats = selectedCategories.filter((c) => c.type === 'series');

    const tmdbApiKey = (options.tmdbApiKey || '').trim();
    const useTmdb = Boolean(options.enrichWithTmdb && tmdbApiKey);
    const includeYear = options.includeYearInMovieName !== false;

    const channels: Channel[] = [];
    const stats = {
        live: 0,
        vod: 0,
        series: 0,
        episodes: 0,
        withTmdbId: 0,
        withEsPoster: 0,
        withAudio: 0,
    };

    const emitProgress = (phase: string, processed: number, total: number) => {
        onProgress?.({ phase, processed, total, extractedCount: channels.length });
    };

    // 1. LIVE CHANNELS
    if (liveCats.length > 0) {
        let catIdx = 0;
        for (const cat of liveCats) {
            if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
            emitProgress(`Directo: ${cat.name}`, catIdx, liveCats.length);
            const streams = await proxyFetchJson<any[]>(
                `${creds.apiBaseUrl}&action=get_live_streams&category_id=${encodeURIComponent(cat.id)}`,
                signal
            ).catch(() => []);

            if (Array.isArray(streams)) {
                for (const s of streams) {
                    const streamId = s?.stream_id;
                    if (!streamId) continue;
                    const name = String(s.name || '').trim();
                    if (!name) continue;
                    const streamUrl =
                        (typeof s.direct_source === 'string' && s.direct_source.trim()) ||
                        `${creds.baseUrl}/live/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${streamId}.ts`;

                    channels.push({
                        id: `xt-live-${streamId}-${channels.length}`,
                        order: channels.length + 1,
                        tvgId: String(s.epg_channel_id || '').trim(),
                        tvgName: name,
                        tvgLogo: String(s.stream_icon || '').trim(),
                        groupTitle: cat.name,
                        name,
                        url: streamUrl,
                        status: 'pending',
                    });
                    stats.live++;
                }
            }
            catIdx++;
        }
        emitProgress('Directo completado', liveCats.length, liveCats.length);
    }

    // 2. VOD (PELÍCULAS)
    if (vodCats.length > 0) {
        const vodItems: Array<{ stream: any; categoryName: string }> = [];
        let catIdx = 0;
        for (const cat of vodCats) {
            if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
            emitProgress(`Listando películas: ${cat.name}`, catIdx, vodCats.length);
            const streams = await proxyFetchJson<any[]>(
                `${creds.apiBaseUrl}&action=get_vod_streams&category_id=${encodeURIComponent(cat.id)}`,
                signal
            ).catch(() => []);
            if (Array.isArray(streams)) {
                for (const s of streams) {
                    if (s?.stream_id) {
                        vodItems.push({ stream: s, categoryName: cat.name });
                    }
                }
            }
            catIdx++;
        }

        const vodResults: Array<Channel | null> = new Array(vodItems.length).fill(null);
        let vodDone = 0;
        const tmdbMovieCache = new Map<number, TmdbEsDetail | null>();
        const tmdbSearchCache = new Map<string, TmdbEsDetail | null>();

        // Opción C: sin get_vod_info vamos directos al CDN de TMDB con alta concurrencia (16)
        const vodConcurrency = options.fetchVodDetails ? 10 : (useTmdb ? 16 : 32);

        await runWithConcurrency(
            vodItems,
            vodConcurrency,
            async ({ stream, categoryName }, idx) => {
                const streamId = stream.stream_id;
                const rawName = String(stream.name || stream.title || '').trim();
                const ext = String(stream.container_extension || 'mp4').trim() || 'mp4';
                const streamUrl = `${creds.baseUrl}/movie/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${streamId}.${ext}`;

                let info: any = null;
                if (options.fetchVodDetails) {
                    const vodInfoRes = await proxyFetchJson<any>(
                        `${creds.apiBaseUrl}&action=get_vod_info&vod_id=${encodeURIComponent(String(streamId))}`,
                        signal
                    ).catch(() => null);
                    if (vodInfoRes && typeof vodInfoRes.info === 'object') {
                        info = vodInfoRes.info;
                    }
                }

                // 1) TMDB ID desde Xtream (get_vod_info o get_vod_streams)
                let tmdbId = parseTmdbIdValue(
                    info?.tmdb_id ?? info?.tmdb ?? stream.tmdb ?? stream.tmdb_id,
                    info?.kinopoisk_url
                );

                // 2) Idiomas de audio (cascada: ffprobe -> título -> categoría)
                const audioLanguages = detectAudioLanguages({
                    audioMeta: info?.audio,
                    title: rawName,
                    categoryName,
                });

                // 3) Enriquecimiento TMDB en español (nombre + póster con texto ES)
                const baseTitle = cleanTitleForSearch(String(stream.title || info?.name || rawName));
                const year = extractYearFromString(stream.year || info?.release_date || info?.releasedate || stream.release_date || rawName);
                const xtreamPoster = String(info?.movie_image || info?.cover_big || stream.stream_icon || '').trim();
                const xtreamBackdrop = Array.isArray(info?.backdrop_path)
                    ? String(info.backdrop_path[0] || '').trim()
                    : typeof info?.backdrop_path === 'string'
                        ? info.backdrop_path.trim()
                        : '';

                let tmdbDetail: TmdbEsDetail | null = null;
                if (useTmdb) {
                    if (tmdbId) {
                        if (tmdbMovieCache.has(tmdbId)) {
                            tmdbDetail = tmdbMovieCache.get(tmdbId) || null;
                        } else {
                            tmdbDetail = await fetchTmdbDetailEs(tmdbId, 'movie', tmdbApiKey, signal);
                            tmdbMovieCache.set(tmdbId, tmdbDetail);
                        }
                    } else if (baseTitle) {
                        const searchKey = `${baseTitle.toLowerCase()}|${year}`;
                        if (tmdbSearchCache.has(searchKey)) {
                            tmdbDetail = tmdbSearchCache.get(searchKey) || null;
                        } else {
                            tmdbDetail = await searchTmdbEntityEs(
                                baseTitle,
                                year,
                                'movie',
                                [xtreamPoster, xtreamBackdrop].filter(Boolean),
                                tmdbApiKey,
                                signal
                            );
                            tmdbSearchCache.set(searchKey, tmdbDetail);
                        }
                        if (tmdbDetail?.tmdbId) {
                            tmdbId = tmdbDetail.tmdbId;
                            tmdbMovieCache.set(tmdbId, tmdbDetail);
                        }
                    }
                }

                const finalTitleBase = tmdbDetail?.titleEs || baseTitle || rawName;
                const finalYear = tmdbDetail?.year || year;
                const finalName = includeYear && finalYear && !finalTitleBase.includes(`(${finalYear})`)
                    ? `${finalTitleBase} (${finalYear})`
                    : finalTitleBase;

                const finalPoster = tmdbDetail?.posterEs || xtreamPoster;
                const finalBackdrop = tmdbDetail?.backdrop || xtreamBackdrop;
                const rawRating = tmdbDetail?.rating || (info?.rating && Number(info.rating) > 0 ? String(info.rating) : stream.rating && Number(stream.rating) > 0 ? String(stream.rating) : '');
                const durationRaw = info?.duration || (info?.episode_run_time ? `${info.episode_run_time} min` : stream.episode_run_time ? `${stream.episode_run_time} min` : '');

                if (tmdbId) stats.withTmdbId++;
                if (tmdbDetail?.hasEsTextPoster) stats.withEsPoster++;
                if (audioLanguages) stats.withAudio++;

                vodResults[idx] = {
                    id: `xt-vod-${streamId}-${idx}`,
                    order: 0,
                    tvgId: tmdbId ? String(tmdbId) : '',
                    tvgName: finalName,
                    tvgLogo: finalPoster,
                    rating: rawRating || undefined,
                    groupTitle: categoryName,
                    name: finalName,
                    url: streamUrl,
                    status: 'pending',
                    director: String(info?.director || stream.director || '').trim() || undefined,
                    releaseDate: String(info?.release_date || info?.releasedate || stream.release_date || '').trim() || undefined,
                    genre: String(info?.genre || stream.genre || '').trim() || undefined,
                    cast: String(info?.cast || info?.actors || stream.cast || '').trim() || undefined,
                    overview: String(tmdbDetail?.overview || info?.plot || info?.description || stream.plot || '').trim() || undefined,
                    duration: String(durationRaw || '').trim() || undefined,
                    poster: finalPoster || undefined,
                    backdrop: finalBackdrop || undefined,
                    trailer: formatTrailerUrl(info?.youtube_trailer || stream.youtube_trailer),
                    audioLanguages: audioLanguages || undefined,
                };

                vodDone++;
                if (vodDone % 5 === 0 || vodDone === vodItems.length) {
                    emitProgress(`Películas (${vodDone}/${vodItems.length})`, vodDone, vodItems.length);
                }
            },
            signal
        );

        for (const ch of vodResults) {
            if (ch) {
                ch.order = channels.length + 1;
                channels.push(ch);
                stats.vod++;
            }
        }
    }

    // 3. SERIES
    if (seriesCats.length > 0) {
        const seriesItems: Array<{ series: any; categoryName: string }> = [];
        let catIdx = 0;
        for (const cat of seriesCats) {
            if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
            emitProgress(`Listando series: ${cat.name}`, catIdx, seriesCats.length);
            const list = await proxyFetchJson<any[]>(
                `${creds.apiBaseUrl}&action=get_series&category_id=${encodeURIComponent(cat.id)}`,
                signal
            ).catch(() => []);
            if (Array.isArray(list)) {
                for (const s of list) {
                    if (s?.series_id) {
                        seriesItems.push({ series: s, categoryName: cat.name });
                    }
                }
            }
            catIdx++;
        }

        const seriesEpisodesBuckets: Channel[][] = new Array(seriesItems.length).fill(null).map(() => []);
        let seriesDone = 0;

        await runWithConcurrency(
            seriesItems,
            8,
            async ({ series, categoryName }, idx) => {
                const seriesId = series.series_id;
                const rawSeriesName = String(series.name || series.title || '').trim();
                const cleanSeriesTitle = cleanTitleForSearch(String(series.title || rawSeriesName));
                const seriesYear = extractYearFromString(series.year || series.releaseDate || series.release_date || rawSeriesName);

                const sInfo = await proxyFetchJson<any>(
                    `${creds.apiBaseUrl}&action=get_series_info&series_id=${encodeURIComponent(String(seriesId))}`,
                    signal
                ).catch(() => null);

                const infoObj = (sInfo && typeof sInfo.info === 'object') ? sInfo.info : {};
                const episodesBySeason = (sInfo && typeof sInfo.episodes === 'object' && sInfo.episodes) ? sInfo.episodes : {};
                const seasonsArr: any[] = Array.isArray(sInfo?.seasons) ? sInfo.seasons : [];

                const seasonCoverMap = new Map<number, string>();
                for (const sn of seasonsArr) {
                    const num = Number(sn?.season_number);
                    const cov = String(sn?.cover_big || sn?.cover || '').trim();
                    if (Number.isFinite(num) && cov) {
                        seasonCoverMap.set(num, cov);
                    }
                }

                const xtreamCover = String(infoObj.cover || series.cover || '').trim();
                const xtreamBackdrop = Array.isArray(infoObj.backdrop_path)
                    ? String(infoObj.backdrop_path[0] || '').trim()
                    : Array.isArray(series.backdrop_path)
                        ? String(series.backdrop_path[0] || '').trim()
                        : '';

                // Nota: infoObj.tmdb / series.tmdb (si el panel lo provee a nivel serie). Nunca usar ep.info.tmdb_id.
                let tmdbId = parseTmdbIdValue(infoObj.tmdb_id ?? infoObj.tmdb ?? series.tmdb_id ?? series.tmdb);
                let tmdbDetail: TmdbEsDetail | null = null;

                if (useTmdb) {
                    if (tmdbId) {
                        tmdbDetail = await fetchTmdbDetailEs(tmdbId, 'tv', tmdbApiKey, signal);
                    } else if (cleanSeriesTitle) {
                        tmdbDetail = await searchTmdbEntityEs(
                            cleanSeriesTitle,
                            seriesYear,
                            'tv',
                            [xtreamCover, xtreamBackdrop].filter(Boolean),
                            tmdbApiKey,
                            signal
                        );
                        if (tmdbDetail?.tmdbId) {
                            tmdbId = tmdbDetail.tmdbId;
                        }
                    }
                }

                const finalSeriesTitle = tmdbDetail?.titleEs || cleanSeriesTitle || rawSeriesName;
                const finalSeriesPoster = tmdbDetail?.posterEs || xtreamCover;
                const finalSeriesBackdrop = tmdbDetail?.backdrop || xtreamBackdrop;
                const seriesAudioBase = detectAudioLanguages({
                    title: rawSeriesName,
                    categoryName,
                });

                const seasonKeys = Object.keys(episodesBySeason).sort((a, b) => Number(a) - Number(b));
                const tmdbSeasonCache = new Map<number, TmdbSeasonEsDetail | null>();

                if (useTmdb && tmdbId) {
                    const uniqueSeasonNums = Array.from(
                        new Set(seasonKeys.map((sk) => Number(sk)).filter((n) => Number.isFinite(n)))
                    );
                    await Promise.all(
                        uniqueSeasonNums.map(async (sNum) => {
                            const sDetail = await fetchTmdbSeasonEs(tmdbId!, sNum, tmdbApiKey, signal);
                            tmdbSeasonCache.set(sNum, sDetail);
                        })
                    );
                }

                const bucket = seriesEpisodesBuckets[idx];
                let hasAnyEpisode = false;

                for (const sk of seasonKeys) {
                    const eps = Array.isArray(episodesBySeason[sk]) ? episodesBySeason[sk] : [];
                    const sortedEps = [...eps].sort((a, b) => Number(a?.episode_num || 0) - Number(b?.episode_num || 0));
                    const seasonNum = Number(sk) || 1;
                    const tmdbSeason = tmdbSeasonCache.get(seasonNum) || null;
                    const xtreamSeasonCover = seasonCoverMap.get(seasonNum) || '';

                    for (let epIdx = 0; epIdx < sortedEps.length; epIdx++) {
                        const ep = sortedEps[epIdx];
                        if (!ep?.id) continue;
                        hasAnyEpisode = true;

                        const epNum = Number(ep.episode_num) || (epIdx + 1);
                        const ext = String(ep.container_extension || 'mkv').trim() || 'mkv';
                        const epUrl = `${creds.baseUrl}/series/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${ep.id}.${ext}`;
                        const epInfo = (ep.info && typeof ep.info === 'object') ? ep.info : {};

                        const epAudio = detectAudioLanguages({
                            audioMeta: epInfo.audio,
                            title: `${rawSeriesName} ${ep.title || ''}`,
                            categoryName,
                        }) || seriesAudioBase;

                        const isFirstEpisodeOfSeason = epNum === 1 || epIdx === 0;
                        const tmdbStill = tmdbSeason?.episodeStills.get(epNum) || '';
                        const xtreamStill = String(epInfo.movie_image || '').trim();

                        // Regla v1.10.6: episodio 1 de cada temporada lleva póster de temporada en español; resto fotograma del episodio
                        const epLogo = isFirstEpisodeOfSeason
                            ? (tmdbSeason?.seasonPosterEs || finalSeriesPoster || xtreamSeasonCover || xtreamStill)
                            : (tmdbStill || xtreamStill || finalSeriesPoster);

                        const epName = `${finalSeriesTitle} S${pad2(seasonNum)}E${pad2(epNum)}`;
                        const epRating = tmdbDetail?.rating || (infoObj.rating && Number(infoObj.rating) > 0 ? String(infoObj.rating) : '');
                        const epDuration = epInfo.duration || (infoObj.episode_run_time && String(infoObj.episode_run_time) !== '0' ? `${infoObj.episode_run_time} min` : '');

                        if (tmdbId) stats.withTmdbId++;
                        if (tmdbDetail?.hasEsTextPoster) stats.withEsPoster++;
                        if (epAudio) stats.withAudio++;

                        bucket.push({
                            id: `xt-ser-${seriesId}-s${seasonNum}-e${epNum}-${ep.id}`,
                            order: 0,
                            tvgId: tmdbId ? String(tmdbId) : '',
                            tvgName: epName,
                            tvgLogo: epLogo,
                            rating: epRating || undefined,
                            groupTitle: categoryName,
                            name: epName,
                            url: epUrl,
                            status: 'pending',
                            director: String(infoObj.director || series.director || '').trim() || undefined,
                            releaseDate: String(epInfo.release_date || infoObj.release_date || series.release_date || series.releaseDate || '').trim() || undefined,
                            genre: String(infoObj.genre || series.genre || '').trim() || undefined,
                            cast: String(infoObj.cast || series.cast || '').trim() || undefined,
                            overview: String(epInfo.plot || tmdbDetail?.overview || infoObj.plot || series.plot || '').trim() || undefined,
                            duration: String(epDuration || '').trim() || undefined,
                            poster: finalSeriesPoster || undefined,
                            backdrop: finalSeriesBackdrop || undefined,
                            trailer: formatTrailerUrl(infoObj.youtube_trailer || series.youtube_trailer),
                            audioLanguages: epAudio || undefined,
                        });
                    }
                }

                if (hasAnyEpisode) {
                    stats.series++;
                }

                seriesDone++;
                emitProgress(`Series (${seriesDone}/${seriesItems.length})`, seriesDone, seriesItems.length);
            },
            signal
        );

        for (const bucket of seriesEpisodesBuckets) {
            for (const epCh of bucket) {
                epCh.order = channels.length + 1;
                channels.push(epCh);
                stats.episodes++;
            }
        }
    }

    const m3uContent = serializeChannelsToM3U(channels);
    return { channels, m3uContent, stats };
};
