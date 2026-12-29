import type { NextApiRequest, NextApiResponse } from 'next';

export type QualityLevel = 'SD' | 'HD' | 'FHD' | '4K' | 'unknown';
export type ChannelStatus = 'ok' | 'failed' | 'verifying' | 'pending';

interface VerificationResponse {
    status: ChannelStatus;
    quality: QualityLevel;
    resolution?: string;
    codec?: string;
    bitrate?: number;
    error?: string;
    message?: string;
    warning?: 'segments-blocked';
}

interface StreamFetchResult {
    ok: boolean;
    status: number;
    finalUrl: string;
    contentType: string;
    contentLength: number | null;
    bytes: Uint8Array;
    error?: string;
}

interface M3U8Variant {
    width?: number;
    height?: number;
    bandwidth?: number;
    codecs?: string;
    url: string;
}

const BROWSER_USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const PLAYLIST_MAX_BYTES = 262144; // 256 KB
const BINARY_SAMPLE_BYTES = 16384; // 16 KB
const MIN_BINARY_BYTES = 188;      // Tamaño mínimo de 1 paquete MPEG-TS

const NON_MEDIA_CONTENT_TYPES = [
    'text/html',
    'application/xhtml',
    'application/json',
    'text/javascript',
    'application/javascript',
    'image/',
];

/**
 * Detecta la calidad del stream basándose en la resolución
 */
function getQualityFromResolution(width: number, height: number): QualityLevel {
    if (height >= 2160 || width >= 3840) return '4K';
    if (height >= 1080 || width >= 1920) return 'FHD';
    if (height >= 720 || width >= 1280) return 'HD';
    if (height >= 480 || width >= 854) return 'SD';
    return 'SD';
}

/**
 * Detecta calidad basándose en el bitrate (en bps).
 * Umbrales ajustados para streaming moderno con H.264/H.265:
 * un FHD con buena compresión puede ir a 1.5-3 Mbps.
 */
function getQualityFromBitrate(bitrate: number): QualityLevel {
    if (bitrate >= 10000000) return '4K';   // >= 10 Mbps
    if (bitrate >= 2000000) return 'FHD';   // >= 2 Mbps
    if (bitrate >= 900000) return 'HD';     // >= 900 Kbps
    if (bitrate >= 200000) return 'SD';     // >= 200 Kbps
    return 'SD';
}

/**
 * Detecta calidad analizando patrones en la URL
 */
function detectQualityFromURL(url: string): QualityLevel | null {
    const urlLower = url.toLowerCase();

    if (urlLower.match(/\b(4k|2160p|uhd|ultra\s*hd)\b/)) return '4K';
    if (urlLower.match(/\b(1080p|fhd|fullhd|full\s*hd)\b/)) return 'FHD';
    if (urlLower.match(/\b(720p|hd\s|hd$)\b/)) return 'HD';
    if (urlLower.match(/\b(480p|sd\s|sd$|360p|240p)\b/)) return 'SD';

    return null;
}

/**
 * Resuelve una URI relativa o absoluta respecto a la URL final de la playlist
 */
function resolveUrl(uri: string, baseUrl: string): string | null {
    try {
        return new URL(uri, baseUrl).toString();
    } catch {
        return null;
    }
}

/**
 * Realiza un GET real (nunca HEAD) y lee únicamente una muestra controlada de bytes
 * para evitar descargar streams en directo infinitos.
 */
