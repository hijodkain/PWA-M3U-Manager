import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Channel, AttributeKey, QualityLevel, ChannelStatus } from './index';
import { useSmartSearch, SearchMatch } from './useSmartSearch';
import { trackVercelCall } from './utils/usageTracking';
import { fetchM3UContentFromUrl } from './utils/m3uFetch';

interface ChannelVerificationInfo {
    status: ChannelStatus;
    quality: QualityLevel;
    resolution?: string;
    warning?: 'segments-blocked';
    error?: string;
}

interface VerificationProgress {
    total: number;
    completed: number;
    isRunning: boolean;
}

export const useReparacion = (
    mainChannels: Channel[],
    setMainChannels: React.Dispatch<React.SetStateAction<Channel[]>>,
    saveStateToHistory: () => void,
    settingsHook: { channelPrefixes: string[], channelSuffixes: string[] }
) => {
    const [reparacionChannels, setReparacionChannels] = useState<Channel[]>([]);
    const [reparacionListName, setReparacionListName] = useState<string>('');
    const [selectedReparacionChannels, setSelectedReparacionChannels] = useState<Set<string>>(new Set());
    const [attributesToCopy, setAttributesToCopy] = useState<Set<AttributeKey>>(new Set<AttributeKey>(['url']));
    const [destinationChannelId, setDestinationChannelId] = useState<string | null>(null);
    const [verificationInfo, setVerificationInfo] = useState<Record<string, ChannelVerificationInfo>>({});
    const [verificationProgress, setVerificationProgress] = useState<VerificationProgress>({
        total: 0,
        completed: 0,
        isRunning: false
    });
    const [reparacionUrl, setReparacionUrl] = useState('');
    const [isCurationLoading, setIsCurationLoading] = useState(false);
    const [curationError, setCurationError] = useState<string | null>(null);
    const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);
    
    // Ref para controlar la cancelación
    const verificationCancelRef = useRef(false);
    
    // Configuración de límites
    const MAX_CONCURRENT_VERIFICATIONS = 5;  // Máximo 5 verificaciones simultáneas
    const MAX_AWS_VERIFICATIONS = 20; // LÍMITE MÁXIMO de peticiones AWS Lambda
    const VERIFICATION_WARNING_THRESHOLD = 50; // Advertir si hay más de 50 canales (solo para verificación simple)

    const [mainListFilter, setMainListFilter] = useState('Todos los canales');
    const [mainDomainFilter, setMainDomainFilter] = useState('Todos los dominios');
    const [reparacionListFilter, setReparacionListFilter] = useState('Todos los canales');
    const [mainListSearch, setMainListSearch] = useState('');
    const [reparacionListSearch, setReparacionListSearch] = useState('');
    // Estado con debounce para no ejecutar Levenshtein en cada pulsación de tecla
    const [debouncedReparacionSearch, setDebouncedReparacionSearch] = useState('');
    const [smartSearchResults, setSmartSearchResults] = useState<SearchMatch<Channel>[]>([]);
    const [isSmartSearchEnabled, setIsSmartSearchEnabled] = useState(true);
    const [mainStatusFilter, setMainStatusFilter] = useState('Todos');

    // --- Estados de Autoasignación ---
    const [autoAssignThreshold, setAutoAssignThreshold] = useState(1.0);
    const [autoAssignManualReview, setAutoAssignManualReview] = useState(false);
    const [pendingManualReview, setPendingManualReview] = useState<Set<string>>(new Set());
    interface AutoAssignResults {
        assigned: number;
        needsReview: number;
        noMatch: number;
    }
    const [autoAssignResults, setAutoAssignResults] = useState<AutoAssignResults | null>(null);
    const [isAutoAssigning, setIsAutoAssigning] = useState(false);

    // Inicializar búsqueda inteligente
    const smartSearch = useSmartSearch({
        channelPrefixes: settingsHook.channelPrefixes,
        channelSuffixes: settingsHook.channelSuffixes
    });
    
    // Extraer funciones para evitar problemas de dependencias
    const { searchChannels, normalizeChannelName } = smartSearch;

    // Debounce de 150ms: evita ejecutar Levenshtein sobre 1500 canales en cada pulsación
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedReparacionSearch(reparacionListSearch);
        }, 150);
        return () => clearTimeout(timer);
    }, [reparacionListSearch]);

    /**
     * Comprueba si una URL es válida para verificar (descarta marcadores como "-- Reparar Canal")
     */
    const getInvalidUrlReason = (rawUrl: string): string | null => {
        const trimmed = (rawUrl || '').trim();
        if (!trimmed) return 'URL vacía';
        if (trimmed === '-- Reparar Canal' || trimmed === 'http://--' || /^--/.test(trimmed)) {
            return 'Canal marcado para reparar (sin URL)';
        }
        if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
            return 'URL no válida (debe empezar por http:// o https://)';
        }
        try {
            const parsed = new URL(trimmed);
            if (!parsed.hostname || parsed.hostname === '--') {
                return 'URL no válida';
            }
        } catch {
            return 'URL mal formada';
        }
        return null;
    };

    /**
     * Verificación SIMPLE (AWS Lambda) - Solo comprueba si el canal está online
     * Usado para lista PRINCIPAL de canales en Reparación
     * Usa AWS Lambda para evitar bloqueo de IP local
     */
    const verifyChannelSimple = async (channelId: string, url: string) => {
        const invalidReason = getInvalidUrlReason(url);
        if (invalidReason) {
            setVerificationInfo(prev => ({
                ...prev,
                [channelId]: { status: 'failed', quality: 'unknown', error: invalidReason }
            }));
            setReparacionChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed', quality: undefined, resolution: undefined } : ch))
            );
            setMainChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed', quality: undefined, resolution: undefined } : ch))
            );
            return;
        }

        setVerificationInfo(prev => ({ 
            ...prev, 
            [channelId]: { status: 'verifying', quality: 'unknown' }
        }));
        
        try {
            // Usar la API de Vercel (/api/verify_channel) - verificación local mejorada
            // Ya no usa AWS Lambda - toda la verificación se hace en Vercel
            const apiUrl = `/api/verify_channel?url=${encodeURIComponent(url)}`;
            console.log('Verifying (Vercel API):', url);

            // Timeout de 20 segundos para dar tiempo al servidor
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 20000);
            
            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                },
                signal: controller.signal,
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                console.error('Verification HTTP error:', response.status, response.statusText);
                throw new Error(`Verification error: ${response.status}`);
            }
            
            const data = await response.json();
            console.log('Verification response:', data);
            
            // Contar petición a Vercel
            trackVercelCall();

            const isOnline = data.status === 'ok';
            const errorMsg = !isOnline ? (data.error || data.message || 'Stream offline') : undefined;
            
            setVerificationInfo(prev => ({ 
                ...prev, 
                [channelId]: {
                    status: isOnline ? 'ok' : 'failed',
                    quality: isOnline ? (data.quality || 'unknown') : 'unknown',
                    resolution: isOnline ? data.resolution : undefined,
                    error: errorMsg,
                }
            }));

            // Actualizar estado del canal
            const newStatus: ChannelStatus = isOnline ? 'ok' : 'failed';
            setReparacionChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? { ...ch, status: newStatus, quality: isOnline ? data.quality : undefined, resolution: isOnline ? data.resolution : undefined }
                        : ch
                )
            );
            setMainChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? { ...ch, status: newStatus, quality: isOnline ? data.quality : undefined, resolution: isOnline ? data.resolution : undefined }
                        : ch
                )
            );
        } catch (error: any) {
            console.error('Simple verification failed', error);
            const errorMsg = error?.name === 'AbortError' ? 'Timeout' : (error?.message || 'Verification failed');
            setVerificationInfo(prev => ({ 
                ...prev, 
                [channelId]: { status: 'failed', quality: 'unknown', error: errorMsg }
            }));
            
            // Marcar como failed
            setReparacionChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? { ...ch, status: 'failed' }
                        : ch
                )
            );
            setMainChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? { ...ch, status: 'failed' }
                        : ch
                )
            );
        }
    };

    /**
     * Verificación COMPLETA (AWS Lambda) - Detecta calidad con FFprobe
     * Usado para lista de REEMPLAZO de canales en Reparación
     * Consume peticiones AWS Lambda con análisis de calidad
     */
    const verifyChannel = async (channelId: string, url: string) => {
        const invalidReason = getInvalidUrlReason(url);
        if (invalidReason) {
            setVerificationInfo(prev => ({
                ...prev,
                [channelId]: { status: 'failed', quality: 'unknown', error: invalidReason }
            }));
            setReparacionChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed', quality: undefined, resolution: undefined } : ch))
            );
            setMainChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed', quality: undefined, resolution: undefined } : ch))
            );
            return;
        }

        setVerificationInfo(prev => ({ 
            ...prev, 
            [channelId]: { status: 'verifying', quality: 'unknown' }
        }));
        
        try {
            const apiUrl = `/api/verify_channel?url=${encodeURIComponent(url)}`;
            console.log('Verifying (Vercel API):', url);
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 35000);
            
            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                },
                signal: controller.signal,
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                console.error('Verification HTTP error:', response.status, response.statusText);
                throw new Error(`Verification error: ${response.status}`);
            }
            const data = await response.json();
            console.log('Verification quality response:', data);

            // Contar petición a Vercel
            trackVercelCall();

            const finalStatus: ChannelStatus = data.status === 'ok' ? 'ok' : 'failed';
            const errorMsg = finalStatus === 'failed' ? (data.error || data.message || 'Stream offline') : undefined;

            setVerificationInfo(prev => ({ 
                ...prev, 
                [channelId]: {
                    status: finalStatus,
                    quality: finalStatus === 'ok' ? (data.quality || 'unknown') : 'unknown',
                    resolution: finalStatus === 'ok' ? data.resolution : undefined,
                    warning: finalStatus === 'ok' ? data.warning : undefined,
                    error: errorMsg,
                }
            }));

            setReparacionChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? {
                            ...ch,
                            quality: finalStatus === 'ok' ? data.quality : undefined,
                            resolution: finalStatus === 'ok' ? data.resolution : undefined,
                            status: finalStatus,
                        }
                        : ch
                )
            );
            setMainChannels(prevChannels => 
                prevChannels.map(ch => 
                    ch.id === channelId 
                        ? {
                            ...ch,
                            quality: finalStatus === 'ok' ? data.quality : undefined,
                            resolution: finalStatus === 'ok' ? data.resolution : undefined,
                            status: finalStatus,
                        }
                        : ch
                )
            );
        } catch (error: any) {
            console.error('Verification failed', error);
            const errorMsg = error?.name === 'AbortError' ? 'Timeout' : (error?.message || 'Verification failed');
            setVerificationInfo(prev => ({ 
                ...prev, 
                [channelId]: { status: 'failed', quality: 'unknown', error: errorMsg }
            }));
            setReparacionChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed' } : ch))
            );
            setMainChannels(prevChannels =>
                prevChannels.map(ch => (ch.id === channelId ? { ...ch, status: 'failed' } : ch))
            );
        }
    };

    /**
     * Verifica una lista de canales con control de concurrencia (máx. 5 a la vez)
     * Usado por la verificación rápida de grupo para no saturar peticiones simultáneas
     */
    const verifyChannelsQuick = async (channels: Channel[]) => {
        if (channels.length === 0) return;

        // Marcar todos como 'verifying' inmediatamente para feedback visual claro
        setVerificationInfo(prev => {
            const next = { ...prev };
            for (const ch of channels) {
                next[ch.id] = { status: 'verifying', quality: 'unknown' };
            }
            return next;
        });

        const queue = [...channels];
        const workers: Promise<void>[] = [];
        const concurrency = Math.min(MAX_CONCURRENT_VERIFICATIONS, queue.length);

        const processNext = async (): Promise<void> => {
            while (queue.length > 0) {
                const channel = queue.shift();
                if (!channel) break;
                await verifyChannel(channel.id, channel.url);
            }
        };

        for (let i = 0; i < concurrency; i++) {
            workers.push(processNext());
        }

        await Promise.all(workers);
    };
    
    /**
     * Verifica canales con control de concurrencia y progreso
     * VERSIÓN SIMPLE (local, solo online/offline)
     */
    const verifyChannelsSimpleWithLimit = async (channels: Channel[]) => {
        if (channels.length === 0) return;
        
        // Resetear estado de cancelación
        verificationCancelRef.current = false;
        
        // Inicializar progreso
        setVerificationProgress({
            total: channels.length,
            completed: 0,
            isRunning: true
        });
        
        let completed = 0;
        const queue = [...channels];
        const processing: Promise<void>[] = [];
        
        // Función para procesar un canal
        const processNext = async (): Promise<void> => {
            while (queue.length > 0 && !verificationCancelRef.current) {
                const channel = queue.shift();
                if (!channel) break;
                
                await verifyChannelSimple(channel.id, channel.url);
                
                completed++;
                setVerificationProgress(prev => ({
                    ...prev,
                    completed
                }));
            }
        };
        
        // Iniciar workers concurrentes
        for (let i = 0; i < MAX_CONCURRENT_VERIFICATIONS; i++) {
            processing.push(processNext());
        }
        
        // Esperar a que terminen todos
        await Promise.all(processing);
        
        // Finalizar
        setVerificationProgress(prev => ({
            ...prev,
            isRunning: false
        }));
        
        if (verificationCancelRef.current) {
            alert(`✋ Verificación cancelada. Se verificaron ${completed} de ${channels.length} canales.`);
        } else {
            alert(`✅ Verificación completada: ${completed} canales verificados.`);
        }
    };
    
    /**
     * Verifica canales con control de concurrencia y progreso
     * VERSIÓN COMPLETA (AWS Lambda con detección de calidad)
     * LÍMITE: Máximo 20 canales para evitar exceso de peticiones AWS
     */
    const verifyChannelsWithLimit = async (channels: Channel[]) => {
        if (channels.length === 0) return;
        
        // LÍMITE ESTRICTO: Máximo 20 canales
        let channelsToProcess = channels;
        if (channels.length > MAX_AWS_VERIFICATIONS) {
            const confirmed = window.confirm(
                `⚠️ Has seleccionado ${channels.length} canales.\n\n` +
                `Para evitar consumo excesivo de AWS Lambda,\n` +
                `solo se verificarán los primeros ${MAX_AWS_VERIFICATIONS} canales.\n\n` +
                `Los canales excedentes serán deseleccionados.\n\n` +
                `¿Deseas continuar?`
            );
            if (!confirmed) return;
            
            // Tomar solo los primeros 20
            channelsToProcess = channels.slice(0, MAX_AWS_VERIFICATIONS);
            
            // Deseleccionar los canales que exceden el límite
            const channelIdsToKeep = new Set(channelsToProcess.map(ch => ch.id));
            setSelectedReparacionChannels(prev => {
                const newSelected = new Set<string>();
                prev.forEach(id => {
                    if (channelIdsToKeep.has(id)) {
                        newSelected.add(id);
                    }
                });
                return newSelected;
            });
            
            alert(`✅ Se procesarán ${MAX_AWS_VERIFICATIONS} canales. Los demás han sido deseleccionados.`);
        }
        
        // Resetear estado de cancelación
        verificationCancelRef.current = false;
        
        // Inicializar progreso
        setVerificationProgress({
            total: channelsToProcess.length,
            completed: 0,
            isRunning: true
        });
        
        let completed = 0;
        const queue = [...channelsToProcess];
        const processing: Promise<void>[] = [];
        
        // Función para procesar un canal
        const processNext = async (): Promise<void> => {
            while (queue.length > 0 && !verificationCancelRef.current) {
                const channel = queue.shift();
                if (!channel) break;
                
                await verifyChannel(channel.id, channel.url);
                
                completed++;
                setVerificationProgress(prev => ({
                    ...prev,
                    completed
                }));
            }
        };
        
        // Iniciar workers concurrentes
        for (let i = 0; i < MAX_CONCURRENT_VERIFICATIONS; i++) {
            processing.push(processNext());
        }
        
        // Esperar a que terminen todos
        await Promise.all(processing);
        
        // Finalizar
        setVerificationProgress(prev => ({
            ...prev,
            isRunning: false
        }));
        
        if (verificationCancelRef.current) {
            alert(`✋ Verificación cancelada. Se verificaron ${completed} de ${channelsToProcess.length} canales.`);
        } else {
            alert(`✅ Verificación completada: ${completed} canales verificados con AWS Lambda.`);
        }
    };
    
    const cancelVerification = () => {
        verificationCancelRef.current = true;
    };

    /**
     * Verifica todos los canales de un grupo (Lista Principal en Reparación)
     * USA VERIFICACIÓN SIMPLE (solo online/offline, sin AWS Lambda)
     */
    const verifyAllChannelsInGroup = () => {
        const channelsToVerify = mainChannels.filter(channel =>
            mainListFilter === 'Todos los canales' || channel.groupTitle === mainListFilter
        );
        verifyChannelsSimpleWithLimit(channelsToVerify);
    };

    /**
     * Verifica los canales seleccionados (Lista de Recambios)
     * USA VERIFICACIÓN COMPLETA (AWS Lambda con detección de calidad)
     */
    const verifySelectedReparacionChannels = () => {
        const channelsToVerify = reparacionChannels.filter(channel =>
            selectedReparacionChannels.has(channel.id)
        );
        verifyChannelsWithLimit(channelsToVerify);
    };

    const processCurationM3U = useCallback((content: string): Promise<boolean> => {
        setIsCurationLoading(true);
        setCurationError(null);

        return new Promise((resolve) => {
            const worker = new Worker(new URL('./m3u-parser.worker.ts', import.meta.url), {
                type: 'module',
            });

            worker.onmessage = (event) => {
                const { type, channels, message } = event.data;
                if (type === 'success') {
                    setReparacionChannels(channels);
                    setReparacionListFilter('Todos los canales');
                    setReparacionListSearch('');
                    setDebouncedReparacionSearch('');
                    setSelectedReparacionChannels(new Set());
                    setLastSelectedIndex(null);
                    setSmartSearchResults([]);
                    setIsCurationLoading(false);
                    worker.terminate();
                    resolve(true);
                } else {
                    setCurationError(message);
                    setIsCurationLoading(false);
                    worker.terminate();
                    resolve(false);
                }
            };

            worker.onerror = (error) => {
                setCurationError(`Worker error: ${error.message}`);
                setIsCurationLoading(false);
                worker.terminate();
                resolve(false);
            };

            worker.postMessage(content);
        });
    }, []);

    const handleReparacionUrlLoad = useCallback(async (urlOverride?: string): Promise<boolean> => {
        const urlToLoad = (urlOverride || reparacionUrl).trim();
        if (!urlToLoad) return false;
        setIsCurationLoading(true);
        setCurationError(null);
        try {
            // Detectar si es una URL blob (generada por YouTube Live)
            if (urlToLoad.startsWith('blob:')) {
                // Para URLs blob, usar el contenido guardado en localStorage
                const youtubeContent = localStorage.getItem('youtube_m3u_content');
                if (youtubeContent) {
                    return await processCurationM3U(youtubeContent);
                } else {
                    // Si no hay contenido guardado, intentar fetch directo de la URL blob
                    const response = await fetch(urlToLoad);
                    if (!response.ok) {
                        throw new Error(`Error al cargar la lista: ${response.statusText}`);
                    }
                    const text = await response.text();
                    return await processCurationM3U(text);
                }
            }
            
            // Para URLs normales o de Dropbox, usar el descargador con soporte de API Dropbox y fallback de proxy
            const text = await fetchM3UContentFromUrl(urlToLoad);
            return await processCurationM3U(text);
        } catch (error) {
            console.error('Failed to load from URL', error);
            setCurationError(error instanceof Error ? error.message : 'Ocurrió un error desconocido.');
            setIsCurationLoading(false);
            return false;
        }
    }, [reparacionUrl, processCurationM3U]);

    const executeBulkAction = (actionType: string, filteredChannels: Channel[]) => {
        saveStateToHistory();
        const newInfo = { ...verificationInfo };
        let channelsToDelete = new Set<string>();

        if (actionType === 'eliminar') {
            channelsToDelete = new Set(filteredChannels.map(c => c.id));
            if (!confirm(`Se van a eliminar ${channelsToDelete.size} canales. ¿Deseas continuar?`)) {
                return;
            }
        }

        setMainChannels(prev => {
            if (actionType === 'eliminar') {
                return prev.filter(c => !channelsToDelete.has(c.id));
            }

            return prev.map(channel => {
                // Solo aplicar a los canales que están en la vista filtrada
                const isFiltered = filteredChannels.some(fc => fc.id === channel.id);
                if (!isFiltered) return channel;

                const info = verificationInfo[channel.id];

                if (actionType === 'offline_repair' && info?.status === 'failed') {
                    newInfo[channel.id] = { status: 'pending', quality: 'unknown' };
                    return { ...channel, url: '-- Reparar Canal', status: 'pending', quality: 'unknown' };
                }

                if (actionType === 'res_desconocida_repair' && info?.status === 'ok' && (!info.quality || info.quality === 'unknown')) {
                    newInfo[channel.id] = { status: 'pending', quality: 'unknown' };
                    return { ...channel, url: '-- Reparar Canal', status: 'pending', quality: 'unknown' };
                }

                return channel;
            });
        });

        if (actionType !== 'eliminar') {
            setVerificationInfo(newInfo);
        }
    };

    const failedChannelsByGroup = useMemo(() => {
        return mainChannels.reduce((acc, channel) => {
            if (verificationInfo[channel.id]?.status === 'failed') {
                const group = channel.groupTitle || 'Sin Grupo';
                acc[group] = (acc[group] || 0) + 1;
            }
            return acc;
        }, {} as Record<string, number>);
    }, [mainChannels, verificationInfo]);


    const handleReparacionFileUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>): Promise<boolean> => {
        const file = event.target.files?.[0];
        if (!file) return Promise.resolve(false);
        setIsCurationLoading(true);
        setCurationError(null);

        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const content = e.target?.result as string;
                if (content) {
                    const ok = await processCurationM3U(content);
                    resolve(ok);
                } else {
                    setCurationError('No se pudo leer el contenido del archivo.');
                    setIsCurationLoading(false);
                    resolve(false);
                }
            };
            reader.onerror = () => {
                setCurationError('No se pudo leer el archivo.');
                setIsCurationLoading(false);
                resolve(false);
            };
            reader.readAsText(file);
            event.target.value = '';
        });
    }, [processCurationM3U]);

    const clearReparacionList = useCallback(() => {
        setReparacionListName('');
        setReparacionUrl('');
        setReparacionChannels([]);
        setReparacionListFilter('Todos los canales');
        setReparacionListSearch('');
        setDebouncedReparacionSearch('');
        setSelectedReparacionChannels(new Set());
        setLastSelectedIndex(null);
        setSmartSearchResults([]);
        setCurationError(null);
    }, []);

    const toggleAttributeToCopy = (attribute: AttributeKey) => {
        setAttributesToCopy(prev => {
            const newSet = new Set(prev);
            if (newSet.has(attribute)) {
                newSet.delete(attribute);
            } else {
                newSet.add(attribute);
            }
            return newSet;
        });
    };

    const handleSourceChannelClick = (sourceChannel: Channel) => {
        if (!destinationChannelId || attributesToCopy.size === 0) return;
        saveStateToHistory();
        setMainChannels(prev =>
            prev.map(channel => {
                if (channel.id === destinationChannelId) {
                    const updatedChannel = { ...channel };
                    attributesToCopy.forEach(attr => {
                        (updatedChannel[attr] as any) = sourceChannel[attr];
                    });
                    return updatedChannel;
                }
                return channel;
            })
        );

        if (attributesToCopy.has('url')) {
            verifyChannel(destinationChannelId, sourceChannel.url);
        }
    };

    const mainListUniqueGroups = useMemo(
        () => ['Todos los canales', ...Array.from(new Set(mainChannels.map((c) => c.groupTitle).filter(Boolean)))],
        [mainChannels]
    );

    const mainListUniqueDomains = useMemo(() => {
        const domains = new Set<string>();
        mainChannels.forEach(c => {
            if (c.url) {
                if (c.url === '-- Reparar Canal') {
                    domains.add('-- Reparar Canal');
                } else {
                    try {
                        const url = new URL(c.url);
                        domains.add(url.hostname);
                    } catch (e) {
                        // Invalid URL, ignore
                    }
                }
            }
        });
        return ['Todos los dominios', ...Array.from(domains)];
    }, [mainChannels]);

    const reparacionListUniqueGroups = useMemo(
        () => ['Todos los canales', ...Array.from(new Set(reparacionChannels.map((c) => c.groupTitle).filter(Boolean)))],
        [reparacionChannels]
    );

    // Salvaguarda: restablecer filtros si el grupo o dominio ya no existen en la lista actual
    useEffect(() => {
        if (mainListFilter !== 'Todos los canales' && !mainListUniqueGroups.includes(mainListFilter)) {
            setMainListFilter('Todos los canales');
        }
    }, [mainListUniqueGroups, mainListFilter]);

    useEffect(() => {
        if (mainDomainFilter !== 'Todos los dominios' && !mainListUniqueDomains.includes(mainDomainFilter)) {
            setMainDomainFilter('Todos los dominios');
        }
    }, [mainListUniqueDomains, mainDomainFilter]);

    useEffect(() => {
        if (reparacionListFilter !== 'Todos los canales' && !reparacionListUniqueGroups.includes(reparacionListFilter)) {
            setReparacionListFilter('Todos los canales');
        }
    }, [reparacionListUniqueGroups, reparacionListFilter]);

    const filteredMainChannels = useMemo(() => {
        let channels = mainChannels;
        if (mainListFilter !== 'Todos los canales') {
            channels = channels.filter(c => c.groupTitle === mainListFilter);
        }
        if (mainDomainFilter !== 'Todos los dominios') {
            channels = channels.filter(c => {
                if (!c.url) return false;
                if (mainDomainFilter === '-- Reparar Canal') {
                    return c.url === '-- Reparar Canal';
                }
                try {
                    const url = new URL(c.url);
                    return url.hostname === mainDomainFilter;
                } catch (e) {
                    return false;
                }
            });
        }
        if (mainListSearch) {
            if (isSmartSearchEnabled) {
                // Usar búsqueda inteligente
                const searchResults = searchChannels(channels, mainListSearch, 0.4);
                channels = searchResults.map(result => result.item);
            } else {
                // Búsqueda tradicional exacta
                channels = channels.filter(c => c.name.toLowerCase().includes(mainListSearch.toLowerCase()));
            }
        }
        // Aplicar filtro de estado
        if (mainStatusFilter !== 'Todos') {
            channels = channels.filter(c => {
                const info = verificationInfo[c.id];
                if (mainStatusFilter === 'Rotos') {
                    return info && info.status === 'failed';
                } else if (mainStatusFilter === 'Pendientes') {
                    return !info || info.status === 'pending' || info.status === 'verifying';
                } else if (mainStatusFilter === 'ResDesconocida') {
                    return info && info.status === 'ok' && (info.quality === 'unknown' || !info.quality);
                }
                return true;
            });
        }
        return channels;
    }, [mainChannels, mainListFilter, mainDomainFilter, mainListSearch, isSmartSearchEnabled, searchChannels, mainStatusFilter, verificationInfo]);

    const filteredReparacionChannels = useMemo(() => {
        let channels = reparacionChannels;
        if (reparacionListFilter !== 'Todos los canales') {
            channels = channels.filter(c => c.groupTitle === reparacionListFilter);
        }
        if (debouncedReparacionSearch) {
            if (isSmartSearchEnabled) {
                const searchResults = searchChannels(channels, debouncedReparacionSearch, 0.4);
                return searchResults.map(result => result.item);
            } else {
                channels = channels.filter(c => c.name.toLowerCase().includes(debouncedReparacionSearch.toLowerCase()));
            }
        }
        return channels;
    }, [reparacionChannels, reparacionListFilter, debouncedReparacionSearch, isSmartSearchEnabled, searchChannels]);

    // Actualizar smartSearchResults fuera del useMemo para evitar el anti-patrón setState-durante-render
    useEffect(() => {
        if (debouncedReparacionSearch && isSmartSearchEnabled) {
            let channels = reparacionChannels;
            if (reparacionListFilter !== 'Todos los canales') {
                channels = channels.filter(c => c.groupTitle === reparacionListFilter);
            }
            const searchResults = searchChannels(channels, debouncedReparacionSearch, 0.4);
            setSmartSearchResults(searchResults);
        } else {
            setSmartSearchResults([]);
        }
    }, [reparacionChannels, reparacionListFilter, debouncedReparacionSearch, isSmartSearchEnabled, searchChannels]);

    const toggleReparacionSelection = useCallback((id: string, index: number, shiftKey: boolean, metaKey: boolean, ctrlKey: boolean) => {
        const newSelected = new Set(selectedReparacionChannels);

        if (shiftKey && lastSelectedIndex !== null) {
            const start = Math.min(lastSelectedIndex, index);
            const end = Math.max(lastSelectedIndex, index);
            for (let i = start; i <= end; i++) {
                newSelected.add(filteredReparacionChannels[i].id);
            }
        } else {
            // Comportamiento por defecto: siempre añadir/quitar sin borrar los demás
            if (newSelected.has(id)) {
                newSelected.delete(id);
            } else {
                newSelected.add(id);
            }
        }

        setSelectedReparacionChannels(newSelected);
        setLastSelectedIndex(index);
    }, [selectedReparacionChannels, lastSelectedIndex, filteredReparacionChannels]);

    // Opcional para selección en arrastre (touch o ratón)
    const selectMultipleChannels = useCallback((channelsIds: string[]) => {
        setSelectedReparacionChannels(prev => {
            const newSelected = new Set(prev);
            channelsIds.forEach(id => newSelected.add(id));
            return newSelected;
        });
    }, []);

    const toggleSelectAllReparacionGroup = () => {
        const allIdsInGroup = filteredReparacionChannels.map(c => c.id);
        const currentSelection = new Set(selectedReparacionChannels);

        const allVisibleSelected = allIdsInGroup.length > 0 && allIdsInGroup.every(id => currentSelection.has(id));

        if (allVisibleSelected) {
            allIdsInGroup.forEach(id => currentSelection.delete(id));
        } else {
            allIdsInGroup.forEach(id => currentSelection.add(id));
        }
        setSelectedReparacionChannels(new Set(currentSelection));
    };

    const handleAddSelectedFromReparacion = () => {
        if (selectedReparacionChannels.size === 0) return;
        saveStateToHistory();
        const channelsToAdd = reparacionChannels.filter(c => selectedReparacionChannels.has(c.id));
        setMainChannels(prev => [...prev, ...channelsToAdd].map((c, i) => ({ ...c, order: i + 1 })));
        setSelectedReparacionChannels(new Set());
    };

    const handleDeleteSelectedReparacionChannels = () => {
        if (selectedReparacionChannels.size === 0) return 0;

        const deletedCount = selectedReparacionChannels.size;
        setReparacionChannels(prev => prev.filter(c => !selectedReparacionChannels.has(c.id)));
        setSelectedReparacionChannels(new Set());
        setLastSelectedIndex(null);

        return deletedCount;
    };

    // Función para buscar canales similares automáticamente
    const findSimilarChannels = useCallback((channelName: string, sourceChannels: Channel[] = reparacionChannels) => {
        if (!channelName.trim()) return [];
        return searchChannels(sourceChannels, channelName, 0.5);
    }, [searchChannels, reparacionChannels]);

    // Función para alternar entre búsqueda inteligente y exacta
    const toggleSmartSearch = useCallback(() => {
        setIsSmartSearchEnabled(prev => !prev);
        // Limpiar resultados cuando cambiamos de modo
        setSmartSearchResults([]);
    }, []);

    // Función para alternar filtro de no verificados


    // Función para obtener el score de similitud de un canal
    const getChannelSimilarityScore = useCallback((channelId: string): number => {
        const result = smartSearchResults.find(result => result.item.id === channelId);
        return result ? result.score : 0;
    }, [smartSearchResults]);

    /**
     * Autoasigna URLs desde la lista reparadora a los canales rotos/pendientes del grupo visible.
     * Usa el sistema de búsqueda inteligente con el umbral definido por el usuario.
     * Si autoAssignManualReview está activo, los que no alcanzan el umbral se añaden a pendingManualReview.
     * @param visibleChannels - canales actualmente visibles en la lista principal (ya filtrados por grupo)
     */
    const handleAutoAssign = useCallback(async (visibleChannels: Channel[]) => {
        if (reparacionChannels.length === 0) return;
        if (isAutoAssigning) return;

        // Canales objetivo: solo rotos (failed) o pendientes de reparar
        const targetChannels = visibleChannels.filter(ch =>
            ch.status === 'failed' || ch.url === '-- Reparar Canal'
        );

        if (targetChannels.length === 0) {
            alert('No hay canales rotos o pendientes en el grupo visible. Verifica el estado de los canales o cambia el filtro de grupo.');
            return;
        }

        saveStateToHistory();
        setIsAutoAssigning(true);

        let assigned = 0;
        let needsReview = 0;
        let noMatch = 0;
        const newPendingReview = new Set<string>();

        // Mapa de actualizaciones para aplicar en un solo setMainChannels
        const channelUpdates = new Map<string, Partial<Channel>>();

        for (const targetChannel of targetChannels) {
            // Buscar en reparacionChannels con el umbral de similitud
            const matches = searchChannels(reparacionChannels, targetChannel.name, autoAssignThreshold);

            if (matches.length > 0) {
                // Ordenar por score desc y tomar el mejor
                const sortedMatches = [...matches].sort((a, b) => b.score - a.score);
                const bestMatch = sortedMatches[0];

                if (bestMatch.score >= autoAssignThreshold) {
                    // Aplicar los atributos marcados en attributesToCopy
                    const updates: Partial<Channel> = {};
                    attributesToCopy.forEach(attr => {
                        (updates[attr] as Channel[typeof attr]) = bestMatch.item[attr];
                    });
                    channelUpdates.set(targetChannel.id, updates);
                    assigned++;
                } else {
                    // Score insuficiente
                    if (autoAssignManualReview) {
                        newPendingReview.add(targetChannel.id);
                        needsReview++;
                    } else {
                        noMatch++;
                    }
                }
            } else {
                // Sin coincidencias
                if (autoAssignManualReview) {
                    newPendingReview.add(targetChannel.id);
                    needsReview++;
                } else {
                    noMatch++;
                }
            }
        }

        // Aplicar todas las actualizaciones en un solo setMainChannels
        if (channelUpdates.size > 0) {
            setMainChannels(prev =>
                prev.map(ch => {
                    const updates = channelUpdates.get(ch.id);
                    if (updates) {
                        return { ...ch, ...updates };
                    }
                    return ch;
                })
            );
        }

        // Actualizar revisión manual
        setPendingManualReview(newPendingReview);
        setAutoAssignResults({ assigned, needsReview, noMatch });
        setIsAutoAssigning(false);

        // Resumen de la operación
        const parts: string[] = [];
        if (assigned > 0) parts.push(`✅ ${assigned} canal${assigned > 1 ? 'es' : ''} asignado${assigned > 1 ? 's' : ''} automáticamente`);
        if (needsReview > 0) parts.push(`🔶 ${needsReview} canal${needsReview > 1 ? 'es' : ''} pendiente${needsReview > 1 ? 's' : ''} de revisión manual`);
        if (noMatch > 0) parts.push(`❌ ${noMatch} canal${noMatch > 1 ? 'es' : ''} sin coincidencia en la lista reparadora`);

        if (parts.length > 0) {
            alert(parts.join('\n'));
        }
    }, [reparacionChannels, searchChannels, autoAssignThreshold, autoAssignManualReview, attributesToCopy, isAutoAssigning, saveStateToHistory, setMainChannels]);

    /**
     * Limpia el estado de revisión manual y los resultados de la última autoasignación
     */
    const clearManualReview = useCallback(() => {
        setPendingManualReview(new Set());
        setAutoAssignResults(null);
    }, []);

    // Elimina todos los canales cuyo groupTitle esté en el conjunto de grupos indicado
    const deleteChannelsBySelectedGroups = useCallback((groups: Set<string>) => {
        setReparacionChannels(prev => prev.filter(c => !groups.has(c.groupTitle)));
    }, []);

    return {
        selectedReparacionChannels,
        attributesToCopy,
        destinationChannelId,
        setDestinationChannelId,
        mainListFilter,
        setMainListFilter,
        mainDomainFilter,
        setMainDomainFilter,
        reparacionListFilter,
        setReparacionListFilter,
        deleteChannelsBySelectedGroups,
        clearReparacionList,
        handleReparacionFileUpload,
        processCurationM3U,
        toggleAttributeToCopy,
        handleSourceChannelClick,
        mainListUniqueGroups,
        mainListUniqueDomains,
        reparacionListUniqueGroups,
        filteredMainChannels,
        filteredReparacionChannels,
        toggleReparacionSelection,
        selectMultipleChannels,
        toggleSelectAllReparacionGroup,
        verifySelectedReparacionChannels,
        handleAddSelectedFromReparacion,
        mainListSearch,
        setMainListSearch,
        reparacionListSearch,
        setReparacionListSearch,
        reparacionChannels,
        setReparacionChannels,
        verificationInfo,
        verificationProgress,
        cancelVerification,
        verifyChannel,
        verifyChannelSimple,
        verifyChannelsQuick,
        executeBulkAction,
        failedChannelsByGroup,
        reparacionUrl,
        setReparacionUrl,
        reparacionListName,
        setReparacionListName,
        handleReparacionUrlLoad,
        isCurationLoading,
        curationError,
        verifyAllChannelsInGroup,
        // Nuevas funciones de búsqueda inteligente
        smartSearchResults,
        isSmartSearchEnabled,
        toggleSmartSearch,
        findSimilarChannels,
        getChannelSimilarityScore,
        smartSearch,
        mainStatusFilter,
        setMainStatusFilter,
        handleDeleteSelectedReparacionChannels,
        // Autoasignación
        autoAssignThreshold,
        setAutoAssignThreshold,
        autoAssignManualReview,
        setAutoAssignManualReview,
        pendingManualReview,
        clearManualReview,
        autoAssignResults,
        isAutoAssigning,
        handleAutoAssign,
    };
};