/**
 * Detecta si un texto es un manifiesto HLS (stream de video) y NO una lista de canales M3U.
 * Un manifiesto HLS siempre contiene #EXT-X-MEDIA-SEQUENCE o #EXT-X-TARGETDURATION.
 * Una lista de canales IPTV contiene #EXTINF con atributos como tvg-id="..."
 */
function esManifiestoHLS(content) {
    return content.includes('#EXT-X-MEDIA-SEQUENCE') ||
           content.includes('#EXT-X-TARGETDURATION') ||
           content.includes('#EXT-X-STREAM-INF');
}

function esRutaDeManifiesto(url) {
    return /\.m3u8?(?:$|[?#])|\.mpd(?:$|[?#])/i.test(url);
}

function esContenidoDeTexto(contentType, url) {
    return contentType.includes('text') ||
           contentType.includes('mpegurl') ||
           contentType.includes('dash+xml') ||
           contentType.includes('xml') ||
           contentType.includes('json') ||
           /player_api\.php|xmltv\.php/i.test(url) ||
           esRutaDeManifiesto(url);
}

function getManifestTargetUrl(originalRef, resolvedUrl) {
    const trimmedRef = originalRef.trim();

    // Si el manifiesto ya apunta a una URL HTTPS absoluta, dejarla directa.
    // Esto evita proxificar streams seguros que ya exponen CORS y que pueden
    // fallar al pasar por el servidor intermedio.
    if (/^https:\/\//i.test(trimmedRef)) {
        return resolvedUrl;
    }

    return '/api/proxy?url=' + encodeURIComponent(resolvedUrl);
}

function detectarManifiestoPorContenido(buffer) {
    const preview = Buffer.from(buffer)
        .toString('utf8', 0, Math.min(buffer.byteLength, 4096))
        .trimStart();

    const esHls = preview.startsWith('#EXTM3U') && esManifiestoHLS(preview);
    const esM3uPlaylist = preview.startsWith('#EXTM3U') || preview.startsWith('#EXTINF');
    const esDash = preview.startsWith('<MPD') || preview.startsWith('<?xml') && preview.includes('<MPD');

    return {
        esTexto: esHls || esM3uPlaylist || esDash,
        esHls,
        esDash,
        preview,
    };
}

/**
 * Reescribe las URLs internas de un manifiesto HLS para que los segmentos
 * y sub-playlists pasen también por este proxy.
 * Solo se llama cuando se confirma que el contenido es un manifiesto HLS,
 * nunca para listas de canales M3U.
 */
function rewriteHlsManifest(content, baseUrl) {
    let base;
    try { base = new URL(baseUrl); } catch { return content; }

    return content.split('\n').map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;

        // Reescribir URI="..." en directivas (#EXT-X-KEY, #EXT-X-MAP, etc.)
        if (trimmed.startsWith('#') && trimmed.includes('URI=')) {
            return line.replace(/URI="([^"]+)"/g, (_, uri) => {
                try {
                    const abs = new URL(uri, base).toString();
                    return 'URI="' + getManifestTargetUrl(uri, abs) + '"';
                } catch { return 'URI="' + uri + '"'; }
            });
        }

        // Líneas de URL (segmentos .ts, sub-playlists .m3u8)
        if (!trimmed.startsWith('#')) {
            try {
                const abs = new URL(trimmed, base).toString();
                return getManifestTargetUrl(trimmed, abs);
            } catch { return line; }
        }

        return line;
    }).join('\n');
}

/**
 * @param {import('@vercel/node').VercelRequest} req
 * @param {import('@vercel/node').VercelResponse} res
 */