async function fetchStreamSample(
    url: string,
    timeoutMs: number,
    maxBytes: number
): Promise<StreamFetchResult> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'User-Agent': BROWSER_USER_AGENT,
                'Accept': '*/*',
                'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            },
            signal: controller.signal,
            redirect: 'follow',
        });

        const finalUrl = response.url || url;
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        const clHeader = response.headers.get('content-length');
        const parsedCl = clHeader ? parseInt(clHeader, 10) : NaN;
        const contentLength = Number.isFinite(parsedCl) && parsedCl > 0 ? parsedCl : null;

        // Solo aceptamos 200 o 206 (204 No Content no contiene stream)
        if (response.status !== 200 && response.status !== 206) {
            try {
                await response.body?.cancel();
            } catch {
                // ignore
            }
            return {
                ok: false,
                status: response.status,
                finalUrl,
                contentType,
                contentLength,
                bytes: new Uint8Array(0),
                error: `HTTP ${response.status}`,
            };
        }

        const chunks: Uint8Array[] = [];
        let total = 0;

        if (response.body) {
            const reader = response.body.getReader();
            try {
                while (total < maxBytes) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value && value.byteLength > 0) {
                        const remaining = maxBytes - total;
                        if (value.byteLength > remaining) {
                            chunks.push(value.subarray(0, remaining));
                            total += remaining;
                            break;
                        }
                        chunks.push(value);
                        total += value.byteLength;
                    }
                }
            } catch (readErr: any) {
                // Si ya leímos datos suficientes antes de un abort/cierre, los conservamos
                if (total === 0) {
                    throw readErr;
                }
            } finally {
                try {
                    await reader.cancel();
                } catch {
                    // ignore
                }
            }
        }

        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
        }

        return {
            ok: true,
            status: response.status,
            finalUrl,
            contentType,
            contentLength,
            bytes,
        };
    } catch (err: any) {
        const isAbort = err?.name === 'AbortError' || err?.name === 'TimeoutError';
        return {
            ok: false,
            status: 0,
            finalUrl: url,
            contentType: '',
            contentLength: null,
            bytes: new Uint8Array(0),
            error: isAbort ? 'Timeout' : (err?.message || 'Connection failed'),
        };
    } finally {
        clearTimeout(timeoutId);
        // Abortar al terminar garantiza que no quede abierto el socket de un stream en directo
        try {
            controller.abort();
        } catch {
            // ignore
        }
    }
}

/**
 * Decodifica una muestra de bytes a UTF-8 limpiando BOM inicial
 */
function decodeTextSample(bytes: Uint8Array, limit = 4096): string {
    const slice = bytes.byteLength > limit ? bytes.subarray(0, limit) : bytes;
    return Buffer.from(slice).toString('utf8').replace(/^\uFEFF/, '');
}

/**
 * Comprueba si el buffer comienza con cabecera HLS (#EXTM3U)
 */
function isHLSContent(bytes: Uint8Array): boolean {
    const sample = decodeTextSample(bytes, 1024).trimStart();
    return sample.startsWith('#EXTM3U');
}

/**
 * Comprueba si el contenido parece HTML, JSON, XML de error o texto plano de error
 */
function detectNonMediaReason(
    bytes: Uint8Array,
    contentType: string,
    url: string,
    allowDash = false
): string | null {
    if (bytes.byteLength === 0) {
        return 'Empty response body';
    }

    const headText = decodeTextSample(bytes, 2048).trimStart();
    const headLower = headText.toLowerCase();

    // DASH MPD válido si está permitido
    if (
        allowDash &&
        (contentType.includes('dash+xml') || url.toLowerCase().includes('.mpd')) &&
        (headLower.includes('<mpd') || (headLower.startsWith('<?xml') && headLower.includes('<mpd')))
    ) {
        return null;
    }

    // Content-Type claramente no multimedia
    for (const badCt of NON_MEDIA_CONTENT_TYPES) {
        if (contentType.includes(badCt)) {
            return `Invalid content-type (${contentType.split(';')[0].trim()})`;
        }
    }

    // Firmas de HTML / XML / JSON que causan ParserException / UnrecognizedInputFormatException
    if (
        headLower.startsWith('<!doctype') ||
        headLower.startsWith('<html') ||
        headLower.startsWith('<head') ||
        headLower.startsWith('<body') ||
        headLower.startsWith('<script') ||
        headLower.startsWith('<title') ||
        headLower.startsWith('<h1') ||
        headLower.startsWith('<?xml') ||
        headLower.startsWith('<error')
    ) {
        return 'HTML/XML response instead of media stream';
    }

    if (
        (headLower.startsWith('{') && (headLower.includes('":') || headLower.includes('error') || headLower.includes('message'))) ||
        (headLower.startsWith('[') && headLower.includes('{"'))
    ) {
        return 'JSON response instead of media stream';
    }

    if (contentType.includes('text/plain')) {
        return 'Plain text response instead of media stream';
    }

    return null;
}

/**
 * Comprueba si un buffer binario parece un formato multimedia real y no texto plano/basura
 */
