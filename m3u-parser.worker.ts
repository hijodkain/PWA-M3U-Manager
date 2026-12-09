// Define the Channel type within the worker's scope
export interface Channel {
    id: string;
    order: number;
    tvgId: string;
    tvgName: string;
    tvgLogo: string;
    rating?: string;
    groupTitle: string;
    name: string;
    url: string;
    status?: 'pending' | 'ok' | 'failed' | 'verifying';
    director?: string;
    releaseDate?: string;
    genre?: string;
    streamingPlatform?: string;
    cast?: string;
    overview?: string;
    duration?: string;
    poster?: string;
    backdrop?: string;
    trailer?: string;
    audioLanguages?: string;
}

const parseM3U = (content: string): Channel[] => {
    const lines = content.split('\n');
    
    // Buscar si hay alguna línea non-vacía que sea un indicador de lista
    const firstNonEmpty = lines.find(l => l.trim().length > 0)?.trim() || '';
    if (!firstNonEmpty.startsWith('#EXTM3U') && !firstNonEmpty.startsWith('#EXTINF')) {
        throw new Error('Archivo no válido. Debe contener un formato M3U (#EXTM3U o #EXTINF).');
    }

    const parsedChannels: Channel[] = [];
    let order = 1;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('#EXTINF:')) {
            const info = line.substring(8);

            let url = '';
            for (let j = i + 1; j < lines.length; j++) {
                const nextLine = lines[j].trim();
                if (nextLine && !nextLine.startsWith('#')) {
                    url = nextLine;
                    i = j; // Skip the lines we've already processed
                    break;
                }
            }

            if (!url) continue; // Skip if no URL was found for this EXTINF

            const tvgId = info.match(/tvg-id="([^"]*)"/)?.["1"] || '';
            const tvgName = info.match(/tvg-name="([^"]*)"/)?.["1"] || '';
            const tvgLogo = info.match(/tvg-logo="([^"]*)"/)?.["1"] || '';
            const rating = info.match(/rating="([^"]*)"/)?.["1"] || '';
            const groupTitle = info.match(/group-title="([^"]*)"/)?.["1"] || '';
            const director = info.match(/tvg-director="([^"]*)"/)?.["1"] || '';
            const releaseDate = info.match(/tvg-release-date="([^"]*)"/)?.["1"] || '';
            const genre = info.match(/tvg-genre="([^"]*)"/)?.["1"] || '';
            const streamingPlatform = info.match(/tvg-platform="([^"]*)"/)?.["1"] || '';
            const cast = info.match(/tvg-cast="([^"]*)"/)?.["1"] || '';
            const overview = info.match(/tvg-overview="([^"]*)"/)?.["1"] || '';
            const duration = info.match(/tvg-duration="([^"]*)"/)?.["1"] || '';
            const poster = info.match(/tvg-poster="([^"]*)"/)?.["1"] || '';
            const backdrop = info.match(/tvg-backdrop="([^"]*)"/)?.["1"] || '';
            const trailer = info.match(/tvg-trailer="([^"]*)"/)?.["1"] || info.match(/trailer="([^"]*)"/)?.["1"] || '';
            const audioLanguages = info.match(/tvg-audio="([^"]*)"/)?.["1"] || '';
            const name = info.split(',').pop()?.trim() || '';
            
            if (name) {
                parsedChannels.push({
                    id: `channel-${Date.now()}-${Math.random()}`,
                    order: order++,
                    tvgId,
                    tvgName,
                    tvgLogo,
                    rating: rating || undefined,
                    groupTitle,
                    name,
                    url,
                    status: 'pending',
                    director: director || undefined,
                    releaseDate: releaseDate || undefined,
                    genre: genre || undefined,
                    streamingPlatform: streamingPlatform || undefined,
                    cast: cast || undefined,
                    overview: overview || undefined,
                    duration: duration || undefined,
                    poster: poster || undefined,
                    backdrop: backdrop || undefined,
                    trailer: trailer || undefined,
                    audioLanguages: audioLanguages || undefined,
                });
            }
        }
    }
    return parsedChannels;
};

self.onmessage = (event: MessageEvent<string>) => {
    try {
        const channels = parseM3U(event.data);
        self.postMessage({ type: 'success', channels });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown worker error';
        self.postMessage({ type: 'error', message });
    }
};

export {};