const handler = async (req, res) => {
    // Responder al preflight OPTIONS del navegador
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }

    const { url } = req.query;
    console.log(`Proxying URL: ${url}`);

    if (!url || typeof url !== 'string') {
        console.error('Missing URL parameter');
        return res.status(400).send('Missing URL parameter');
    }

    try {
        let fetchUrl = url;
        const isDropboxUrl = url.includes('dropbox.com') || url.includes('dropboxusercontent.com');
        if (isDropboxUrl) {
            // Consistently transform to a direct download link
            const urlObject = new URL(url.replace('www.dropbox.com', 'dl.dropboxusercontent.com'));
            urlObject.searchParams.set('dl', '1');
            urlObject.searchParams.set('raw', '1');
            fetchUrl = urlObject.toString();
            console.log(`Transformed Dropbox URL to: ${fetchUrl}`);
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const upstreamUrl = new URL(fetchUrl);
        const isXtreamEndpoint = /\/(player_api|get|xmltv)\.php/i.test(upstreamUrl.pathname);
        const upstreamHeaders: Record<string, string> = {
            'User-Agent': isXtreamEndpoint
                ? 'VLC/3.0.18 LibVLC/3.0.18'
                : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': isXtreamEndpoint ? 'application/json, text/plain, */*' : '*/*',
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        };

        // No enviar Origin/Referer artificiales a Dropbox ni a endpoints Xtream API
        if (!isDropboxUrl && !isXtreamEndpoint) {
            upstreamHeaders.Origin = upstreamUrl.origin;
            upstreamHeaders.Referer = upstreamUrl.origin + '/';
        }

        if (typeof req.headers.range === 'string') {
            upstreamHeaders.Range = req.headers.range;
        }

        const response = await fetch(fetchUrl, {
            headers: upstreamHeaders,
            signal: controller.signal,
            redirect: 'follow',
        });
        clearTimeout(timeoutId);

        console.log(`Fetched URL: ${fetchUrl}, Status: ${response.status}`);
        if (!response.ok) {
            const upstreamErrorBody = await response.text().catch(() => '');
            const statusDetail = response.statusText || `HTTP ${response.status}`;
            console.error(`Failed to fetch (${response.status}): ${statusDetail}`);
            return res.status(response.status).send(upstreamErrorBody ? `${statusDetail}: ${upstreamErrorBody.slice(0, 200)}` : statusDetail);
        }

        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        res.setHeader('Content-Type', contentType);
        const cacheControl = response.headers.get('cache-control');
        const acceptRanges = response.headers.get('accept-ranges');
        const contentRange = response.headers.get('content-range');
        const contentLength = response.headers.get('content-length');

        if (cacheControl) res.setHeader('Cache-Control', cacheControl);
        if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
        if (contentRange) res.setHeader('Content-Range', contentRange);

        const body = await response.arrayBuffer();
        const sniff = detectarManifiestoPorContenido(body);

        // Distinguir entre texto (manifiestos M3U8/MPD) y binario (segmentos .ts, .aac…)
        // para no corromper el contenido al hacer text(). Algunos paneles IPTV sirven
        // los manifiestos como application/octet-stream y sin extensión.
        const isText = esContenidoDeTexto(contentType, fetchUrl) || sniff.esTexto;

        if (isText) {
            const data = Buffer.from(body).toString('utf8');
            // URL final tras redirects (necesaria para resolver URLs relativas en el manifiesto)
            const finalUrl = response.url || fetchUrl;
            // Solo reescribir si es un manifiesto HLS de stream, nunca listas de canales M3U
            const rewritten = esManifiestoHLS(data) ? rewriteHlsManifest(data, finalUrl) : data;
            if (sniff.esHls && !contentType.includes('mpegurl')) {
                res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            }
            if (sniff.esDash && !contentType.includes('dash+xml')) {
                res.setHeader('Content-Type', 'application/dash+xml');
            }
            res.status(response.status).send(rewritten);
        } else {
            if (contentLength) res.setHeader('Content-Length', contentLength);
            // Si la URL apunta a un segmento .ts y el servidor no informa el tipo correcto,
            // forzamos video/mp2t para que el navegador (especialmente iOS/Safari) lo identifique.
            if (contentType === 'application/octet-stream' && /\.ts(?:$|[?#])/i.test(fetchUrl)) {
                res.setHeader('Content-Type', 'video/mp2t');
            }
            res.status(response.status).send(Buffer.from(body));
        }
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`Error fetching URL: ${errorMessage}`);
        res.status(500).send(`Error fetching URL: ${errorMessage}`);
    }
};

module.exports = handler;