function looksLikeBinaryMedia(bytes: Uint8Array): boolean {
    if (bytes.byteLength < 12) return false;

    // 1. MPEG-TS: byte de sincronización 0x47 repetido cada 188 o 192 bytes
    const checkTsStride = (stride: number): boolean => {
        const maxStart = Math.min(bytes.byteLength - stride, stride);
        for (let i = 0; i < maxStart; i++) {
            if (bytes[i] === 0x47 && bytes[i + stride] === 0x47) {
                if (i + stride * 2 >= bytes.byteLength || bytes[i + stride * 2] === 0x47) {
                    return true;
                }
            }
        }
        return false;
    };
    if (bytes.byteLength >= 189 && (checkTsStride(188) || (bytes.byteLength >= 193 && checkTsStride(192)))) {
        return true;
    }

    // 2. MP4 / fMP4 / MOV (ftyp, styp, moov, moof, mdat, free, sidx)
    if (bytes.byteLength >= 8) {
        const box = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
        if (['ftyp', 'styp', 'moov', 'moof', 'mdat', 'free', 'sidx', 'wide'].includes(box)) {
            return true;
        }
    }

    // 3. Matroska / WebM (EBML: 1A 45 DF A3)
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
        return true;
    }

    // 4. FLV ("FLV")
    if (bytes[0] === 0x46 && bytes[1] === 0x4c && bytes[2] === 0x56) {
        return true;
    }

    // 5. Ogg ("OggS")
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
        return true;
    }

    // 6. RIFF / AVI / WAV
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
        return true;
    }

    // 7. ID3 / ADTS AAC / MP3
    if (
        (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
        return true;
    }

    // 8. MPEG-PS (00 00 01 BA / 00 00 01 B3) o ASF (30 26 B2 75)
    if (
        (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && (bytes[3] === 0xba || bytes[3] === 0xb3)) ||
        (bytes[0] === 0x30 && bytes[1] === 0x26 && bytes[2] === 0xb2 && bytes[3] === 0x75)
    ) {
        return true;
    }

    // 9. Para segmentos cifrados AES-128 u otros contenedores binarios:
    // exigir que NO sea texto plano imprimible y tenga tamaño útil.
    if (bytes.byteLength < MIN_BINARY_BYTES) {
        return false;
    }

    const inspectLen = Math.min(bytes.byteLength, 512);
    let nonPrintable = 0;
    for (let i = 0; i < inspectLen; i++) {
        const b = bytes[i];
        const isPrintableAscii = (b >= 0x20 && b <= 0x7e) || b === 0x09 || b === 0x0a || b === 0x0d;
        if (!isPrintableAscii) {
            nonPrintable++;
        }
    }

    // Si tiene suficientes bytes binarios no imprimibles (>15%), es carga binaria real
    return nonPrintable / inspectLen > 0.15;
}

/**
 * Parsea variantes de un Master Playlist HLS (#EXT-X-STREAM-INF)
 */
function parseMasterVariants(content: string, baseUrl: string): M3U8Variant[] {
    const lines = content.split(/\r?\n/);
    const variants: M3U8Variant[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

        const variant: Partial<M3U8Variant> = {};

        const resolutionMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i);
        if (resolutionMatch) {
            variant.width = parseInt(resolutionMatch[1], 10);
            variant.height = parseInt(resolutionMatch[2], 10);
        }

        const bandwidthMatch = line.match(/(?:^|,)BANDWIDTH=(\d+)/i);
        if (bandwidthMatch) {
            variant.bandwidth = parseInt(bandwidthMatch[1], 10);
        }

        const codecsMatch = line.match(/CODECS="([^"]+)"/i);
        if (codecsMatch) {
            variant.codecs = codecsMatch[1];
        }

        // Buscar la siguiente línea URI no comentada
        for (let j = i + 1; j < lines.length; j++) {
            const nextLine = lines[j].trim();
            if (!nextLine) continue;
            if (nextLine.startsWith('#')) {
                if (nextLine.startsWith('#EXT-X-STREAM-INF:')) break;
                continue;
            }
            const resolved = resolveUrl(nextLine, baseUrl);
            if (resolved) {
                variants.push({
                    width: variant.width,
                    height: variant.height,
                    bandwidth: variant.bandwidth,
                    codecs: variant.codecs,
                    url: resolved,
                });
            }
            i = j;
            break;
        }
    }

    // Ordenar de mayor a menor calidad
    return variants.sort((a, b) => {
        const heightDiff = (b.height || 0) - (a.height || 0);
        if (heightDiff !== 0) return heightDiff;
        return (b.bandwidth || 0) - (a.bandwidth || 0);
    });
}

