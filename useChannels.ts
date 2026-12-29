import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { Channel, ChannelStatus } from './index';
import { fetchM3UContentFromUrl } from './utils/m3uFetch';

function extractDropboxFileName(url: string): string | null {
    if (!url) {
        return null;
    }
    try {
        const urlObject = new URL(url);
        const pathname = urlObject.pathname;
        const parts = pathname.split('/');
        let filename = parts[parts.length - 1];
        
        // Limpiar parámetros de query si existen en el nombre
        if (filename.includes('?')) {
            filename = filename.split('?')[0];
        }
        
        // Verificar que sea un archivo válido (.m3u, .m3u8, etc.)
        if (filename && (filename.endsWith('.m3u') || filename.endsWith('.m3u8') || filename.includes('.'))) {
            return filename;
        }
        
        return null;
    } catch (error) {
        console.error('Error extracting filename from URL:', error);
        return null;
    }
}

type Status = 'ok' | 'failed';

interface VerificationResult {
    [url: string]: Status;
}

export const useChannels = (setFailedChannels: React.Dispatch<React.SetStateAction<Channel[]>>) => {
    const [channels, setChannels] = useState<Channel[]>([]);
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fileName, setFileName] = useState('my_playlist.m3u');
    const [originalFileName, setOriginalFileName] = useState<string | null>(null);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
    const [filterGroup, setFilterGroup] = useState<string>('Todos los canales');
    const [mainDomainFilter, setMainDomainFilter] = useState<string>('Todos los dominios');
    const [statusFilter, setStatusFilter] = useState<string>('Todos');
    const [audioLanguageFilter, setAudioLanguageFilter] = useState<string>('Todos los idiomas');
    const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
    const selectAllCheckboxRef = useRef<HTMLInputElement>(null);
    const tableContainerRef = useRef<HTMLDivElement>(null);
    const prevChannelsCount = useRef(channels.length);
    const [history, setHistory] = useState<Channel[][]>([]);
    const [redoHistory, setRedoHistory] = useState<Channel[][]>([]);
    const [isVerifying, setIsVerifying] = useState(false);
    const [verificationProgress, setVerificationProgress] = useState(0);

    const processM3UContent = useCallback((content: string): Promise<boolean> => {
        setIsLoading(true);
        setError(null);

        return new Promise((resolve) => {
            const worker = new Worker(new URL('./m3u-parser.worker.ts', import.meta.url), {
                type: 'module',
            });

            worker.onmessage = (event) => {
                const { type, channels: parsedChannels, message } = event.data;
                if (type === 'success') {
                    setChannels(parsedChannels);
                    setSelectedChannels([]);
                    setLastSelectedId(null);
                    setFilterGroup('Todos los canales');
                    setMainDomainFilter('Todos los dominios');
                    setStatusFilter('Todos');
                    setAudioLanguageFilter('Todos los idiomas');
                    setHistory([]);
                    setRedoHistory([]);
                    setFailedChannels([]);
                    setIsLoading(false);
                    worker.terminate();
                    resolve(true);
                } else {
                    setError(message);
                    setIsLoading(false);
                    worker.terminate();
                    resolve(false);
                }
            };

            worker.onerror = (workerError) => {
                setError(`Worker error: ${workerError.message}`);
                setIsLoading(false);
                worker.terminate();
                resolve(false);
            };

            worker.postMessage(content);
        });
    }, [setFailedChannels]);

    const loadDirectChannels = useCallback((newChannels: Channel[], listName?: string) => {
        const normalized = newChannels.map((ch, idx) => ({
            ...ch,
            order: idx + 1,
        }));
        setChannels(normalized);
        setSelectedChannels([]);
        setLastSelectedId(null);
        setFilterGroup('Todos los canales');
        setMainDomainFilter('Todos los dominios');
        setStatusFilter('Todos');
        setAudioLanguageFilter('Todos los idiomas');
        setHistory([]);
        setRedoHistory([]);
        setFailedChannels([]);
        if (listName) {
            const safeName = listName.endsWith('.m3u') || listName.endsWith('.m3u8') ? listName : `${listName}.m3u`;
            setFileName(safeName);
            setOriginalFileName(safeName);
        }
        setError(null);
        setIsLoading(false);
    }, [setFailedChannels]);

    const handleFetchUrl = useCallback(async (urlOverride?: string): Promise<boolean> => {
        const targetUrl = (urlOverride ?? url).trim();
        if (!targetUrl) {
            setError('Por favor, introduce una URL.');
            return false;
        }
        if (urlOverride !== undefined) {
            setUrl(targetUrl);
        }
        setIsLoading(true);
        setError(null);
        try {
            // Detectar si es una URL blob (generada por YouTube Live)
            if (targetUrl.startsWith('blob:')) {
                // Para URLs blob, usar el contenido guardado en localStorage
                const youtubeContent = localStorage.getItem('youtube_m3u_content');
                if (youtubeContent) {
                    setFileName('YouTube Live');
                    setOriginalFileName('YouTube Live');
                    return await processM3UContent(youtubeContent);
                } else {
                    // Si no hay contenido guardado, intentar fetch directo de la URL blob
                    const response = await fetch(targetUrl);
                    if (!response.ok) {
                        throw new Error(`Error al cargar la lista: ${response.statusText}`);
                    }
                    const text = await response.text();
                    setFileName('YouTube Live');
                    setOriginalFileName('YouTube Live');
                    return await processM3UContent(text);
                }
            }
            
            // Para URLs normales o de Dropbox, usar el descargador con soporte de API Dropbox y fallback de proxy
            const text = await fetchM3UContentFromUrl(targetUrl);
            const extractedFname = extractDropboxFileName(targetUrl);
            if (extractedFname) {
                setFileName(extractedFname);
                setOriginalFileName(extractedFname);
            }
            return await processM3UContent(text);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Ocurrió un error desconocido.');
            setIsLoading(false);
            return false;
        }
    }, [url, processM3UContent]);

    const handleFileUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>): Promise<boolean> => {
        const file = event.target.files?.[0];
        if (!file) return Promise.resolve(false);
        setIsLoading(true);
        setError(null);
        setFileName(file.name);
        setOriginalFileName(file.name);

        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const content = e.target?.result as string;
                if (content) {
                    const ok = await processM3UContent(content);
                    resolve(ok);
                } else {
                    setError('No se pudo leer el contenido del archivo.');
                    setIsLoading(false);
                    resolve(false);
                }
            };
            reader.onerror = () => {
                setError('No se pudo leer el archivo.');
                setIsLoading(false);
                resolve(false);
            };
            reader.readAsText(file);
            event.target.value = '';
        });
    }, [processM3UContent]);

    const handleAddNewChannel = () => {
        const newChannel: Channel = {
            id: `channel-${Date.now()}-${Math.random()}`,
            order: channels.length + 1,
            tvgId: '',
            tvgName: '',
            tvgLogo: '',
            groupTitle: filterGroup === 'Todos los canales' ? 'Nuevo Grupo' : filterGroup,
            name: 'Nuevo Canal',
            url: '',
            status: 'pending',
        };
        setChannels((prev) => [...prev, newChannel]);
    };

    const handleDeleteSelected = () => {
        setChannels((prev) =>
            prev.filter((c) => !selectedChannels.includes(c.id)).map((c, i) => ({ ...c, order: i + 1 }))
        );
        setSelectedChannels([]);
    };

    const generateM3UContent = useCallback(() => {
        let content = '#EXTM3U\n';
        channels.forEach((channel) => {
            let attributes = '';
            if (channel.tvgId) attributes += ` tvg-id="${channel.tvgId}"`;
            if (channel.tvgName) attributes += ` tvg-name="${channel.tvgName}"`;
            if (channel.tvgLogo) attributes += ` tvg-logo="${channel.tvgLogo}"`;
            if (channel.rating) attributes += ` rating="${channel.rating}"`;
            if (channel.groupTitle) attributes += ` group-title="${channel.groupTitle}"`;
            if (channel.director) attributes += ` tvg-director="${channel.director}"`;
            if (channel.releaseDate) attributes += ` tvg-release-date="${channel.releaseDate}"`;
            if (channel.genre) attributes += ` tvg-genre="${channel.genre}"`;
            if (channel.streamingPlatform) attributes += ` tvg-platform="${channel.streamingPlatform}"`;
            if (channel.cast) attributes += ` tvg-cast="${channel.cast}"`;
            if (channel.overview) attributes += ` tvg-overview="${channel.overview}"`;
            if (channel.duration) attributes += ` tvg-duration="${channel.duration}"`;
            if (channel.poster) attributes += ` tvg-poster="${channel.poster}"`;
            if (channel.backdrop) attributes += ` tvg-backdrop="${channel.backdrop}"`;
            if (channel.trailer) attributes += ` tvg-trailer="${channel.trailer}"`;
            if (channel.audioLanguages) attributes += ` tvg-audio="${channel.audioLanguages}"`;
            content += `#EXTINF:-1${attributes},${channel.name}\n${channel.url}\n`;
        });
        return content;
    }, [channels]);

    const handleDownload = () => {
        const content = generateM3UContent();
        const blob = new Blob([content], { type: 'application/vnd.apple.mpegurl' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName.endsWith('.m3u') || fileName.endsWith('.m3u8') ? fileName : `${fileName}.m3u`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleUpdateChannel = (channelId: string, field: keyof Channel, newValue: string) => {
        const isMultiSelect = selectedChannels.includes(channelId) && selectedChannels.length > 1;
        
        if (isMultiSelect) {
            if (field === 'groupTitle') {
                setChannels((prev) =>
                    prev.map((ch) =>
                        selectedChannels.includes(ch.id) ? { ...ch, groupTitle: newValue } : ch
                    )
                );
                // Deseleccionar todos los canales después de aplicar el cambio
                setSelectedChannels([]);
            }
        } else {
            setChannels((prev) =>
                prev.map((ch) => (ch.id === channelId ? { ...ch, [field]: newValue } : ch))
            );
        }
    };    const handleOrderChange = (channelId: string, newOrderStr: string) => {
        const newOrder = parseInt(newOrderStr, 10);
        if (isNaN(newOrder) || newOrder <= 0) return;

        let wasGroupMove = false;
        setChannels((prev) => {
            const isGroupMove = selectedChannels.includes(channelId) && selectedChannels.length > 1;
            wasGroupMove = isGroupMove;

            if (isGroupMove) {
                const selectedObjs = prev
                    .filter((c) => selectedChannels.includes(c.id))
                    .sort((a, b) => a.order - b.order);
                const unselected = prev.filter((c) => !selectedChannels.includes(c.id));
                const targetIndex = Math.max(0, Math.min(newOrder - 1, unselected.length));
                unselected.splice(targetIndex, 0, ...selectedObjs);
                return unselected.map((ch, index) => ({ ...ch, order: index + 1 }));
            } else {
                const copy = [...prev];
                const currentIndex = copy.findIndex((c) => c.id === channelId);
                if (currentIndex === -1) return prev;
                const [moved] = copy.splice(currentIndex, 1);
                const targetIndex = Math.max(0, Math.min(newOrder - 1, copy.length));
                copy.splice(targetIndex, 0, moved);
                return copy.map((ch, index) => ({ ...ch, order: index + 1 }));
            }
        });

        if (wasGroupMove) {
            setSelectedChannels([]);
        }
    };

    const handleDragStart = (event: any) => {
        setActiveId(event.active.id);
    };

    const handleDragEnd = (event: any) => {
        const { active, over } = event;
        
        if (!over) {
            setActiveId(null);
            return;
        }

        if (active.id !== over.id) {
            setChannels((items) => {
                const isMultiDrag = selectedChannels.includes(active.id) && selectedChannels.length > 1;

                if (isMultiDrag) {
                    // Mover múltiples canales seleccionados
                    const activeIndex = items.findIndex((i) => i.id === active.id);
                    const overIndex = items.findIndex((i) => i.id === over.id);
                    
                    if (activeIndex === -1 || overIndex === -1) return items;

                    // Si soltamos sobre un ítem que es parte de la selección, no hacemos nada
                    if (selectedChannels.includes(over.id)) return items;

                    const storedSelectedItems = items.filter(item => selectedChannels.includes(item.id));
                    // Mantener el orden relativo original de la selección
                    // Opcional: ordenar por su orden actual si se desea
                    // storedSelectedItems.sort((a, b) => a.order - b.order); 

                    const itemsWithoutSelection = items.filter(item => !selectedChannels.includes(item.id));
                    
                    // Encontrar el índice de destino en el array limpio
                    // El índice 'over' que nos da dnd-kit es sobre el array visual, 
                    // pero al mutar el array necesitamos el índice en 'itemsWithoutSelection'.
                    // Sin embargo, una simplificación es buscar el ítem 'over' en 'itemsWithoutSelection'
                    let targetIndex = itemsWithoutSelection.findIndex(item => item.id === over.id);
                    
                    // Si estamos arrastrando hacia abajo, el target debe ser después del ítem over
                    // Pero dnd-kit logic standard is "replace". 
                    // Mejor estrategia simple: insertar en la posición donde está el 'over' en la lista filtrada.
                    
                    // Ajuste fino: si arrastramos "hacia abajo" visualmente en relación al grupo,
                    // a veces se prefiere insertar después. 
                    // Pero keep it simple: insert before the 'over' item in the filtered list based on visualization.
                    
                    // Si el target no está en la lista sin selección (raro si ya chequeamos que over no es seleccionado)
                    if (targetIndex === -1) return items;

                     // Insertar
                     const newItems = [...itemsWithoutSelection];
                     // Decisión: Insertar ANTES o DESPUÉS. 
                     // Dnd-kit sortable standard: si vamos de arriba a abajo, insertamos después. De abajo a arriba, antes.
                     // Pero en multiselect es complejo determinar "dirección" de todo el bloque.
                     // Asumiremos inserción en la posición del target (desplaza target a la derecha/abajo).
                     
                     // Si el overIndex > activeIndex (movimiento general hacia abajo), puede que queramos insertar después.
                     // Pero activeIndex es de UN item del grupo.
                     // Simplificación: Insertar en targetIndex. 
                     // Si el usuario arrastra justo debajo, el 'over' será el siguiente item.
                     
                     // Corrección: para que se sienta natural como "Sortable":
                     // Si activeItem.order < overItem.order -> insert after overItem?
                     // Standard Finder/Explorer behavior: Drop ON moves into folder. Drop BETWEEN moves.
                     // Sortable list: Drop OVER replaces position.
                     
                     // Vamos a usar la lógica simple: insertar en la posición del overID en la lista filtrada.
                     // Si arrastramos de arriba a abajo, esto pone los elementos ENCIMA del overID.
                     // Si queremos ponerlos DEBAJO, el usuario tendría que hacer hover en el siguiente elemento.
                     const overItem = items.find(i => i.id === over.id);
                     const activeItem = items.find(i => i.id === active.id);
                     
                     // Ajuste para UX natural:
                     // Si el elemento sobre el que estamos tiene un orden mayor, insertamos DESPUÉS
                     // SOLO si targetIndex no es el final.
                     // Pero es arriesgado. Mantengamos inserción directa en índice.
                     newItems.splice(targetIndex, 0, ...storedSelectedItems);

                     return newItems.map((c, i) => ({ ...c, order: i + 1 }));

                } else {
                    // Mover un solo canal (comportamiento original)
                    const oldIndex = items.findIndex((item) => item.id === active.id);
                    const newIndex = items.findIndex((item) => item.id === over.id);
                    
                    if (oldIndex === -1 || newIndex === -1) return items;
                    
                    const reordered = arrayMove(items, oldIndex, newIndex);
                    return reordered.map((c, i) => ({ ...c, order: i + 1 }));
                }
            });
            saveStateToHistory();
        }
        setActiveId(null);
    };

    const uniqueGroups = useMemo(
        () => ['Todos los canales', ...Array.from(new Set(channels.map((c) => c.groupTitle).filter(Boolean)))],
        [channels]
    );

    const uniqueDomains = useMemo(() => {
        const domains = channels
            .map((channel) => {
                try {
                    return new URL(channel.url).hostname;
                } catch {
                    return '-- Sin dominio válido';
                }
            })
            .filter(Boolean);

        return ['Todos los dominios', ...Array.from(new Set(domains)).sort((a, b) => a.localeCompare(b))];
    }, [channels]);

    const uniqueAudioLanguages = useMemo(() => {
        const langSet = new Set<string>();
        let hasEmpty = false;
        channels.forEach((channel) => {
            const raw = (channel.audioLanguages || '').trim();
            if (!raw) {
                hasEmpty = true;
                return;
            }
            raw.split(',').forEach((part) => {
                const clean = part.trim();
                if (clean) langSet.add(clean);
            });
        });

        const sorted = Array.from(langSet).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
        return ['Todos los idiomas', ...sorted, ...(hasEmpty ? ['Sin idioma'] : [])];
    }, [channels]);

    // Salvaguarda: si el grupo, dominio o idioma filtrado ya no existe en la lista actual, restablecer al valor por defecto
    useEffect(() => {
        if (filterGroup !== 'Todos los canales' && !uniqueGroups.includes(filterGroup)) {
            setFilterGroup('Todos los canales');
        }
    }, [uniqueGroups, filterGroup]);

    useEffect(() => {
        if (mainDomainFilter !== 'Todos los dominios' && !uniqueDomains.includes(mainDomainFilter)) {
            setMainDomainFilter('Todos los dominios');
        }
    }, [uniqueDomains, mainDomainFilter]);

    useEffect(() => {
        if (audioLanguageFilter !== 'Todos los idiomas' && !uniqueAudioLanguages.includes(audioLanguageFilter)) {
            setAudioLanguageFilter('Todos los idiomas');
        }
    }, [uniqueAudioLanguages, audioLanguageFilter]);

    const filteredChannels = useMemo(
        () => channels.filter((channel) => {
            const matchesGroup = filterGroup === 'Todos los canales' || channel.groupTitle === filterGroup;
            if (!matchesGroup) return false;

            const matchesStatus = (() => {
                switch (statusFilter) {
                    case 'Operativos':
                        return channel.status === 'ok';
                    case 'Fallidos':
                        return channel.status === 'failed';
                    case 'Verificando':
                        return channel.status === 'verifying';
                    case 'Pendientes':
                        return !channel.status || channel.status === 'pending';
                    default:
                        return true;
                }
            })();

            if (!matchesStatus) return false;

            if (audioLanguageFilter !== 'Todos los idiomas') {
                const rawAudio = (channel.audioLanguages || '').trim();
                if (audioLanguageFilter === 'Sin idioma') {
                    if (rawAudio) return false;
                } else {
                    const tokens = rawAudio.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
                    if (!tokens.includes(audioLanguageFilter.toLowerCase())) return false;
                }
            }

            if (mainDomainFilter === 'Todos los dominios') return true;

            try {
                return new URL(channel.url).hostname === mainDomainFilter;
            } catch {
                return mainDomainFilter === '-- Sin dominio válido';
            }
        }),
        [channels, filterGroup, mainDomainFilter, statusFilter, audioLanguageFilter]
    );

    const activeChannel = useMemo(() => channels.find((c) => c.id === activeId), [activeId, channels]);

    const toggleChannelSelection = (id: string, isShiftClick: boolean, orderedIds?: string[]) => {
        // orderedIds permite usar el orden visual actual (p.ej. tras ordenar por cabecera)
        const orderReference = orderedIds || filteredChannels.map((c) => c.id);

        if (isShiftClick && lastSelectedId) {
            const lastIndex = orderReference.indexOf(lastSelectedId);
            const currentIndex = orderReference.indexOf(id);
            if (lastIndex === -1 || currentIndex === -1) return;

            const start = Math.min(lastIndex, currentIndex);
            const end = Math.max(lastIndex, currentIndex);
            const rangeIds = orderReference.slice(start, end + 1);
            // El estado del canal pulsado marca si el rango se selecciona o se deselecciona
            const shouldSelect = !selectedChannels.includes(id);
            setSelectedChannels((prev) =>
                shouldSelect
                    ? Array.from(new Set([...prev, ...rangeIds]))
                    : prev.filter((channelId) => !rangeIds.includes(channelId))
            );
        } else {
            setSelectedChannels((prev) =>
                prev.includes(id) ? prev.filter((channelId) => channelId !== id) : [...prev, id]
            );
        }
        setLastSelectedId(id);
    };

    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSelectedChannels(e.target.checked ? filteredChannels.map((c) => c.id) : []);
    };

    useEffect(() => {
        if (selectAllCheckboxRef.current) {
            selectAllCheckboxRef.current.indeterminate = 
                selectedChannels.length > 0 && selectedChannels.length < filteredChannels.length;
        }
    }, [selectedChannels, filteredChannels]);
    
    const saveStateToHistory = useCallback(() => {
        setHistory(prev => [...prev, channels]);
        setRedoHistory([]); // Limpiar redo history cuando se hace un cambio nuevo
    }, [channels]);

    const undo = () => {
        if (history.length === 0) return;
        const previousState = history[history.length - 1];
        setRedoHistory(prev => [...prev, channels]); // Guardar estado actual en redo
        setChannels(previousState);
        setHistory(prev => prev.slice(0, -1));
    };

    const redo = () => {
        if (redoHistory.length === 0) return;
        const nextState = redoHistory[redoHistory.length - 1];
        setHistory(prev => [...prev, channels]); // Guardar estado actual en undo
        setChannels(nextState);
        setRedoHistory(prev => prev.slice(0, -1));
    };

    const handleVerifyChannels = async () => {
        const channelIdsToVerify = selectedChannels.length > 0 ? selectedChannels : channels.map(c => c.id);

        setIsVerifying(true);
        setVerificationProgress(0);

        const channelsToVerify = channels.filter(c => channelIdsToVerify.includes(c.id));
        setChannels(prev => prev.map(c => channelIdsToVerify.includes(c.id) ? { ...c, status: 'verifying' } : c));

        const batchSize = 5;
        let verifiedCount = 0;
        let finalChannels: Channel[] = [];

        for (let i = 0; i < channelsToVerify.length; i += batchSize) {
            const batch = channelsToVerify.slice(i, i + batchSize);
            
            // Usar la API de Vercel para evitar problemas de CORS
            const verificationPromises = batch.map(async (channel) => {
                const trimmedUrl = (channel.url || '').trim();
                if (
                    !trimmedUrl ||
                    trimmedUrl === '-- Reparar Canal' ||
                    trimmedUrl === 'http://--' ||
                    trimmedUrl.startsWith('--') ||
                    (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://'))
                ) {
                    return {
                        id: channel.id,
                        status: 'failed' as ChannelStatus
                    };
                }
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 20000);
                    
                    const response = await fetch(`/api/verify_channel?url=${encodeURIComponent(channel.url)}`, {
                        method: 'GET',
                        headers: {
                            'Accept': 'application/json',
                        },
                        signal: controller.signal,
                    });
                    
                    clearTimeout(timeoutId);
                    
                    if (!response.ok) {
                        throw new Error(`API error: ${response.status}`);
                    }
                    
                    const data = await response.json();
                    const isOnline = data.status === 'ok';
                    
                    return {
                        id: channel.id,
                        status: isOnline ? 'ok' as ChannelStatus : 'failed' as ChannelStatus
                    };
                } catch (error) {
                    console.error(`Verification failed for ${channel.name}:`, error);
                    return {
                        id: channel.id,
                        status: 'failed' as ChannelStatus
                    };
                }
            });

            const batchResults = await Promise.all(verificationPromises);

            setChannels(prev => {
                const newChannels = prev.map(c => {
                    const result = batchResults.find(r => r.id === c.id);
                    if (result) {
                        return { ...c, status: result.status };
                    }
                    return c;
                });
                finalChannels = newChannels;
                return newChannels;
            });

            verifiedCount += batch.length;
            setVerificationProgress(Math.round((verifiedCount / channelsToVerify.length) * 100));
        }

        setIsVerifying(false);

        const failed = finalChannels.filter(c => c.status === 'failed');
        setFailedChannels(failed);
    };

    const handleDeleteFailed = () => {
        setChannels(prev => prev.filter(c => c.status !== 'failed'));
    };

    return {
        channels,
        setChannels,
        url,
        setUrl,
        isLoading,
        error,
        fileName,
        setFileName,
        originalFileName,
        activeId,
        selectedChannels,
        setSelectedChannels,
        filterGroup,
        setFilterGroup,
        mainDomainFilter,
        setMainDomainFilter,
        statusFilter,
        setStatusFilter,
        audioLanguageFilter,
        setAudioLanguageFilter,
        uniqueDomains,
        uniqueAudioLanguages,
        lastSelectedId,
        selectAllCheckboxRef,
        tableContainerRef,
        handleFetchUrl,
        handleFileUpload,
        handleAddNewChannel,
        handleDeleteSelected,
        handleDownload,
        handleUpdateChannel,
        handleOrderChange,
        handleDragStart,
        handleDragEnd,
        uniqueGroups,
        filteredChannels,
        activeChannel,
        toggleChannelSelection,
        handleSelectAll,
        saveStateToHistory,
        undo,
        redo,
        history,
        redoHistory,
        generateM3UContent,
        processM3UContent,
        loadDirectChannels,
        handleVerifyChannels,
        handleDeleteFailed,
        isVerifying,
        verificationProgress,
    };
};