/**
 * Extrae las URLs de segmentos de una Media Playlist HLS (#EXTINF)
 */
function parseMediaPlaylistSegments(content: string, baseUrl: string): {
    segments: string[];
    firstSegmentDuration: number | null;
    extBitrateBps?: number;
    resolution?: { width: number; height: number };
    aesKeyUrl?: string;
} {
    const lines = content.split(/\r?\n/);
    const segments: string[] = [];
    let firstSegmentDuration: number | null = null;
    let expectingSegmentUri = false;
    let aesKeyUrl: string | undefined;

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        if (line.startsWith('#EXT-X-KEY:')) {
            if (/METHOD=AES-128/i.test(line)) {
                const uriMatch = line.match(/URI="([^"]+)"/i);
                if (uriMatch && uriMatch[1]) {
                    const resolvedKey = resolveUrl(uriMatch[1], baseUrl);
                    if (resolvedKey && (resolvedKey.startsWith('http://') || resolvedKey.startsWith('https://'))) {
                        aesKeyUrl = resolvedKey;
                    }
                }
            }
            continue;
        }

        if (line.startsWith('#EXTINF:')) {
            expectingSegmentUri = true;
            if (firstSegmentDuration === null) {
                const durMatch = line.match(/#EXTINF:(\d+(?:\.\d+)?)/i);
                if (durMatch) {
                    const dur = parseFloat(durMatch[1]);
                    if (Number.isFinite(dur) && dur > 0) {
                        firstSegmentDuration = dur;
                    }
                }
            }
            continue;
        }

        if (line.startsWith('#')) {
            continue;
        }

        if (expectingSegmentUri) {
            const resolved = resolveUrl(line, baseUrl);
            if (resolved) {
                segments.push(resolved);
            }
            expectingSegmentUri = false;
        }
    }

    let extBitrateBps: number | undefined;
    const bitrateMatch = content.match(/#EXT-X-BITRATE:(\d+)/i);
    if (bitrateMatch) {
        extBitrateBps = parseInt(bitrateMatch[1], 10) * 1000;
    }

    let resolution: { width: number; height: number } | undefined;
    const resMatch = content.match(/RESOLUTION=(\d+)x(\d+)/i);
    if (resMatch) {
        resolution = {
            width: parseInt(resMatch[1], 10),
            height: parseInt(resMatch[2], 10),
        };
    }

    return { segments, firstSegmentDuration, extBitrateBps, resolution, aesKeyUrl };
}

/**
 * Verifica que al menos un segmento real de la Media Playlist sea descargable y multimedia válido.
 * En directo prueba primero el segmento más reciente (último) para evitar expiración de ventana,
 * y si falla intenta con un segundo candidato (primero/penúltimo).
 */
async function verifyMediaPlaylistSegments(
    content: string,
    playlistUrl: string
): Promise<{
    ok: boolean;
    error?: string;
    contentLength: number | null;
    firstSegmentDuration: number | null;
    extBitrateBps?: number;
    resolution?: { width: number; height: number };
}> {
    const parsed = parseMediaPlaylistSegments(content, playlistUrl);

    if (parsed.segments.length === 0) {
        return {
            ok: false,
            error: 'HLS playlist has no segments',
            contentLength: null,
            firstSegmentDuration: null,
        };
    }

    // Si el stream usa cifrado AES-128 por HTTP, comprobar que la clave sea accesible
    if (parsed.aesKeyUrl) {
        const keyRes = await fetchStreamSample(parsed.aesKeyUrl, 6000, 1024);
        if (!keyRes.ok) {
            return {
                ok: false,
                error: `Key ${keyRes.error || `HTTP ${keyRes.status}`}`,
                contentLength: null,
                firstSegmentDuration: parsed.firstSegmentDuration,
            };
        }
        // Una clave AES-128 válida en HLS tiene exactamente 16 bytes (128 bits)
        if (keyRes.contentType.includes('text/html') || keyRes.bytes.byteLength !== 16) {
            return {
                ok: false,
                error: `Key invalid (size ${keyRes.bytes.byteLength})`,
                contentLength: null,
                firstSegmentDuration: parsed.firstSegmentDuration,
            };
        }
    }

    // Candidatos: último segmento (más fresco en live) y primero (si es distinto)
    const candidates: string[] = [];
    const lastSeg = parsed.segments[parsed.segments.length - 1];
    candidates.push(lastSeg);
    if (parsed.segments.length > 1) {
        const firstSeg = parsed.segments[0];
        if (firstSeg !== lastSeg) {
            candidates.push(firstSeg);
        }
    }

    let lastError = 'Segment unreachable';

    for (const segUrl of candidates) {
        const segRes = await fetchStreamSample(segUrl, 7000, BINARY_SAMPLE_BYTES);
        if (!segRes.ok) {
            lastError = `Segment ${segRes.error || `HTTP ${segRes.status}`}`;
            continue;
        }

        const badReason = detectNonMediaReason(segRes.bytes, segRes.contentType, segRes.finalUrl, false);
        if (badReason) {
            lastError = `Segment invalid (${badReason})`;
            continue;
        }

        if (!looksLikeBinaryMedia(segRes.bytes)) {
            lastError = 'Segment unrecognized media format';
            continue;
        }

        return {
            ok: true,
            contentLength: segRes.contentLength,
            firstSegmentDuration: parsed.firstSegmentDuration,
            extBitrateBps: parsed.extBitrateBps,
            resolution: parsed.resolution,
        };
    }

    return {
        ok: false,
        error: lastError,
        contentLength: null,
        firstSegmentDuration: parsed.firstSegmentDuration,
    };
}

/**
 * Verificación completa de una playlist HLS (Master o Media)
 */
async function verifyHLSContent(
    content: string,
    finalUrl: string,
    originalUrl: string
): Promise<VerificationResponse> {
    const isMaster = content.includes('#EXT-X-STREAM-INF:');
    const isMedia = content.includes('#EXTINF:');

    if (isMaster) {
        const variants = parseMasterVariants(content, finalUrl);
        if (variants.length === 0) {
            return {
                status: 'failed',
                quality: 'unknown',
                error: 'Invalid HLS master playlist (no variants)',
                message: 'Invalid HLS master playlist',
            };
        }

        // Probar hasta 3 variantes únicas empezando por la de mayor calidad
        const seen = new Set<string>();
        const variantsToTry: M3U8Variant[] = [];
        for (const v of variants) {
            if (!seen.has(v.url)) {
                seen.add(v.url);
                variantsToTry.push(v);
                if (variantsToTry.length >= 3) break;
            }
        }

        let lastError = 'Variant unreachable';

        for (const variant of variantsToTry) {
            const varRes = await fetchStreamSample(variant.url, 7000, PLAYLIST_MAX_BYTES);
            if (!varRes.ok) {
                lastError = `Variant ${varRes.error || `HTTP ${varRes.status}`}`;
                continue;
            }

            if (!isHLSContent(varRes.bytes)) {
                const badReason = detectNonMediaReason(varRes.bytes, varRes.contentType, varRes.finalUrl, false);
                lastError = `Variant invalid (${badReason || 'not M3U8'})`;
                continue;
            }

            const varText = Buffer.from(varRes.bytes).toString('utf8').replace(/^\uFEFF/, '');
            if (!varText.includes('#EXTINF:')) {
                lastError = 'Variant has no media segments';
                continue;
            }

            const segCheck = await verifyMediaPlaylistSegments(varText, varRes.finalUrl);
            if (!segCheck.ok) {
                lastError = segCheck.error || 'Segment failed';
                continue;
            }

            // ¡Variante y segmento verificados con éxito!
            if (variant.height) {
                const quality = getQualityFromResolution(variant.width || 0, variant.height);
                return {
                    status: 'ok',
                    quality,
                    resolution: variant.width ? `${variant.width}x${variant.height}` : undefined,
                    codec: variant.codecs,
                    bitrate: variant.bandwidth,
                    message: `Stream online - ${quality} verified (variant + segment)`,
                };
            }

            if (variant.bandwidth) {
                const quality = getQualityFromBitrate(variant.bandwidth);
                return {
                    status: 'ok',
                    quality,
                    codec: variant.codecs,
                    bitrate: variant.bandwidth,
                    message: `Stream online - ${quality} verified from bandwidth`,
                };
            }

            const fallbackQuality = detectQualityFromURL(originalUrl) || 'unknown';
            return {
                status: 'ok',
                quality: fallbackQuality,
                codec: variant.codecs,
                message: 'Stream online - HLS variant and segment verified',
            };
        }

        return {
            status: 'failed',
            quality: 'unknown',
            error: lastError,
            message: `Stream offline (${lastError})`,
        };
    }

    if (isMedia) {
        const segCheck = await verifyMediaPlaylistSegments(content, finalUrl);
        if (!segCheck.ok) {
            return {
                status: 'failed',
                quality: 'unknown',
                error: segCheck.error || 'Segment failed',
                message: `Stream offline (${segCheck.error || 'Segment failed'})`,
            };
        }

        if (segCheck.resolution) {
            const quality = getQualityFromResolution(segCheck.resolution.width, segCheck.resolution.height);
            return {
                status: 'ok',
                quality,
                resolution: `${segCheck.resolution.width}x${segCheck.resolution.height}`,
                message: `Stream online - ${quality} from media playlist`,
            };
        }

        if (segCheck.extBitrateBps) {
            const quality = getQualityFromBitrate(segCheck.extBitrateBps);
            return {
                status: 'ok',
                quality,
                bitrate: segCheck.extBitrateBps,
                message: `Stream online - ${quality} from media playlist bitrate`,
            };
        }

        if (segCheck.contentLength && segCheck.firstSegmentDuration && segCheck.firstSegmentDuration > 0) {
            const bitrateBps = Math.round((segCheck.contentLength * 8) / segCheck.firstSegmentDuration);
            const quality = getQualityFromBitrate(bitrateBps);
            return {
                status: 'ok',
                quality,
                bitrate: bitrateBps,
                message: `Stream online - ${quality} from segment bitrate`,
            };
        }

        const urlQuality = detectQualityFromURL(originalUrl) || 'unknown';
        return {
            status: 'ok',
            quality: urlQuality,
            message: 'Stream online - HLS media playlist and segment verified',
        };
    }

    return {
        status: 'failed',
        quality: 'unknown',
        error: 'Empty or invalid HLS playlist',
        message: 'Stream offline (Empty or invalid HLS playlist)',
    };
}

/**
 * Verificación real y estricta de un canal:
 * 1) Siempre usa GET real (nunca confía en HEAD 200).
 * 2) Exige HTTP 200 o 206 y descarta respuestas vacías, HTML, JSON o texto de error.
 * 3) Si es HLS (#EXTM3U), valida master -> variante -> descarga de segmento real.
 * 4) Si la URL promete .m3u8 pero no devuelve #EXTM3U, falla (evita ParserException).
 * 5) Si es stream binario directo (ej. MPEG-TS / Xtream / MP4), verifica bytes multimedia reales.
 */
export async function verifyChannel(url: string): Promise<VerificationResponse> {
    const trimmedUrl = (url || '').trim();
    if (
        !trimmedUrl ||
        trimmedUrl === 'http://' ||
        trimmedUrl === 'https://' ||
        trimmedUrl === 'http://--' ||
        trimmedUrl === '-- Reparar Canal' ||
        trimmedUrl.startsWith('--')
    ) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: 'Invalid URL',
            message: 'Invalid URL',
        };
    }

    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: 'Unsupported protocol',
            message: 'Unsupported protocol',
        };
    }

    try {
        const parsed = new URL(trimmedUrl);
        if (!parsed.hostname || parsed.hostname === '--') {
            return {
                status: 'failed',
                quality: 'unknown',
                error: 'Invalid URL',
                message: 'Invalid URL',
            };
        }
    } catch {
        return {
            status: 'failed',
            quality: 'unknown',
            error: 'Invalid URL',
            message: 'Invalid URL',
        };
    }

    const urlLooksLikeM3U8 = /\.m3u8(?:$|[?#&])|m3u8livefile/i.test(trimmedUrl);
    const maxInitialBytes = urlLooksLikeM3U8 ? PLAYLIST_MAX_BYTES : BINARY_SAMPLE_BYTES;

    // 1. GET real a la URL del canal
    const initialRes = await fetchStreamSample(trimmedUrl, 9000, maxInitialBytes);
    if (!initialRes.ok) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: initialRes.error || `HTTP ${initialRes.status}`,
            message: `Stream offline (${initialRes.error || `HTTP ${initialRes.status}`})`,
        };
    }

    if (initialRes.bytes.byteLength === 0) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: 'Empty response body',
            message: 'Stream offline (Empty response body)',
        };
    }

    // 2. Si el contenido es HLS (#EXTM3U), verificar playlist + variante + segmento
    if (isHLSContent(initialRes.bytes)) {
        // Si no habíamos leído suficiente (URL sin .m3u8 que redirigió o devolvió una playlist grande)
        let content = Buffer.from(initialRes.bytes).toString('utf8').replace(/^\uFEFF/, '');
        if (!urlLooksLikeM3U8 && initialRes.bytes.byteLength >= BINARY_SAMPLE_BYTES) {
            const fullPlaylistRes = await fetchStreamSample(initialRes.finalUrl, 7000, PLAYLIST_MAX_BYTES);
            if (fullPlaylistRes.ok && isHLSContent(fullPlaylistRes.bytes)) {
                content = Buffer.from(fullPlaylistRes.bytes).toString('utf8').replace(/^\uFEFF/, '');
            }
        }
        return verifyHLSContent(content, initialRes.finalUrl, trimmedUrl);
    }

    // 3. Si la URL o Content-Type indicaban M3U8/HLS pero el cuerpo NO es #EXTM3U -> ParserException
    const ctLooksLikeHLS =
        initialRes.contentType.includes('mpegurl') || initialRes.contentType.includes('m3u');
    if (urlLooksLikeM3U8 || ctLooksLikeHLS) {
        const nonMediaReason = detectNonMediaReason(
            initialRes.bytes,
            initialRes.contentType,
            initialRes.finalUrl,
            false
        );
        const reason = nonMediaReason || 'Invalid M3U8 manifest (missing #EXTM3U)';
        return {
            status: 'failed',
            quality: 'unknown',
            error: reason,
            message: `Stream offline (${reason})`,
        };
    }

    // 4. Comprobar si es contenido no multimedia (HTML, JSON, XML, texto de error)
    const nonMediaReason = detectNonMediaReason(
        initialRes.bytes,
        initialRes.contentType,
        initialRes.finalUrl,
        true
    );
    if (nonMediaReason) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: nonMediaReason,
            message: `Stream offline (${nonMediaReason})`,
        };
    }

    // 5. DASH MPD válido
    const headLower = decodeTextSample(initialRes.bytes, 1024).trimStart().toLowerCase();
    if (
        (initialRes.contentType.includes('dash+xml') || initialRes.finalUrl.toLowerCase().includes('.mpd')) &&
        headLower.includes('<mpd')
    ) {
        const urlQuality = detectQualityFromURL(trimmedUrl) || 'unknown';
        return {
            status: 'ok',
            quality: urlQuality,
            message: 'Stream online - DASH manifest verified',
        };
    }

    // 6. Stream binario directo (MPEG-TS, MP4, MKV, FLV, etc.)
    if (!looksLikeBinaryMedia(initialRes.bytes)) {
        return {
            status: 'failed',
            quality: 'unknown',
            error: 'Unrecognized media format',
            message: 'Stream offline (Unrecognized media format)',
        };
    }

    const urlQuality = detectQualityFromURL(trimmedUrl) || 'unknown';
    return {
        status: 'ok',
        quality: urlQuality,
        message:
            urlQuality !== 'unknown'
                ? `Stream online - ${urlQuality} quality from URL`
                : 'Stream online - binary media verified',
    };
}

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse<VerificationResponse>
) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', ['GET']);
        return res.status(405).json({
            status: 'failed',
            quality: 'unknown',
            error: `Method ${req.method} Not Allowed`,
        });
    }

    const { url } = req.query;

    if (!url || typeof url !== 'string') {
        return res.status(400).json({
            status: 'failed',
            quality: 'unknown',
            error: 'URL parameter is required',
        });
    }

    const result = await verifyChannel(url);
    res.status(200).json(result);
}
