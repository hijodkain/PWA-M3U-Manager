import React, { useRef, useState, useMemo, useEffect } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Upload, Download, Plus, Trash2, GripVertical, ShieldCheck, ShieldX, ShieldQuestion, Undo2, Redo2, HelpCircle, SlidersHorizontal, Search, X as XIcon, ChevronDown } from 'lucide-react';
import { useChannels } from './useChannels';
import { useSettings } from './useSettings';
import { useAppMode } from './AppModeContext';
import { useColumnResizing } from './useColumnResizing';
import ResizableHeader from './ResizableHeader';
import SortableChannelRow, { EditorColumnKey } from './SortableChannelRow';
import SaveLogoModal from './SaveLogoModal';
import { Channel } from './index';
import { detectAudioLanguages } from './utils/xtreamClient';

interface EditorTabProps {
    channelsHook: ReturnType<typeof useChannels>;
    settingsHook: ReturnType<typeof useSettings>;
}

type ColumnKey = EditorColumnKey;

const ALL_EDITOR_COLUMNS: { key: ColumnKey; label: string; m3uTag?: string; onlyPro?: boolean }[] = [
    { key: 'status', label: 'Estado', onlyPro: true },
    { key: 'tvgId', label: 'tvg-id', onlyPro: true },
    { key: 'tvgName', label: 'tvg-name', onlyPro: true },
    { key: 'tvgLogo', label: 'Logo', m3uTag: 'tvg-logo' },
    { key: 'rating', label: 'Rating', m3uTag: 'rating' },
    { key: 'audioLanguages', label: 'Idiomas', m3uTag: 'tvg-audio' },
    { key: 'saveLogo', label: 'Guardar Logo', onlyPro: true },
    { key: 'groupTitle', label: 'Grupo', m3uTag: 'group-title' },
    { key: 'name', label: 'Nombre del canal' },
    { key: 'director', label: 'Director', m3uTag: 'tvg-director' },
    { key: 'releaseDate', label: 'Fecha de estreno', m3uTag: 'tvg-release-date' },
    { key: 'genre', label: 'Género', m3uTag: 'tvg-genre' },
    { key: 'streamingPlatform', label: 'Plataforma', m3uTag: 'tvg-platform' },
    { key: 'cast', label: 'Reparto', m3uTag: 'tvg-cast' },
    { key: 'overview', label: 'Sinopsis', m3uTag: 'tvg-overview' },
    { key: 'duration', label: 'Duración', m3uTag: 'tvg-duration' },
    { key: 'poster', label: 'Póster', m3uTag: 'tvg-poster' },
    { key: 'backdrop', label: 'Imagen de fondo', m3uTag: 'tvg-backdrop' },
    { key: 'trailer', label: 'Tráiler', m3uTag: 'tvg-trailer' },
    { key: 'url', label: 'URL del stream', onlyPro: true },
    { key: 'play', label: 'Probar' },
];

const DEFAULT_VISIBLE_COLUMNS: Record<ColumnKey, boolean> = {
    status: true,
    tvgId: true,
    tvgName: true,
    tvgLogo: true,
    rating: false,
    audioLanguages: true,
    saveLogo: true,
    groupTitle: true,
    name: true,
    director: false,
    releaseDate: false,
    genre: false,
    streamingPlatform: false,
    cast: false,
    overview: false,
    duration: false,
    poster: false,
    backdrop: false,
    trailer: false,
    url: true,
    play: true,
};

type ClearableFieldKey =
    | 'tvgId'
    | 'tvgName'
    | 'tvgLogo'
    | 'groupTitle'
    | 'rating'
    | 'audioLanguages'
    | 'director'
    | 'releaseDate'
    | 'genre'
    | 'streamingPlatform'
    | 'cast'
    | 'overview'
    | 'duration'
    | 'poster'
    | 'backdrop'
    | 'trailer';

const CLEARABLE_CHANNEL_FIELDS: Array<{
    key: ClearableFieldKey;
    label: string;
    m3uTag: string;
    emptyValue: '' | undefined;
    isExtraMetadata?: boolean;
}> = [
    { key: 'tvgId', label: 'ID', m3uTag: 'tvg-id', emptyValue: '' },
    { key: 'tvgName', label: 'TVG-Name', m3uTag: 'tvg-name', emptyValue: '' },
    { key: 'tvgLogo', label: 'Logo', m3uTag: 'tvg-logo', emptyValue: '' },
    { key: 'groupTitle', label: 'Grupo', m3uTag: 'group-title', emptyValue: '' },
    { key: 'rating', label: 'Rating', m3uTag: 'rating', emptyValue: undefined, isExtraMetadata: true },
    { key: 'audioLanguages', label: 'Idiomas', m3uTag: 'tvg-audio', emptyValue: undefined, isExtraMetadata: true },
    { key: 'director', label: 'Director', m3uTag: 'tvg-director', emptyValue: undefined, isExtraMetadata: true },
    { key: 'releaseDate', label: 'Fecha de estreno', m3uTag: 'tvg-release-date', emptyValue: undefined, isExtraMetadata: true },
    { key: 'genre', label: 'Género', m3uTag: 'tvg-genre', emptyValue: undefined, isExtraMetadata: true },
    { key: 'streamingPlatform', label: 'Plataforma', m3uTag: 'tvg-platform', emptyValue: undefined, isExtraMetadata: true },
    { key: 'cast', label: 'Reparto', m3uTag: 'tvg-cast', emptyValue: undefined, isExtraMetadata: true },
    { key: 'overview', label: 'Sinopsis', m3uTag: 'tvg-overview', emptyValue: undefined, isExtraMetadata: true },
    { key: 'duration', label: 'Duración', m3uTag: 'tvg-duration', emptyValue: undefined, isExtraMetadata: true },
    { key: 'poster', label: 'Póster', m3uTag: 'tvg-poster', emptyValue: undefined, isExtraMetadata: true },
    { key: 'backdrop', label: 'Imagen de fondo', m3uTag: 'tvg-backdrop', emptyValue: undefined, isExtraMetadata: true },
    { key: 'trailer', label: 'Tráiler', m3uTag: 'tvg-trailer', emptyValue: undefined, isExtraMetadata: true },
];

type TmdbMediaType = 'movie' | 'tv';
type TmdbGroupClassification = TmdbMediaType | 'live';

export type TmdbExtractionFieldKey =
    | 'director'
    | 'releaseDate'
    | 'genre'
    | 'streamingPlatform'
    | 'cast'
    | 'overview'
    | 'duration'
    | 'poster'
    | 'backdrop'
    | 'localizedName'
    | 'trailer';

export interface TmdbExtractionFieldOption {
    key: TmdbExtractionFieldKey;
    label: string;
    description: string;
}

export const TMDB_EXTRACTION_FIELDS: TmdbExtractionFieldOption[] = [
    { key: 'director', label: 'Director', description: 'Nombre del director o creador' },
    { key: 'releaseDate', label: 'Fecha de estreno', description: 'Fecha de lanzamiento o primera emisión' },
    { key: 'genre', label: 'Género (solo el primero)', description: 'Primer género principal catalogado' },
    { key: 'streamingPlatform', label: 'Plataforma en España', description: 'Plataforma disponible en streaming en España' },
    { key: 'cast', label: 'Reparto (cast)', description: 'Principales actores del reparto' },
    { key: 'overview', label: 'Sinopsis (overview)', description: 'Sinopsis argumental en español' },
    { key: 'duration', label: 'Duración', description: 'Duración estimada o por episodio' },
    { key: 'poster', label: 'Imagen de póster', description: 'Póster vertical de cartelera en español (actualiza tvg-logo)' },
    { key: 'backdrop', label: 'Imagen de fondo', description: 'Fondo panorámico de la película o serie' },
    { key: 'localizedName', label: 'Nombre en España', description: 'Título en español con año (ej: Nombre (2008))' },
    { key: 'trailer', label: 'Tráiler en español', description: 'URL de YouTube del tráiler oficial en español' },
];

const DEFAULT_TMDB_EXTRACTION_FIELDS: Record<TmdbExtractionFieldKey, boolean> = {
    director: true,
    releaseDate: true,
    genre: true,
    streamingPlatform: true,
    cast: true,
    overview: true,
    duration: true,
    poster: true,
    backdrop: true,
    localizedName: true,
    trailer: true,
};

const TMDB_SKIP_CONFIRM_SESSION_KEY = 'tmdb_skip_confirm_session';

interface TmdbSearchItem {
    id: number;
    name: string;
    popularity: number;
    voteCount: number;
    rating?: string;
}

interface TmdbRunSummary {
    groupName: string;
    mediaTypeLabel: string;
    updated: number;
    propagatedEpisodes?: number;
    noQuery: number;
    notFound: number;
    errors: number;
    recoveredFromLogo: number;
}

interface TmdbMetadataRunSummary {
    scopeLabel: string;
    updated: number;
    noTmdbId: number;
    notFound: number;
    skippedLive: number;
    errors: number;
}

interface TmdbExecutionGroup {
    groupName: string;
    mediaType: TmdbMediaType;
}

interface PendingTmdbPlan {
    groups: TmdbExecutionGroup[];
    totalChannels: number;
    label: string;
}

const EditorTab: React.FC<EditorTabProps> = ({ channelsHook, settingsHook }) => {
    const { isSencillo } = useAppMode();
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showTutorialModal, setShowTutorialModal] = useState(false);
    const [webPlayerUrl, setWebPlayerUrl] = useState<string | null>(null);
    const [saveLogoChannel, setSaveLogoChannel] = useState<Channel | null>(null);
    const [newChannelData, setNewChannelData] = useState({
        order: '',
        name: '',
        groupTitle: '',
        url: '',
        tvgId: '',
        tvgName: '',
        tvgLogo: '',
    });
    const [filteredGroups, setFilteredGroups] = useState<string[]>([]);
    const [prefixInput, setPrefixInput] = useState('');
    const [suffixInput, setSuffixInput] = useState('');
    const [nameModifierTarget, setNameModifierTarget] = useState<'name' | 'groupTitle' | 'tvgName'>('name');
    const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
    const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>(DEFAULT_VISIBLE_COLUMNS);
    const [showRelativeOrder, setShowRelativeOrder] = useState(false);
    const [nameSearch, setNameSearch] = useState('');
    const [showNameSearch, setShowNameSearch] = useState(false);
    const [urlSortMode, setUrlSortMode] = useState<'none' | 'alpha' | 'domain-cycle'>('none');
    const [domainCycleStep, setDomainCycleStep] = useState(0);
    const [tableSortMode, setTableSortMode] = useState<
        | 'none'
        | 'tvgId'
        | 'tvgName'
        | 'status'
        | 'tvgLogo'
        | 'rating-desc'
        | 'rating-asc'
        | 'audioLanguages'
        | 'groupTitle'
        | 'name'
        | 'director'
        | 'releaseDate'
        | 'genre'
        | 'streamingPlatform'
        | 'cast'
        | 'overview'
        | 'duration'
        | 'poster'
        | 'backdrop'
        | 'trailer'
    >('none');
    const [isAssigningTmdbIds, setIsAssigningTmdbIds] = useState(false);
    const [tmdbProgress, setTmdbProgress] = useState<{ processed: number; total: number } | null>(null);
    const [showTmdbTypeModal, setShowTmdbTypeModal] = useState(false);
    const [showTmdbConfirmModal, setShowTmdbConfirmModal] = useState(false);
    const [showTmdbAllGroupsModal, setShowTmdbAllGroupsModal] = useState(false);
    const [showTmdbNoSelectionModal, setShowTmdbNoSelectionModal] = useState(false);
    const [pendingTmdbPlan, setPendingTmdbPlan] = useState<PendingTmdbPlan | null>(null);
    const [allGroupsClassification, setAllGroupsClassification] = useState<Record<string, TmdbGroupClassification>>({});
    const [skipTmdbConfirmInSession, setSkipTmdbConfirmInSession] = useState(() => {
        try {
            return sessionStorage.getItem(TMDB_SKIP_CONFIRM_SESSION_KEY) === '1';
        } catch {
            return false;
        }
    });
    const [assignTmdbGroup, setAssignTmdbGroup] = useState<boolean>(() => {
        try {
            return typeof window !== 'undefined' && localStorage.getItem('tmdb_assign_group_format') === 'true';
        } catch {
            return false;
        }
    });
    const [tmdbExtractionFields, setTmdbExtractionFields] = useState<Record<TmdbExtractionFieldKey, boolean>>(() => {
        if (typeof window === 'undefined') return DEFAULT_TMDB_EXTRACTION_FIELDS;
        try {
            const saved = localStorage.getItem('tmdb_extraction_fields');
            if (saved) {
                return { ...DEFAULT_TMDB_EXTRACTION_FIELDS, ...JSON.parse(saved) };
            }
        } catch {}
        return DEFAULT_TMDB_EXTRACTION_FIELDS;
    });
    const [showTmdbFieldsDropdown, setShowTmdbFieldsDropdown] = useState(false);
    const tmdbDropdownRef = useRef<HTMLDivElement>(null);

    const updateTmdbExtractionField = (field: TmdbExtractionFieldKey, value: boolean) => {
        setTmdbExtractionFields((prev) => {
            const next = { ...prev, [field]: value };
            try {
                localStorage.setItem('tmdb_extraction_fields', JSON.stringify(next));
            } catch {}
            return next;
        });
    };

    const setAllTmdbExtractionFields = (value: boolean) => {
        const next: Record<TmdbExtractionFieldKey, boolean> = {
            director: value,
            releaseDate: value,
            genre: value,
            streamingPlatform: value,
            cast: value,
            overview: value,
            duration: value,
            poster: value,
            backdrop: value,
            localizedName: value,
            trailer: value,
        };
        setTmdbExtractionFields(next);
        try {
            localStorage.setItem('tmdb_extraction_fields', JSON.stringify(next));
        } catch {}
    };

    const [tmdbRunSummary, setTmdbRunSummary] = useState<TmdbRunSummary | null>(null);
    const [showTmdbResultModal, setShowTmdbResultModal] = useState(false);
    const [isSyncingTmdbMetadata, setIsSyncingTmdbMetadata] = useState(false);
    const [tmdbMetadataProgress, setTmdbMetadataProgress] = useState<{ processed: number; total: number } | null>(null);
    const [isConvertingImdbIds, setIsConvertingImdbIds] = useState(false);
    const [imdbConvertProgress, setImdbConvertProgress] = useState<{ processed: number; total: number } | null>(null);
    const [tmdbMetadataRunSummary, setTmdbMetadataRunSummary] = useState<TmdbMetadataRunSummary | null>(null);
    const [showTmdbMetadataResultModal, setShowTmdbMetadataResultModal] = useState(false);
    const columnsDropdownRef = useRef<HTMLDivElement>(null);
    const nameSearchRef = useRef<HTMLInputElement>(null);
    
    const {
        channels,
        url,
        setUrl,
        isLoading,
        error,
        activeId,
        selectedChannels,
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
        selectAllCheckboxRef,
        tableContainerRef,
        handleFetchUrl,
        handleFileUpload,
        handleAddNewChannel,
        handleDeleteSelected,
        handleUpdateChannel,
        handleOrderChange,
        handleDragStart,
        handleDragEnd,
        uniqueGroups,
        filteredChannels,
        activeChannel,
        toggleChannelSelection,
        handleSelectAll,
        processM3UContent,
        undo,
        redo,
        history,
        redoHistory,
    } = channelsHook;

    const { savedUrls } = settingsHook;
    const { columnWidths, handleResize } = useColumnResizing();

    useEffect(() => {
        try {
            const savedColumns = localStorage.getItem('editor_visible_columns');
            if (savedColumns) {
                const parsed = JSON.parse(savedColumns);
                setVisibleColumns({
                    ...DEFAULT_VISIBLE_COLUMNS,
                    ...parsed,
                });
            }
        } catch {
            // Si localStorage falla, mantenemos la configuración por defecto.
        }
    }, []);

    useEffect(() => {
        try {
            localStorage.setItem('editor_visible_columns', JSON.stringify(visibleColumns));
        } catch {
            // Si localStorage falla, no bloqueamos el uso de la tabla.
        }
    }, [visibleColumns]);

    useEffect(() => {
        try {
            sessionStorage.setItem(TMDB_SKIP_CONFIRM_SESSION_KEY, skipTmdbConfirmInSession ? '1' : '0');
        } catch {
            // Si sessionStorage falla, no bloqueamos la app.
        }
    }, [skipTmdbConfirmInSession]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (columnsDropdownRef.current && !columnsDropdownRef.current.contains(event.target as Node)) {
                setShowColumnsDropdown(false);
            }
            if (tmdbDropdownRef.current && !tmdbDropdownRef.current.contains(event.target as Node)) {
                setShowTmdbFieldsDropdown(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Resetear orden relativo cuando cambia el filtro de grupo
    useEffect(() => {
        setShowRelativeOrder(false);
    }, [filterGroup]);

    // Al cambiar filtros o búsqueda, volver al orden base.
    useEffect(() => {
        setUrlSortMode('none');
        setDomainCycleStep(0);
        setTableSortMode('none');
    }, [filterGroup, mainDomainFilter, statusFilter, audioLanguageFilter, nameSearch]);

    const isColumnVisible = (key: ColumnKey) => {
        if (isSencillo && (key === 'status' || key === 'tvgId' || key === 'tvgName' || key === 'url' || key === 'saveLogo')) {
            return false;
        }
        return visibleColumns[key];
    };

    const visibleColumnOptions = useMemo(
        () => ALL_EDITOR_COLUMNS.filter(col => !col.onlyPro || !isSencillo),
        [isSencillo]
    );
    
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8, // Requiere mover 8px antes de activar el drag
            },
        }),
        useSensor(TouchSensor, {
            // Ajustes específicos para móviles
            activationConstraint: {
                delay: 250, // Esperar 250ms antes de activar drag (previene scroll accidental)
                tolerance: 5, // Permitir 5px de movimiento durante el delay
            },
        }),
        useSensor(KeyboardSensor)
    );
    
    const parentRef = tableContainerRef; // Reutilizamos la ref existente

    // Calcular el ancho total de la tabla sumando todas las columnas visibles
    const totalTableWidth = useMemo(() => {
        let width = columnWidths.select + columnWidths.order;

        for (const col of ALL_EDITOR_COLUMNS) {
            if (isColumnVisible(col.key)) {
                width += columnWidths[col.key];
            }
        }

        return width;
    }, [columnWidths, visibleColumns, isSencillo]);

    // Obtener el ancho del contenedor para decidir si usar 100% o el ancho calculado
    const [containerWidth, setContainerWidth] = useState(0);

    useEffect(() => {
        const updateWidth = () => {
            if (parentRef.current) {
                setContainerWidth(parentRef.current.clientWidth);
            }
        };
        
        updateWidth();
        window.addEventListener('resize', updateWidth);
        return () => window.removeEventListener('resize', updateWidth);
    }, [parentRef]);

    const tableWidth = Math.max(totalTableWidth, containerWidth);

    const getChannelDomain = (rawUrl: string) => {
        try {
            return new URL(rawUrl).hostname.toLowerCase();
        } catch {
            return '__sin_dominio__';
        }
    };

    const qualityRank = (quality?: Channel['quality']) => {
        switch (quality) {
            case '4K': return 0;
            case 'FHD': return 1;
            case 'HD': return 2;
            case 'SD': return 3;
            default: return 4;
        }
    };

    const statusRank = (channel: Channel) => {
        if (channel.status === 'failed') return 0;

        if (channel.status === 'ok') {
            const hasKnownQuality = channel.quality && channel.quality !== 'unknown';
            const hasResolution = !!channel.resolution;

            if (!hasKnownQuality && !hasResolution) {
                // Verificados sin resolución obtenida
                return 1;
            }

            // Verificados con resolución (4K, FHD, HD, SD)
            return 2 + qualityRank(channel.quality);
        }

        // No verificados (pending / verifying / undefined)
        return 10;
    };

    // Filtrado local por nombre (lupa de búsqueda)
    const nameFilteredChannels = useMemo(() => {
        if (!nameSearch.trim()) return filteredChannels;
        const q = nameSearch.toLowerCase();
        return filteredChannels.filter(ch => ch.name.toLowerCase().includes(q));
    }, [filteredChannels, nameSearch]);

    const alphaUrlChannels = useMemo(
        () => [...nameFilteredChannels].sort((a, b) => a.url.localeCompare(b.url, 'es', { sensitivity: 'base' })),
        [nameFilteredChannels]
    );

    const domainOrder = useMemo(() => {
        const seen = new Set<string>();
        const order: string[] = [];
        alphaUrlChannels.forEach((ch) => {
            const domain = getChannelDomain(ch.url);
            if (!seen.has(domain)) {
                seen.add(domain);
                order.push(domain);
            }
        });
        return order;
    }, [alphaUrlChannels]);

    const sortedByHeaderChannels = useMemo(() => {
        if (tableSortMode === 'none') return nameFilteredChannels;

        const copy = [...nameFilteredChannels];

        if (tableSortMode === 'tvgId') {
            return copy.sort((a, b) => {
                const aEmpty = !a.tvgId?.trim();
                const bEmpty = !b.tvgId?.trim();
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                const byText = (a.tvgId || '').localeCompare(b.tvgId || '', 'es', { sensitivity: 'base' });
                return byText !== 0 ? byText : a.order - b.order;
            });
        }

        if (tableSortMode === 'tvgName') {
            return copy.sort((a, b) => {
                const aEmpty = !a.tvgName?.trim();
                const bEmpty = !b.tvgName?.trim();
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                const byText = (a.tvgName || '').localeCompare(b.tvgName || '', 'es', { sensitivity: 'base' });
                return byText !== 0 ? byText : a.order - b.order;
            });
        }

        if (tableSortMode === 'tvgLogo') {
            return copy.sort((a, b) => {
                const aEmpty = !a.tvgLogo?.trim();
                const bEmpty = !b.tvgLogo?.trim();
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                return a.order - b.order;
            });
        }

        if (tableSortMode === 'rating-desc' || tableSortMode === 'rating-asc') {
            const parseRating = (val?: string): number | null => {
                if (!val) return null;
                const normalized = val.trim().replace(',', '.');
                if (!normalized) return null;
                const num = parseFloat(normalized);
                return isNaN(num) ? null : num;
            };

            return copy.sort((a, b) => {
                const rA = parseRating(a.rating);
                const rB = parseRating(b.rating);

                if (tableSortMode === 'rating-desc') {
                    // 1ª pulsación: de mayor a menor y luego los sin rating
                    if (rA !== null && rB !== null) {
                        const diff = rB - rA;
                        return diff !== 0 ? diff : a.order - b.order;
                    }
                    if (rA !== null) return -1;
                    if (rB !== null) return 1;
                    return a.order - b.order;
                } else {
                    // 2ª pulsación: primero los sin rating y luego 0 hasta 10 que queda al final
                    if (rA === null && rB !== null) return -1;
                    if (rA !== null && rB === null) return 1;
                    if (rA !== null && rB !== null) {
                        const diff = rA - rB;
                        return diff !== 0 ? diff : a.order - b.order;
                    }
                    return a.order - b.order;
                }
            });
        }

        if (tableSortMode === 'groupTitle') {
            const compareGroupTitles = (gA: string, gB: string): number => {
                const trimmedA = gA.trim();
                const trimmedB = gB.trim();
                const aEmpty = !trimmedA;
                const bEmpty = !trimmedB;
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                if (aEmpty && bEmpty) return 0;

                const charCategory = (ch: string) => {
                    if (!ch) return 0;
                    if (/[0-9]/.test(ch)) return 1;
                    if (/[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/.test(ch)) return 2;
                    return 0; // símbolos y signos de puntuación primero
                };

                const catA = charCategory(trimmedA[0]);
                const catB = charCategory(trimmedB[0]);

                if (catA !== catB) {
                    return catA - catB;
                }

                return trimmedA.localeCompare(trimmedB, 'es', { numeric: true, sensitivity: 'base' });
            };

            return copy.sort((a, b) => {
                const byGroup = compareGroupTitles(a.groupTitle || '', b.groupTitle || '');
                if (byGroup !== 0) return byGroup;
                return a.order - b.order;
            });
        }

        if (tableSortMode === 'poster' || tableSortMode === 'backdrop') {
            const field = tableSortMode;
            return copy.sort((a, b) => {
                const aEmpty = !(a[field] || '').trim();
                const bEmpty = !(b[field] || '').trim();
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                return a.order - b.order;
            });
        }

        if (tableSortMode === 'duration') {
            const parseMinutes = (val?: string): number | null => {
                if (!val) return null;
                const match = val.match(/(\d+(?:[.,]\d+)?)/);
                if (!match) return null;
                const num = parseFloat(match[1].replace(',', '.'));
                return isNaN(num) ? null : num;
            };
            return copy.sort((a, b) => {
                const aEmpty = !(a.duration || '').trim();
                const bEmpty = !(b.duration || '').trim();
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                const mA = parseMinutes(a.duration);
                const mB = parseMinutes(b.duration);
                if (mA !== null && mB !== null && mA !== mB) return mA - mB;
                const byText = (a.duration || '').localeCompare(b.duration || '', 'es', { numeric: true, sensitivity: 'base' });
                return byText !== 0 ? byText : a.order - b.order;
            });
        }

        if (
            tableSortMode === 'audioLanguages' ||
            tableSortMode === 'name' ||
            tableSortMode === 'director' ||
            tableSortMode === 'releaseDate' ||
            tableSortMode === 'genre' ||
            tableSortMode === 'streamingPlatform' ||
            tableSortMode === 'cast' ||
            tableSortMode === 'overview' ||
            tableSortMode === 'trailer'
        ) {
            const field = tableSortMode;
            return copy.sort((a, b) => {
                const valA = (a[field] || '').trim();
                const valB = (b[field] || '').trim();
                const aEmpty = !valA;
                const bEmpty = !valB;
                if (aEmpty !== bEmpty) return aEmpty ? -1 : 1;
                const byText = valA.localeCompare(valB, 'es', { numeric: true, sensitivity: 'base' });
                return byText !== 0 ? byText : a.order - b.order;
            });
        }

        return copy.sort((a, b) => {
            const byRank = statusRank(a) - statusRank(b);
            if (byRank !== 0) return byRank;
            return a.order - b.order;
        });
    }, [nameFilteredChannels, tableSortMode]);

    const displayChannels = useMemo(() => {
        if (urlSortMode !== 'none') {
            if (urlSortMode === 'alpha') {
                return alphaUrlChannels;
            }

            if (domainOrder.length === 0) {
                return alphaUrlChannels;
            }

            const movedDomains = new Set(domainOrder.slice(0, Math.min(domainCycleStep, domainOrder.length)));
            return [
                ...alphaUrlChannels.filter((ch) => !movedDomains.has(getChannelDomain(ch.url))),
                ...alphaUrlChannels.filter((ch) => movedDomains.has(getChannelDomain(ch.url))),
            ];
        }

        return sortedByHeaderChannels;
    }, [urlSortMode, alphaUrlChannels, domainOrder, domainCycleStep, sortedByHeaderChannels]);

    // Mapa canal -> orden relativo dentro del grupo filtrado
    const relativeOrderMap = useMemo(() => {
        const map = new Map<string, number>();
        displayChannels.forEach((ch, idx) => map.set(ch.id, idx + 1));
        return map;
    }, [displayChannels]);

    const handleOrderHeaderClick = () => {
        if (filterGroup && filterGroup !== 'Todos los canales') {
            setShowRelativeOrder(prev => !prev);
        }
    };

    const handleUrlHeaderClick = () => {
        setTableSortMode('none');

        if (urlSortMode === 'none') {
            setUrlSortMode('alpha');
            setDomainCycleStep(0);
            return;
        }

        if (urlSortMode === 'alpha') {
            if (domainOrder.length === 0) {
                setUrlSortMode('none');
                return;
            }
            setUrlSortMode('domain-cycle');
            setDomainCycleStep(1);
            return;
        }

        const nextStep = domainCycleStep + 1;
        if (nextStep > domainOrder.length) {
            setUrlSortMode('none');
            setDomainCycleStep(0);
        } else {
            setDomainCycleStep(nextStep);
        }
    };

    const handleHeaderSortToggle = (
        mode:
            | 'tvgId'
            | 'tvgName'
            | 'status'
            | 'tvgLogo'
            | 'audioLanguages'
            | 'groupTitle'
            | 'name'
            | 'director'
            | 'releaseDate'
            | 'genre'
            | 'streamingPlatform'
            | 'cast'
            | 'overview'
            | 'duration'
            | 'poster'
            | 'backdrop'
            | 'trailer'
    ) => {
        setUrlSortMode('none');
        setDomainCycleStep(0);
        setShowRelativeOrder(false);
        setTableSortMode((prev) => (prev === mode ? 'none' : mode));
    };

    const handleRatingHeaderClick = () => {
        setUrlSortMode('none');
        setDomainCycleStep(0);
        setShowRelativeOrder(false);
        setTableSortMode((prev) => {
            if (prev === 'rating-desc') return 'rating-asc';
            if (prev === 'rating-asc') return 'none';
            return 'rating-desc';
        });
    };

    const handleEditorOrderChange = (channelId: string, newOrderStr: string) => {
        const newOrder = parseInt(newOrderStr, 10);
        if (isNaN(newOrder) || newOrder <= 0) return;

        const isSpecialSorted = tableSortMode === 'rating-desc' || tableSortMode === 'rating-asc' || tableSortMode === 'groupTitle';
        const isGroupSelected = selectedChannels.includes(channelId) && selectedChannels.length > 1;

        if (isSpecialSorted || isGroupSelected) {
            let targetIds: Set<string>;
            if (selectedChannels.length > 0) {
                targetIds = new Set(selectedChannels);
                targetIds.add(channelId);
            } else if (isSpecialSorted) {
                targetIds = new Set(displayChannels.map((c) => c.id));
            } else {
                targetIds = new Set([channelId]);
            }

            // Obtener los canales seleccionados en el orden visual exacto de displayChannels
            const selectedInVisualOrder = displayChannels.filter((c) => targetIds.has(c.id));

            if (selectedInVisualOrder.length > 1 || isSpecialSorted) {
                channelsHook.setChannels((prev) => {
                    const unselected = prev.filter((c) => !targetIds.has(c.id));
                    const targetIndex = Math.max(0, Math.min(newOrder - 1, unselected.length));
                    unselected.splice(targetIndex, 0, ...selectedInVisualOrder);
                    return unselected.map((ch, index) => ({ ...ch, order: index + 1 }));
                });

                channelsHook.saveStateToHistory();
                channelsHook.setSelectedChannels([]);
                if (isSpecialSorted) {
                    setTableSortMode('none');
                }
                return;
            }
        }

        channelsHook.handleOrderChange(channelId, newOrderStr);
    };

    const rowVirtualizer = useVirtualizer({
        count: displayChannels.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 45, // Estimación de la altura de cada fila en píxeles
        overscan: 10, // Renderiza 10 items extra fuera de la vista para un scroll más suave
    });

    const virtualItems = rowVirtualizer.getVirtualItems();
    const totalSize = rowVirtualizer.getTotalSize();

    // Esto es necesario para que el DragOverlay funcione correctamente con la virtualización
    const activeChannelIndex = activeId ? displayChannels.findIndex(c => c.id === activeId) : -1;

    const StatusIndicator: React.FC<{ status: Channel['status'] }> = ({ status }) => {
        switch (status) {
            case 'ok':
                return <span title="Operativo"><ShieldCheck size={16} className="text-green-500 mx-auto" /></span>;
            case 'failed':
                return <span title="Fallido"><ShieldX size={16} className="text-red-500 mx-auto" /></span>;
            case 'verifying':
                return <span title="Verificando..."><ShieldQuestion size={16} className="text-yellow-500 mx-auto animate-pulse" /></span>;
            default:
                return <span title="Pendiente"><ShieldQuestion size={16} className="text-gray-500 mx-auto" /></span>;
        }
    };

    const handleOpenCreateModal = () => {
        setNewChannelData({
            order: (channels.length + 1).toString(),
            name: '',
            groupTitle: '',
            url: '',
            tvgId: '',
            tvgName: '',
            tvgLogo: '',
        });
        setShowCreateModal(true);
    };

    const handleGroupInputChange = (value: string) => {
        setNewChannelData({ ...newChannelData, groupTitle: value });
        if (value) {
            const filtered = uniqueGroups.filter(g => 
                g !== 'Todos los canales' && g.toLowerCase().startsWith(value.toLowerCase())
            );
            setFilteredGroups(filtered);
        } else {
            setFilteredGroups([]);
        }
    };

    const handleCreateChannel = () => {
        if (!newChannelData.name.trim()) {
            alert('El nombre del canal es obligatorio');
            return;
        }

        const orderNum = parseInt(newChannelData.order) || channels.length + 1;
        
        const newChannel: Channel = {
            id: `channel-${Date.now()}-${Math.random()}`,
            order: orderNum,
            tvgId: newChannelData.tvgId,
            tvgName: newChannelData.tvgName,
            tvgLogo: newChannelData.tvgLogo,
            groupTitle: newChannelData.groupTitle || 'Sin Grupo',
            name: newChannelData.name,
            url: newChannelData.url,
            status: 'pending',
        };

        // Insertar en la posición correcta y reordenar
        const updatedChannels = [...channels];
        updatedChannels.splice(orderNum - 1, 0, newChannel);
        const reordered = updatedChannels.map((c, i) => ({ ...c, order: i + 1 }));
        
        channelsHook.setChannels(reordered);
        setShowCreateModal(false);
    };

    const handleDeleteSelectedClick = () => {
        if (selectedChannels.length > 0) {
            setShowDeleteModal(true);
        }
    };

    const handleConfirmDelete = () => {
        handleDeleteSelected();
        setShowDeleteModal(false);
    };

    // Funciones para operaciones de atributos
    const handleSwapIdName = () => {
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedChannels.includes(ch.id)
                    ? { ...ch, tvgId: ch.tvgName, tvgName: ch.tvgId }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleCopyIdToName = () => {
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedChannels.includes(ch.id)
                    ? { ...ch, tvgName: ch.tvgId }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleCopyNameToId = () => {
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedChannels.includes(ch.id)
                    ? { ...ch, tvgId: ch.tvgName }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleCopyChannelNameToTvgName = () => {
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedChannels.includes(ch.id)
                    ? { ...ch, tvgName: ch.name }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleCopyTvgNameToChannelName = () => {
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedChannels.includes(ch.id)
                    ? { ...ch, name: ch.tvgName }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleClearField = (fieldKey: ClearableFieldKey) => {
        const fieldConfig = CLEARABLE_CHANNEL_FIELDS.find((f) => f.key === fieldKey);
        if (!fieldConfig) return;
        const selectedSet = new Set(selectedChannels);
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedSet.has(ch.id)
                    ? { ...ch, [fieldKey]: fieldConfig.emptyValue }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const handleClearAllExtraMetadata = () => {
        const selectedSet = new Set(selectedChannels);
        channelsHook.setChannels(prev =>
            prev.map(ch =>
                selectedSet.has(ch.id)
                    ? {
                        ...ch,
                        rating: undefined,
                        audioLanguages: undefined,
                        director: undefined,
                        releaseDate: undefined,
                        genre: undefined,
                        streamingPlatform: undefined,
                        cast: undefined,
                        overview: undefined,
                        duration: undefined,
                        poster: undefined,
                        backdrop: undefined,
                        trailer: undefined,
                    }
                    : ch
            )
        );
        channelsHook.saveStateToHistory();
    };

    const escapeRegexForWildcard = (value: string) =>
        value
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/\\\*/g, '.*');

    const getModifierFieldValue = (ch: Channel) => {
        if (nameModifierTarget === 'name') return ch.name;
        if (nameModifierTarget === 'groupTitle') return ch.groupTitle;
        return ch.tvgName;
    };

    const setModifierFieldValue = (ch: Channel, value: string): Channel => {
        if (nameModifierTarget === 'name') return { ...ch, name: value };
        if (nameModifierTarget === 'groupTitle') return { ...ch, groupTitle: value };
        return { ...ch, tvgName: value };
    };

    const handleRemovePrefix = () => {
        if (!prefixInput.trim()) {
            alert('Por favor, introduce un prefijo');
            return;
        }

        channelsHook.setChannels(prev =>
            prev.map(ch => {
                if (!selectedChannels.includes(ch.id)) return ch;

                const targetValue = getModifierFieldValue(ch);
                
                // Si el campo empieza con el prefijo, eliminarlo
                if (targetValue.startsWith(prefixInput)) {
                    const newValue = targetValue.substring(prefixInput.length).trim();
                    return setModifierFieldValue(ch, newValue);
                }
                return ch;
            })
        );
        channelsHook.saveStateToHistory();
        setPrefixInput('');
    };

    const handleAddPrefix = () => {
        if (!prefixInput.trim()) {
            alert('Por favor, introduce un prefijo');
            return;
        }

        channelsHook.setChannels(prev =>
            prev.map(ch => {
                if (!selectedChannels.includes(ch.id)) return ch;

                const targetValue = getModifierFieldValue(ch);
                
                // Añadir prefijo solo si no lo tiene ya
                if (!targetValue.startsWith(prefixInput)) {
                    return setModifierFieldValue(ch, `${prefixInput}${targetValue}`);
                }
                return ch;
            })
        );
        channelsHook.saveStateToHistory();
        setPrefixInput('');
    };

    const handleRemoveSuffix = () => {
        if (!suffixInput.trim()) {
            alert('Por favor, introduce un sufijo');
            return;
        }

        const suffixPattern = escapeRegexForWildcard(suffixInput.trim());
        const suffixRegex = new RegExp(`${suffixPattern}$`);

        channelsHook.setChannels(prev =>
            prev.map(ch => {
                if (!selectedChannels.includes(ch.id)) return ch;

                const targetValue = getModifierFieldValue(ch);
                
                // Si el nombre termina con el patrón del sufijo, eliminarlo
                if (suffixRegex.test(targetValue)) {
                    const newValue = targetValue.replace(suffixRegex, '').trim();
                    return setModifierFieldValue(ch, newValue);
                }
                return ch;
            })
        );
        channelsHook.saveStateToHistory();
        setSuffixInput('');
    };

    const handleAddSuffix = () => {
        if (!suffixInput.trim()) {
            alert('Por favor, introduce un sufijo');
            return;
        }

        channelsHook.setChannels(prev =>
            prev.map(ch => {
                if (!selectedChannels.includes(ch.id)) return ch;

                const targetValue = getModifierFieldValue(ch);
                
                // Añadir sufijo solo si no lo tiene ya
                if (!targetValue.endsWith(suffixInput)) {
                    return setModifierFieldValue(ch, `${targetValue}${suffixInput}`);
                }
                return ch;
            })
        );
        channelsHook.saveStateToHistory();
        setSuffixInput('');
    };

    const getBestTmdbResult = (items: TmdbSearchItem[], query: string) => {
        if (items.length === 0) return null;
        const queryNormalized = query.trim().toLowerCase();
        const sorted = [...items].sort((a, b) => {
            const aName = (a.name || '').toLowerCase();
            const bName = (b.name || '').toLowerCase();
            const aExact = aName === queryNormalized;
            const bExact = bName === queryNormalized;

            if (aExact !== bExact) return aExact ? -1 : 1;
            if (a.popularity !== b.popularity) return b.popularity - a.popularity;
            return b.voteCount - a.voteCount;
        });
        return sorted[0];
    };

    const detectGroupClassification = (groupName: string): TmdbGroupClassification => {
        const normalized = groupName.toLowerCase();

        if (/(^|\W)(live|directo|directos|channels?|canales?|tv en vivo|en vivo)(\W|$)/i.test(normalized)) {
            return 'live';
        }

        if (/(^|\W)(series?|miniseries?|docuseries?|tv series|shows?|temporadas?|anime|doramas?|novelas?|telenovelas?|sitcoms?)(\W|$)/i.test(normalized)) {
            return 'tv';
        }

        return 'movie';
    };

    const isDefiniteSeriesChannel = (channel: Channel): boolean => {
        const texts = [channel.name, channel.tvgName].filter((t): t is string => Boolean(t && t.trim()));
        for (const raw of texts) {
            if (
                /\bS\d{1,2}\s*[-._ ]?\s*E\d{1,3}\b/i.test(raw) ||
                /\b\d{1,2}x\d{1,3}\b/i.test(raw) ||
                /\bT\d{1,2}\s*[-._ ]?\s*(?:E|EP|x)\s*\d{1,3}\b/i.test(raw) ||
                /(?:temporada|temp\.?)\s*\d{1,2}\s*(?:episodio|ep\.?|cap\.?|cap[ií]tulo)\s*\d{1,3}\b/i.test(raw)
            ) {
                return true;
            }
        }
        if (/\/series\//i.test(channel.url || '')) {
            return true;
        }
        return false;
    };

    const normalizeTmdbTitle = (value: string) => {
        let title = value.trim();
        title = title.replace(/[\u2018\u2019]/g, "'");
        title = title.replace(/[\u201C\u201D]/g, '"');
        title = title.replace(/[._-]/g, ' ');
        title = title.replace(/\s+/g, ' ');
        return title.trim();
    };

    const stripTmdbNoiseTokens = (value: string) => {
        let title = normalizeTmdbTitle(value);

        title = title.replace(
            /\[(?:[^\]]*(?:1080p|720p|2160p|4k|latino|castellano|dual|sub(?:titulado)?|vose|x264|x265|h264|h265|hevc|hdr|webrip|web-dl|bluray|brrip|dvdrip)[^\]]*)\]/gi,
            ' '
        );
        title = title.replace(
            /\((?:[^)]*(?:extended|remastered|unrated|uncut|director'?s cut|1080p|720p|2160p|4k|latino|castellano|dual|sub(?:titulado)?|vose|x264|x265|h264|h265|hevc|hdr|webrip|web-dl|bluray|brrip|dvdrip)[^)]*)\)/gi,
            ' '
        );

        title = title.replace(
            /\b(1080p|720p|2160p|480p|4k|uhd|fhd|hd|sd|hdr|hdr10|dv|dolby\s*vision|web[- ]?dl|webrip|bluray|brrip|dvdrip|x264|x265|h264|h265|hevc|aac|ac3|ddp\s*5\.1|latino|castellano|espa[ñn]ol|sub(?:titulado)?|multi(?:audio)?|dual(?:\s*audio)?|vose|vose?l?at|remastered|extended|uncut|unrated|director'?s\s*cut)\b/gi,
            ' '
        );

        title = title.replace(/\s*\|\s*.*$/, ' ');
        title = title.replace(/\s+/g, ' ').trim();
        return title;
    };

    const getDeepTmdbQuery = (value: string) => {
        let title = value
            .replace(/^\s*(?:\|+\s*)?(?:SP|ES)(?:\s*\|+)?\s*/i, '')
            .replace(/^\s*\|+\s*(?:SP|ES)\s*\|+\s*/i, '');
        title = getSeriesEpisodeTitle(title).title;
        title = stripTmdbNoiseTokens(title);
        title = title.replace(/(?:^|\s)[\[(]?(?:19\d{2}|20\d{2})[\])]?\b/g, ' ');
        return title.replace(/\s+/g, ' ').trim();
    };

    const extractImageFileName = (imageUrl: string): string | null => {
        const value = (imageUrl || '').trim();
        if (!value) return null;

        try {
            const fileName = new URL(value).pathname.split('/').filter(Boolean).pop() || '';
            if (!fileName || !/\.[a-z0-9]{2,5}$/i.test(fileName)) {
                return null;
            }
            return fileName.toLowerCase();
        } catch {
            return null;
        }
    };

    const hasMatchingTmdbLogo = (channelLogo: string, tmdbLogo: string) => {
        if (!channelLogo || !tmdbLogo) return false;

        const sourceFile = extractImageFileName(channelLogo);
        const tmdbFile = extractImageFileName(tmdbLogo);
        return Boolean(sourceFile && tmdbFile && sourceFile === tmdbFile);
    };

    interface EpisodeInfo {
        season: number;
        episode: number;
        formattedSuffix: string; // "S01E01"
        cleanSeriesTitle: string;
    }

    const parseEpisodeInfo = (name?: string, tvgName?: string): EpisodeInfo | null => {
        const texts = [name, tvgName].filter((t): t is string => Boolean(t && t.trim()));

        for (const raw of texts) {
            const clean = normalizeTmdbTitle(raw);

            // 1. S01E01 / S1E1 / S01 E01 / S01.E01 / S01-E01 / S01_E01
            let match = clean.match(/^(.*?)(?:[\s._\-|:]+)?\bS(\d{1,2})\s*[-._ ]?\s*E(\d{1,3})\b(.*)$/i);
            if (match) {
                const season = parseInt(match[2], 10);
                const episode = parseInt(match[3], 10);
                const seriesTitle = (match[1] || '').trim();
                const formattedSuffix = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
                return { season, episode, formattedSuffix, cleanSeriesTitle: seriesTitle };
            }

            // 2. 1x01 / 01x01 / 1X01
            match = clean.match(/^(.*?)(?:[\s._\-|:]+)?\b(\d{1,2})x(\d{1,3})\b(.*)$/i);
            if (match) {
                const season = parseInt(match[2], 10);
                const episode = parseInt(match[3], 10);
                const seriesTitle = (match[1] || '').trim();
                const formattedSuffix = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
                return { season, episode, formattedSuffix, cleanSeriesTitle: seriesTitle };
            }

            // 3. T01E01 / T1E1 / T1 E1 / T1x01
            match = clean.match(/^(.*?)(?:[\s._\-|:]+)?\bT(\d{1,2})\s*[-._ ]?\s*(?:E|EP|x)?\s*(\d{1,3})\b(.*)$/i);
            if (match) {
                const season = parseInt(match[2], 10);
                const episode = parseInt(match[3], 10);
                const seriesTitle = (match[1] || '').trim();
                const formattedSuffix = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
                return { season, episode, formattedSuffix, cleanSeriesTitle: seriesTitle };
            }

            // 4. Temporada 1 Episodio 1 / Temp 1 Ep 1 / Cap 1
            match = clean.match(/^(.*?)(?:[\s._\-|:]+)?(?:temporada|temp\.?)\s*(\d{1,2})\s*(?:episodio|ep\.?|cap\.?|capitulo)\s*(\d{1,3})\b(.*)$/i);
            if (match) {
                const season = parseInt(match[2], 10);
                const episode = parseInt(match[3], 10);
                const seriesTitle = (match[1] || '').trim();
                const formattedSuffix = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
                return { season, episode, formattedSuffix, cleanSeriesTitle: seriesTitle };
            }

            // 5. E01 / EP01 / Cap. 01 (asumiendo temporada 1)
            match = clean.match(/^(.*?)(?:[\s._\-|:]+)?\b(?:E|EP|CAP\.?|EPISODIO|CAPITULO)\s*(\d{1,3})\b(.*)$/i);
            if (match) {
                const season = 1;
                const episode = parseInt(match[2], 10);
                const seriesTitle = (match[1] || '').trim();
                const formattedSuffix = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
                return { season, episode, formattedSuffix, cleanSeriesTitle: seriesTitle };
            }
        }

        return null;
    };

    const getSeriesEpisodeTitle = (value: string, fallbackTvgName?: string) => {
        const epInfo = parseEpisodeInfo(value, fallbackTvgName);
        if (epInfo) {
            return {
                title: epInfo.cleanSeriesTitle || normalizeTmdbTitle(value),
                isEpisode: true,
                epInfo,
            };
        }

        const normalized = normalizeTmdbTitle(value);
        return {
            title: normalized,
            isEpisode: false,
            epInfo: null,
        };
    };

    const getConsecutiveSeriesEpisodes = (channel: Channel): Channel[] => {
        const channelIndex = channels.findIndex((item) => item.id === channel.id);
        const { title: seriesTitle, isEpisode } = getSeriesEpisodeTitle(channel.name, channel.tvgName);

        if (channelIndex === -1 || !isEpisode) return [channel];

        const belongsToSeries = (item: Channel) => {
            const itemInfo = getSeriesEpisodeTitle(item.name, item.tvgName);
            return item.groupTitle === channel.groupTitle
                && itemInfo.isEpisode
                && itemInfo.title.toLocaleLowerCase() === seriesTitle.toLocaleLowerCase();
        };

        let firstIndex = channelIndex;
        let lastIndex = channelIndex;

        while (firstIndex > 0 && belongsToSeries(channels[firstIndex - 1])) firstIndex -= 1;
        while (lastIndex < channels.length - 1 && belongsToSeries(channels[lastIndex + 1])) lastIndex += 1;

        return channels.slice(firstIndex, lastIndex + 1);
    };

    const getEpisodeSortKey = (ch: Channel): number => {
        const ep = parseEpisodeInfo(ch.name, ch.tvgName);
        if (!ep) return 999999;
        return ep.season * 10000 + ep.episode;
    };

    const extractYearFromTitle = (value: string): { title: string; year: number | null } => {
        const normalized = normalizeTmdbTitle(value);
        const yearMatch = normalized.match(/(?:\(|\[)?(19\d{2}|20\d{2})(?:\)|\])?\s*$/);
        const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
        const title = normalized
            .replace(/\s*(?:\(|\[)?(?:19\d{2}|20\d{2})(?:\)|\])?\s*$/, '')
            .trim();

        return {
            title: title || normalized,
            year,
        };
    };

    const generateTmdbQueryCandidates = (rawTitle: string): string[] => {
        const { title } = extractYearFromTitle(rawTitle);
        const candidates = new Set<string>();
        const normalized = normalizeTmdbTitle(rawTitle);
        const clean = normalizeTmdbTitle(title);
        const strippedRaw = stripTmdbNoiseTokens(rawTitle);
        const strippedClean = stripTmdbNoiseTokens(clean);
        const strippedNoYear = extractYearFromTitle(strippedRaw).title;

        const addCandidate = (candidate: string) => {
            const normalizedCandidate = normalizeTmdbTitle(candidate);
            if (normalizedCandidate) {
                candidates.add(normalizedCandidate);
                candidates.add(normalizedCandidate.replace(/'/g, ''));
            }
        };

        addCandidate(clean);
        addCandidate(normalized);
        addCandidate(strippedRaw);
        addCandidate(strippedClean);
        addCandidate(strippedNoYear);

        if (clean.includes(':')) {
            const beforeColon = clean.split(':')[0].trim();
            if (beforeColon.length >= 3) addCandidate(beforeColon);
        }

        if (clean.includes('-')) {
            const beforeDash = clean.split('-')[0].trim();
            if (beforeDash.length >= 3) addCandidate(beforeDash);
        }

        if (strippedClean.includes(':')) {
            const beforeColon = strippedClean.split(':')[0].trim();
            if (beforeColon.length >= 3) addCandidate(beforeColon);
        }

        if (strippedClean.includes('-')) {
            const beforeDash = strippedClean.split('-')[0].trim();
            if (beforeDash.length >= 3) addCandidate(beforeDash);
        }

        return Array.from(candidates).filter((candidate) => candidate.length >= 2);
    };

    const searchTmdbWithFallbacks = async (
        rawQuery: string,
        mediaType: TmdbMediaType,
        apiKey: string
    ): Promise<TmdbSearchItem[]> => {
        const { year } = extractYearFromTitle(rawQuery);
        const candidates = generateTmdbQueryCandidates(rawQuery);
        const languageAttempts: Array<'en-US' | 'es-ES'> = ['en-US', 'es-ES'];

        for (const candidate of candidates) {
            for (const language of languageAttempts) {
                const params = new URLSearchParams({
                    api_key: apiKey,
                    query: candidate,
                    language,
                    page: '1',
                    include_adult: 'false',
                });

                if (year) {
                    if (mediaType === 'movie') {
                        params.set('year', String(year));
                    } else {
                        params.set('first_air_date_year', String(year));
                    }
                }

                const tmdbUrl = `https://api.themoviedb.org/3/search/${mediaType}?${params.toString()}`;
                const response = await fetch(tmdbUrl, {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                    },
                });

                if (!response.ok) {
                    continue;
                }

                const data = (await response.json()) as {
                    results?: Array<{
                        id: number;
                        title?: string;
                        name?: string;
                        popularity?: number;
                        vote_count?: number;
                        vote_average?: number;
                    }>;
                };

                const normalizedResults: TmdbSearchItem[] = (data.results || []).map((item) => ({
                    id: item.id,
                    name: item.title || item.name || '',
                    popularity: item.popularity || 0,
                    voteCount: item.vote_count || 0,
                    rating: typeof item.vote_average === 'number' ? item.vote_average.toFixed(1) : undefined,
                }));

                if (normalizedResults.length > 0) {
                    return normalizedResults;
                }
            }
        }

        return [];
    };

    const extractTmdbIdFromTvgId = (tvgId: string): number | null => {
        const value = (tvgId || '').trim();
        if (!value) return null;

        if (/^\d+$/.test(value)) {
            const numeric = Number.parseInt(value, 10);
            return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
        }

        const match = value.match(/(?:^|\D)(\d{2,})(?:\D|$)/);
        if (!match) return null;

        const numeric = Number.parseInt(match[1], 10);
        return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
    };

    const extractImdbIdFromTvgId = (tvgId: string): string | null => {
        const value = (tvgId || '').trim();
        if (!value) return null;

        const match = value.match(/(?:^|[^a-z0-9])(tt\d{6,10})(?:[^a-z0-9]|$)/i);
        return match ? match[1].toLowerCase() : null;
    };

    const findTmdbIdByImdbId = async (
        imdbId: string,
        preferredTypes: TmdbMediaType[],
        apiKey: string
    ): Promise<{ tmdbId: number; mediaType: TmdbMediaType } | null> => {
        const params = new URLSearchParams({
            api_key: apiKey,
            external_source: 'imdb_id',
        });
        const response = await fetch(`https://api.themoviedb.org/3/find/${encodeURIComponent(imdbId)}?${params.toString()}`);
        if (!response.ok) return null;

        const data = await response.json() as {
            movie_results?: Array<{ id?: number }>;
            tv_results?: Array<{ id?: number }>;
            tv_episode_results?: Array<{ show_id?: number }>;
        };

        for (const mediaType of preferredTypes) {
            if (mediaType === 'movie') {
                const movieId = data.movie_results?.[0]?.id;
                if (typeof movieId === 'number' && Number.isFinite(movieId) && movieId > 0) {
                    return { tmdbId: movieId, mediaType: 'movie' };
                }
            } else {
                const tvId = data.tv_results?.[0]?.id;
                if (typeof tvId === 'number' && Number.isFinite(tvId) && tvId > 0) {
                    return { tmdbId: tvId, mediaType: 'tv' };
                }
                const episodeShowId = data.tv_episode_results?.[0]?.show_id;
                if (typeof episodeShowId === 'number' && Number.isFinite(episodeShowId) && episodeShowId > 0) {
                    return { tmdbId: episodeShowId, mediaType: 'tv' };
                }
            }
        }

        return null;
    };

    // Recupera un posible ID de TMDB embebido en la URL del logo (p.ej. "tmdb-12345" o ".../12345.jpg")
    const extractTmdbIdFromLogoUrl = (logoUrl: string): number | null => {
        const value = (logoUrl || '').trim();
        if (!value) return null;

        const explicitMatch = value.match(/tmdb[^0-9]{0,3}(\d{2,8})/i);
        if (explicitMatch) {
            const numeric = Number.parseInt(explicitMatch[1], 10);
            if (Number.isFinite(numeric) && numeric > 0) return numeric;
        }

        try {
            const { pathname } = new URL(value);
            const fileName = pathname.split('/').filter(Boolean).pop() || '';
            const baseName = fileName.replace(/\.[a-z0-9]+$/i, '');
            if (/^\d{2,8}$/.test(baseName)) {
                const numeric = Number.parseInt(baseName, 10);
                if (Number.isFinite(numeric) && numeric > 0) return numeric;
            }
        } catch {
            // URL inválida, se ignora
        }

        return null;
    };

    // Comprueba de forma laxa si el título recuperado coincide con el nombre del canal
    const isLikelyTmdbTitleMatch = (candidateTitle: string, rawQuery: string): boolean => {
        const normalizedCandidate = stripTmdbNoiseTokens(candidateTitle).toLowerCase();
        const normalizedQuery = stripTmdbNoiseTokens(rawQuery).toLowerCase();
        if (!normalizedCandidate || !normalizedQuery) return false;
        return normalizedCandidate.includes(normalizedQuery) || normalizedQuery.includes(normalizedCandidate);
    };

    const ALLOWED_STREAMING_PLATFORMS: Array<{ match: RegExp; name: string }> = [
        { match: /\b(movistar\+?|movistar\s*plus|\bm\+(?!\w))\b/i, name: 'Movistar+' },
        { match: /\b(netflix)\b/i, name: 'Netflix' },
        { match: /\b(prime\s*video|amazon\s*prime|prime|amazon)\b/i, name: 'Amazon' },
        { match: /\b(hbo|max)\b/i, name: 'HBO' },
        { match: /\b(disney\+?|disney\s*plus)\b/i, name: 'Disney+' },
        { match: /\b(apple\s*tv\+?|apple\s*tv)\b/i, name: 'Apple TV+' },
    ];

    const detectTmdbPlatform = (
        channel: Channel,
        detail?: { networks?: Array<{ name: string }>; watchProviders?: string[] } | null
    ): string => {
        // 1. Comprobar watch/providers de TMDB (proveedores de suscripción flatrate)
        if (detail?.watchProviders && detail.watchProviders.length > 0) {
            for (const prov of detail.watchProviders) {
                for (const p of ALLOWED_STREAMING_PLATFORMS) {
                    if (p.match.test(prov)) {
                        return p.name;
                    }
                }
            }
        }

        // 2. Comprobar networks de TMDB (especialmente para series)
        if (detail?.networks && detail.networks.length > 0) {
            for (const net of detail.networks) {
                for (const p of ALLOWED_STREAMING_PLATFORMS) {
                    if (p.match.test(net.name)) {
                        return p.name;
                    }
                }
            }
        }

        // 3. Comprobar mención de plataforma en datos del canal (groupTitle, name, url)
        const channelText = `${channel.groupTitle || ''} ${channel.name || ''} ${channel.url || ''}`;
        for (const p of ALLOWED_STREAMING_PLATFORMS) {
            if (p.match.test(channelText)) {
                return p.name;
            }
        }

        // 4. Fallback estándar para todas las demás plataformas (Tivify, Atresplayer, etc.) o sin plataforma
        return 'VOD';
    };

    const detectTmdbGenre = (detail?: { genres?: Array<{ id: number; name: string }> } | null): string => {
        if (!detail?.genres || detail.genres.length === 0) {
            return 'General';
        }
        let genre = detail.genres[0].name.trim();
        if (/^suspense$/i.test(genre)) {
            return 'Thriller';
        }
        if (/^science fiction|ciencia ficci[oó]n$/i.test(genre)) {
            return 'Ciencia Ficción';
        }
        return genre.charAt(0).toUpperCase() + genre.slice(1);
    };

    const fetchTmdbDetail = async (id: number, mediaType: TmdbMediaType, apiKey: string) => {
        const params = new URLSearchParams({
            api_key: apiKey,
            language: 'es-ES',
            append_to_response: 'watch/providers,credits,videos,images',
            include_image_language: 'es,en,null',
        });

        const response = await fetch(`https://api.themoviedb.org/3/${mediaType}/${id}?${params.toString()}`, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
            },
        });

        if (!response.ok) {
            return null;
        }

        const data = (await response.json()) as any;

        const localizedName = (data.title || data.name || '').trim();
        const posters: Array<{ file_path: string; iso_639_1?: string | null }> = Array.isArray(data.images?.posters)
            ? data.images.posters
            : [];
        const backdrops: Array<{ file_path: string }> = Array.isArray(data.images?.backdrops)
            ? data.images.backdrops
            : [];
        const logos: Array<{ file_path: string }> = Array.isArray(data.images?.logos)
            ? data.images.logos
            : [];
        const allImageFileNames = new Set<string>();
        [
            data.poster_path,
            data.backdrop_path,
            ...posters.map((p) => p.file_path),
            ...backdrops.map((b) => b.file_path),
            ...logos.map((l) => l.file_path),
        ].forEach((filePath) => {
            if (typeof filePath !== 'string') return;
            const fileName = filePath.split('/').filter(Boolean).pop();
            if (fileName) {
                allImageFileNames.add(fileName.toLowerCase());
            }
        });
        // Prioridad: póster vertical con texto en español (cartelera de cines)
        const esPoster = posters.find((p) => p.iso_639_1 === 'es');
        const selectedPosterPath = esPoster?.file_path || data.poster_path || posters[0]?.file_path || '';
        const poster = selectedPosterPath ? `https://image.tmdb.org/t/p/w500${selectedPosterPath}` : '';
        const backdrop = data.backdrop_path ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}` : '';
        const imagePath = selectedPosterPath || data.backdrop_path || '';
        const logoUrl = imagePath ? `https://image.tmdb.org/t/p/w500${imagePath}` : '';
        const rating = typeof data.vote_average === 'number' ? data.vote_average.toFixed(1) : '';

        const genres: Array<{ id: number; name: string }> = Array.isArray(data.genres) ? data.genres : [];
        const networks: Array<{ id: number; name: string }> = Array.isArray(data.networks) ? data.networks : [];

        const wpResults = data['watch/providers']?.results || {};
        const esProviders: Array<{ provider_name: string }> = wpResults.ES?.flatrate || [];
        const usProviders: Array<{ provider_name: string }> = wpResults.US?.flatrate || [];
        const watchProviders: string[] = [
            ...esProviders.map((p: any) => p.provider_name),
            ...usProviders.map((p: any) => p.provider_name),
        ];

        let director = '';
        if (mediaType === 'movie') {
            const directors = (data.credits?.crew || [])
                .filter((c: any) => c.job === 'Director')
                .map((c: any) => c.name);
            director = directors.join(', ');
        } else {
            const tvDirectors = (data.credits?.crew || [])
                .filter((c: any) => c.job === 'Director')
                .map((c: any) => c.name);
            const creators = (data.created_by || []).map((c: any) => c.name);
            director = tvDirectors.length > 0 ? tvDirectors.join(', ') : creators.join(', ');
        }

        const releaseDate = (data.release_date || data.first_air_date || '').trim();
        const genre = genres.length > 0 ? detectTmdbGenre({ genres }) : '';

        let streamingPlatform = '';
        if (esProviders.length > 0) {
            for (const prov of esProviders) {
                for (const p of ALLOWED_STREAMING_PLATFORMS) {
                    if (p.match.test(prov.provider_name)) {
                        streamingPlatform = p.name;
                        break;
                    }
                }
                if (streamingPlatform) break;
            }
            if (!streamingPlatform) {
                streamingPlatform = 'VOD';
            }
        }

        const castMembers = (data.credits?.cast || [])
            .slice(0, 5)
            .map((c: any) => c.name)
            .filter(Boolean);
        const cast = castMembers.join(', ');

        const overview = (data.overview || '').trim();

        let duration = '';
        if (data.runtime) {
            duration = `${data.runtime} min`;
        } else if (Array.isArray(data.episode_run_time) && data.episode_run_time.length > 0) {
            duration = `${data.episode_run_time[0]} min`;
        } else if (data.last_episode_to_air?.runtime) {
            duration = `${data.last_episode_to_air.runtime} min`;
        }

        const videos: Array<{ site: string; type: string; key: string; iso_639_1?: string; iso_3166_1?: string; name?: string }> =
            Array.isArray(data.videos?.results) ? data.videos.results : [];
        const esTrailer = videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && (v.iso_639_1 === 'es' || v.iso_3166_1 === 'ES'))
            || videos.find((v) => v.site === 'YouTube' && (v.iso_639_1 === 'es' || v.iso_3166_1 === 'ES'))
            || videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer');
        const trailer = esTrailer?.key ? `https://www.youtube.com/watch?v=${esTrailer.key}` : '';

        return {
            localizedName,
            logoUrl,
            poster,
            backdrop,
            allImageFileNames,
            rating,
            genres,
            networks,
            watchProviders,
            director,
            releaseDate,
            genre,
            streamingPlatform,
            cast,
            overview,
            duration,
            trailer,
        };
    };

    const findVerifiedTmdbByExistingIdAndLogo = async (
        targets: Channel[],
        primaryType: TmdbMediaType,
        apiKey: string
    ) => {
        const candidate = targets.find((ch) => (
            Boolean(extractTmdbIdFromTvgId(ch.tvgId || '')) && Boolean(extractImageFileName(ch.tvgLogo || ''))
        ));
        if (!candidate) return null;

        const existingTmdbId = extractTmdbIdFromTvgId(candidate.tvgId || '');
        const logoFileName = extractImageFileName(candidate.tvgLogo || '');
        if (!existingTmdbId || !logoFileName) return null;

        const secondaryType: TmdbMediaType = primaryType === 'movie' ? 'tv' : 'movie';
        for (const candidateType of [primaryType, secondaryType] as const) {
            try {
                const detail = await fetchTmdbDetail(existingTmdbId, candidateType, apiKey);
                if (detail?.allImageFileNames.has(logoFileName)) {
                    return {
                        tmdbId: existingTmdbId,
                        mediaType: candidateType,
                        detail,
                    };
                }
            } catch {
                // Si falla la consulta del ID existente, se continúa con la búsqueda normal
            }
        }

        return null;
    };

    const fetchTmdbSeasonDetail = async (tvId: number, seasonNumber: number, apiKey: string) => {
        const params = new URLSearchParams({
            api_key: apiKey,
            language: 'es-ES',
            append_to_response: 'images',
            include_image_language: 'es,null,en',
        });

        try {
            const response = await fetch(`https://api.themoviedb.org/3/tv/${tvId}/season/${seasonNumber}?${params.toString()}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                },
            });

            if (!response.ok) {
                return null;
            }

            const data = (await response.json()) as any;
            const posters: Array<{ file_path: string; iso_639_1?: string | null }> = Array.isArray(data.images?.posters)
                ? data.images.posters
                : [];
            const esPoster = posters.find((p) => p.iso_639_1 === 'es');
            const selectedSeasonPosterPath = esPoster?.file_path || data.poster_path || posters[0]?.file_path || '';
            const seasonPoster = selectedSeasonPosterPath ? `https://image.tmdb.org/t/p/w500${selectedSeasonPosterPath}` : '';

            const episodeStills = new Map<number, string>();
            const episodes: Array<{ episode_number?: number; still_path?: string | null }> = Array.isArray(data.episodes)
                ? data.episodes
                : [];
            episodes.forEach((ep) => {
                if (typeof ep.episode_number === 'number' && ep.still_path) {
                    episodeStills.set(ep.episode_number, `https://image.tmdb.org/t/p/w500${ep.still_path}`);
                }
            });

            return {
                seasonPoster,
                episodeStills,
            };
        } catch {
            return null;
        }
    };

    const buildTmdbFieldUpdates = (
        detail: Awaited<ReturnType<typeof fetchTmdbDetail>>,
        selectedFields: Record<TmdbExtractionFieldKey, boolean>
    ): Partial<Channel> => {
        if (!detail) return {};
        const fieldUpdates: Partial<Channel> = {};

        if (selectedFields.director && detail.director) {
            fieldUpdates.director = detail.director;
        }
        if (selectedFields.releaseDate && detail.releaseDate) {
            fieldUpdates.releaseDate = detail.releaseDate;
        }
        if (selectedFields.genre && detail.genre) {
            fieldUpdates.genre = detail.genre;
        }
        if (selectedFields.streamingPlatform && detail.streamingPlatform) {
            fieldUpdates.streamingPlatform = detail.streamingPlatform;
        }
        if (selectedFields.cast && detail.cast) {
            fieldUpdates.cast = detail.cast;
        }
        if (selectedFields.overview && detail.overview) {
            fieldUpdates.overview = detail.overview;
        }
        if (selectedFields.duration && detail.duration) {
            fieldUpdates.duration = detail.duration;
        }
        if (selectedFields.poster && detail.poster) {
            fieldUpdates.poster = detail.poster;
            fieldUpdates.tvgLogo = detail.poster;
        }
        if (selectedFields.backdrop && detail.backdrop) {
            fieldUpdates.backdrop = detail.backdrop;
        }
        if (selectedFields.localizedName && detail.localizedName) {
            let formattedName = detail.localizedName;
            const yearMatch = detail.releaseDate?.match(/\b(\d{4})\b/);
            const releaseYear = yearMatch ? yearMatch[1] : '';
            if (releaseYear) {
                if (/\(\d{4}\)$/.test(formattedName)) {
                    formattedName = formattedName.replace(/\(\d{4}\)$/, `(${releaseYear})`);
                } else if (!formattedName.includes(`(${releaseYear})`)) {
                    formattedName = `${formattedName} (${releaseYear})`;
                }
            }
            fieldUpdates.name = formattedName;
        }
        if (selectedFields.trailer && detail.trailer) {
            fieldUpdates.trailer = detail.trailer;
        }

        return fieldUpdates;
    };

    const buildChannelUpdateFromTmdbDetail = async (
        channel: Channel,
        resolvedId: number,
        resolvedMediaType: TmdbMediaType,
        detail: NonNullable<Awaited<ReturnType<typeof fetchTmdbDetail>>>,
        tmdbApiKey: string,
        seasonCache: Map<string, Awaited<ReturnType<typeof fetchTmdbSeasonDetail>>>,
        includeTvgId: boolean
    ): Promise<Partial<Channel>> => {
        const effectiveMediaType: TmdbMediaType = isDefiniteSeriesChannel(channel) ? 'tv' : resolvedMediaType;
        let targetGroupTitle: string | undefined = undefined;
        if (assignTmdbGroup) {
            const detectedPlatform = detectTmdbPlatform(channel, detail);
            const detectedGenre = detectTmdbGenre(detail);
            const formattedType = effectiveMediaType === 'movie' ? 'Movies' : 'Series';
            targetGroupTitle = `${formattedType} - ${detectedPlatform} | ${detectedGenre}`;
        }

        const customFieldUpdates = buildTmdbFieldUpdates(detail, tmdbExtractionFields);
        const targetUpdates: Partial<Channel> = {
            ...(includeTvgId ? { tvgId: String(resolvedId) } : {}),
            ...(detail.rating ? { rating: detail.rating } : {}),
            ...(targetGroupTitle ? { groupTitle: targetGroupTitle } : {}),
            ...customFieldUpdates,
        };

        if (effectiveMediaType === 'tv') {
            const epInfo = parseEpisodeInfo(channel.name, channel.tvgName);
            if (epInfo) {
                if (tmdbExtractionFields.localizedName) {
                    const seriesName = detail.localizedName?.trim() || epInfo.cleanSeriesTitle;
                    if (seriesName) {
                        targetUpdates.name = `${seriesName} ${epInfo.formattedSuffix}`;
                    }
                }

                if (tmdbExtractionFields.poster) {
                    const seasonKey = `${resolvedId}:${epInfo.season}`;
                    let seasonData = seasonCache.get(seasonKey);
                    if (seasonData === undefined) {
                        seasonData = await fetchTmdbSeasonDetail(resolvedId, epInfo.season, tmdbApiKey);
                        seasonCache.set(seasonKey, seasonData);
                    }

                    if (epInfo.episode === 1) {
                        const ep1Poster = seasonData?.seasonPoster || detail.poster || '';
                        if (ep1Poster) {
                            targetUpdates.tvgLogo = ep1Poster;
                            targetUpdates.poster = ep1Poster;
                        }
                    } else {
                        const episodeImage = seasonData?.episodeStills.get(epInfo.episode);
                        if (episodeImage) {
                            targetUpdates.tvgLogo = episodeImage;
                            targetUpdates.poster = episodeImage;
                        }
                    }
                }
            }
        } else if (!detail.poster) {
            delete targetUpdates.tvgLogo;
        }

        // En ningún caso se puede modificar el tvg-name original del canal
        delete targetUpdates.tvgName;

        return targetUpdates;
    };

    // Botón principal TMDB: toma el tvg-id como TMDB-id de los canales seleccionados
    // y rellena/actualiza los campos seleccionados (y el grupo con formato si está activado).
    const handleFillFromTmdbByTvgId = async () => {
        if (isAssigningTmdbIds) return;

        const tmdbApiKey = settingsHook.tmdbApiKey.trim();
        if (!tmdbApiKey) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        const selectedChannelSet = new Set(selectedChannels);
        const targets = channels.filter((channel) => selectedChannelSet.has(channel.id));
        if (targets.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        const updates = new Map<string, Partial<Channel>>();
        const detailCache = new Map<string, Awaited<ReturnType<typeof fetchTmdbDetail>>>();
        const seasonCache = new Map<string, Awaited<ReturnType<typeof fetchTmdbSeasonDetail>>>();
        let processed = 0;
        let noTmdbId = 0;
        let notFound = 0;
        let skippedLive = 0;
        let errors = 0;
        const concurrency = 3;

        const getCachedDetail = async (id: number, type: TmdbMediaType) => {
            const key = `${type}:${id}`;
            if (detailCache.has(key)) {
                return detailCache.get(key) || null;
            }
            const detail = await fetchTmdbDetail(id, type, tmdbApiKey);
            detailCache.set(key, detail);
            return detail;
        };

        setIsAssigningTmdbIds(true);
        setTmdbProgress({ processed: 0, total: targets.length });

        try {
            for (let index = 0; index < targets.length; index += concurrency) {
                const batch = targets.slice(index, index + concurrency);

                await Promise.all(batch.map(async (channel) => {
                    try {
                        const tmdbId = extractTmdbIdFromTvgId(channel.tvgId || '');
                        if (!tmdbId) {
                            noTmdbId += 1;
                            return;
                        }

                        const isSeries = isDefiniteSeriesChannel(channel);
                        const classification = detectGroupClassification(channel.groupTitle || '');
                        if (!isSeries && classification === 'live') {
                            skippedLive += 1;
                            return;
                        }

                        const candidateTypes: TmdbMediaType[] = isSeries
                            ? ['tv']
                            : classification === 'tv'
                                ? ['tv', 'movie']
                                : ['movie', 'tv'];

                        let resolvedMediaType: TmdbMediaType = candidateTypes[0];
                        let detail: Awaited<ReturnType<typeof fetchTmdbDetail>> = null;
                        for (const candidateType of candidateTypes) {
                            detail = await getCachedDetail(tmdbId, candidateType);
                            if (detail) {
                                resolvedMediaType = candidateType;
                                break;
                            }
                        }

                        if (!detail) {
                            notFound += 1;
                            return;
                        }

                        const channelUpdate = await buildChannelUpdateFromTmdbDetail(
                            channel,
                            tmdbId,
                            resolvedMediaType,
                            detail,
                            tmdbApiKey,
                            seasonCache,
                            false
                        );

                        if (Object.keys(channelUpdate).length > 0) {
                            updates.set(channel.id, channelUpdate);
                        } else {
                            notFound += 1;
                        }
                    } catch {
                        errors += 1;
                    } finally {
                        processed += 1;
                        setTmdbProgress({ processed, total: targets.length });
                    }
                }));
            }

            if (updates.size > 0) {
                channelsHook.setChannels((previous) => previous.map((channel) => {
                    const update = updates.get(channel.id);
                    if (!update) return channel;

                    const { tvgName: _ignoredTvgName, ...safeUpdate } = update;
                    return {
                        ...channel,
                        ...safeUpdate,
                    };
                }));
                channelsHook.saveStateToHistory();
            }

            setTmdbMetadataRunSummary({
                scopeLabel: 'canales seleccionados (usando tvg-id como TMDB-id)',
                updated: updates.size,
                noTmdbId,
                notFound,
                skippedLive,
                errors,
            });
            setShowTmdbMetadataResultModal(true);
        } finally {
            setIsAssigningTmdbIds(false);
            setTmdbProgress(null);
        }
    };

    // Botón "Encontrar TMDB-id": busca el TMDB-id usando los campos que ya tiene cada fila
    // y lo cruza contra el tvg-logo para corroborar que corresponde. Solo asigna tvg-id.
    // Nunca modifica tvg-name ni el resto de campos.
    const handleDeepTmdbReview = async () => {
        if (isSyncingTmdbMetadata) return;

        const tmdbApiKey = settingsHook.tmdbApiKey.trim();
        if (!tmdbApiKey) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        const selectedChannelSet = new Set(selectedChannels);
        const targets = channels.filter((channel) => selectedChannelSet.has(channel.id));

        if (targets.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        const updates = new Map<string, string>();
        const detailCache = new Map<string, Awaited<ReturnType<typeof fetchTmdbDetail>>>();
        const seasonCache = new Map<string, Awaited<ReturnType<typeof fetchTmdbSeasonDetail>>>();
        let processed = 0;
        let noQuery = 0;
        let notFound = 0;
        let errors = 0;
        const concurrency = 3;

        const getCachedDetail = async (id: number, type: TmdbMediaType) => {
            const key = `${type}:${id}`;
            if (detailCache.has(key)) {
                return detailCache.get(key) || null;
            }
            const detail = await fetchTmdbDetail(id, type, tmdbApiKey);
            detailCache.set(key, detail);
            return detail;
        };

        setIsSyncingTmdbMetadata(true);
        setTmdbMetadataProgress({ processed: 0, total: targets.length });

        try {
            for (let index = 0; index < targets.length; index += concurrency) {
                const batch = targets.slice(index, index + concurrency);

                await Promise.all(batch.map(async (channel) => {
                    try {
                        const isSeries = isDefiniteSeriesChannel(channel);
                        const classification = detectGroupClassification(channel.groupTitle || '');
                        if (!isSeries && classification === 'live') {
                            notFound += 1;
                            return;
                        }

                        const sourceLogoFile = extractImageFileName(channel.tvgLogo || '');
                        if (!sourceLogoFile) {
                            notFound += 1;
                            return;
                        }

                        const rawName = (channel.name || '').trim();
                        const rawTvgName = (channel.tvgName || '').trim();
                        const cleanedFromName = getDeepTmdbQuery(rawName);
                        const cleanedFromTvgName = rawTvgName ? getDeepTmdbQuery(rawTvgName) : '';
                        const queryTitles: string[] = [];
                        if (cleanedFromName) queryTitles.push(cleanedFromName);
                        if (cleanedFromTvgName && !queryTitles.includes(cleanedFromTvgName)) {
                            queryTitles.push(cleanedFromTvgName);
                        }

                        if (queryTitles.length === 0) {
                            noQuery += 1;
                            return;
                        }

                        const releaseDateYear = channel.releaseDate?.match(/\b(19\d{2}|20\d{2})\b/)?.[1];
                        const titleYear = extractYearFromTitle(rawName).year || extractYearFromTitle(rawTvgName).year;
                        const year = releaseDateYear || (titleYear ? String(titleYear) : '');

                        const candidateTypes: TmdbMediaType[] = isSeries
                            ? ['tv']
                            : classification === 'tv'
                                ? ['tv', 'movie']
                                : ['movie', 'tv'];

                        const epInfo = isSeries ? parseEpisodeInfo(channel.name, channel.tvgName) : null;

                        let matchedId: number | null = null;

                        for (const candidateType of candidateTypes) {
                            for (const baseTitle of queryTitles) {
                                const searchQuery = year ? `${baseTitle} (${year})` : baseTitle;
                                const results = await searchTmdbWithFallbacks(searchQuery, candidateType, tmdbApiKey);
                                if (results.length === 0) continue;

                                const bestResult = getBestTmdbResult(results, baseTitle);
                                const orderedCandidates: TmdbSearchItem[] = [];
                                if (bestResult) {
                                    orderedCandidates.push(bestResult);
                                }
                                for (const item of results) {
                                    if (orderedCandidates.length >= 5) break;
                                    if (!orderedCandidates.some((c) => c.id === item.id)) {
                                        orderedCandidates.push(item);
                                    }
                                }

                                for (const candidate of orderedCandidates) {
                                    const detail = await getCachedDetail(candidate.id, candidateType);
                                    if (!detail) continue;

                                    let logoMatches =
                                        detail.allImageFileNames.has(sourceLogoFile) ||
                                        hasMatchingTmdbLogo(channel.tvgLogo, detail.logoUrl);

                                    // En series, el tvg-logo del episodio puede ser el póster de la temporada o el still del capítulo
                                    if (!logoMatches && candidateType === 'tv' && epInfo) {
                                        const seasonKey = `${candidate.id}:${epInfo.season}`;
                                        let seasonData = seasonCache.get(seasonKey);
                                        if (seasonData === undefined) {
                                            seasonData = await fetchTmdbSeasonDetail(candidate.id, epInfo.season, tmdbApiKey);
                                            seasonCache.set(seasonKey, seasonData);
                                        }
                                        if (seasonData) {
                                            const seasonPosterFile = extractImageFileName(seasonData.seasonPoster || '');
                                            const epStillFile = extractImageFileName(seasonData.episodeStills.get(epInfo.episode) || '');
                                            if (
                                                (seasonPosterFile && seasonPosterFile === sourceLogoFile) ||
                                                (epStillFile && epStillFile === sourceLogoFile)
                                            ) {
                                                logoMatches = true;
                                            }
                                        }
                                    }

                                    if (logoMatches) {
                                        matchedId = candidate.id;
                                        break;
                                    }
                                }

                                if (matchedId) break;
                            }

                            if (matchedId) break;
                        }

                        if (!matchedId) {
                            notFound += 1;
                            return;
                        }

                        updates.set(channel.id, String(matchedId));
                    } catch {
                        errors += 1;
                    } finally {
                        processed += 1;
                        setTmdbMetadataProgress({ processed, total: targets.length });
                    }
                }));
            }

            if (updates.size > 0) {
                channelsHook.setChannels((previous) => previous.map((channel) => {
                    const matchedTvgId = updates.get(channel.id);
                    if (!matchedTvgId) return channel;

                    return {
                        ...channel,
                        tvgId: matchedTvgId,
                    };
                }));
                channelsHook.saveStateToHistory();
            }

            setTmdbRunSummary({
                groupName: 'canales seleccionados (verificados por logo)',
                mediaTypeLabel: 'Encontrar TMDB-id',
                updated: updates.size,
                noQuery,
                notFound,
                errors,
                recoveredFromLogo: 0,
            });
            setShowTmdbResultModal(true);
        } finally {
            setIsSyncingTmdbMetadata(false);
            setTmdbMetadataProgress(null);
        }
    };

    // Botón "IMDb → TMDB-id": detecta si tvg-id contiene un IMDb ID (tt...) y lo reemplaza
    // por su TMDB ID equivalente mediante /3/find/{imdb_id}?external_source=imdb_id.
    const handleConvertImdbToTmdbId = async () => {
        if (isConvertingImdbIds) return;

        const tmdbApiKey = settingsHook.tmdbApiKey.trim();
        if (!tmdbApiKey) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        const selectedChannelSet = new Set(selectedChannels);
        const targets = channels.filter((channel) => selectedChannelSet.has(channel.id));
        if (targets.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        const updates = new Map<string, string>();
        const imdbCache = new Map<string, { tmdbId: number; mediaType: TmdbMediaType } | null>();
        let processed = 0;
        let noImdbId = 0;
        let notFound = 0;
        let errors = 0;
        const concurrency = 3;

        setIsConvertingImdbIds(true);
        setImdbConvertProgress({ processed: 0, total: targets.length });

        try {
            for (let index = 0; index < targets.length; index += concurrency) {
                const batch = targets.slice(index, index + concurrency);

                await Promise.all(batch.map(async (channel) => {
                    try {
                        const imdbId = extractImdbIdFromTvgId(channel.tvgId || '');
                        if (!imdbId) {
                            noImdbId += 1;
                            return;
                        }

                        const isSeries = isDefiniteSeriesChannel(channel);
                        const classification = detectGroupClassification(channel.groupTitle || '');
                        const preferredTypes: TmdbMediaType[] = isSeries || classification === 'tv'
                            ? ['tv', 'movie']
                            : ['movie', 'tv'];

                        const cacheKey = `${imdbId}:${preferredTypes.join(',')}`;
                        let resolved = imdbCache.get(cacheKey);
                        if (resolved === undefined) {
                            resolved = await findTmdbIdByImdbId(imdbId, preferredTypes, tmdbApiKey);
                            imdbCache.set(cacheKey, resolved);
                        }

                        if (!resolved) {
                            notFound += 1;
                            return;
                        }

                        updates.set(channel.id, String(resolved.tmdbId));
                    } catch {
                        errors += 1;
                    } finally {
                        processed += 1;
                        setImdbConvertProgress({ processed, total: targets.length });
                    }
                }));
            }

            if (updates.size > 0) {
                channelsHook.setChannels((previous) => previous.map((channel) => {
                    const convertedTvgId = updates.get(channel.id);
                    if (!convertedTvgId) return channel;

                    return {
                        ...channel,
                        tvgId: convertedTvgId,
                    };
                }));
                channelsHook.saveStateToHistory();
            }

            setTmdbRunSummary({
                groupName: 'canales seleccionados (IMDb ID → TMDB ID)',
                mediaTypeLabel: 'Conversión IMDb → TMDB-id',
                updated: updates.size,
                noQuery: noImdbId,
                notFound,
                errors,
                recoveredFromLogo: 0,
            });
            setShowTmdbResultModal(true);
        } finally {
            setIsConvertingImdbIds(false);
            setImdbConvertProgress(null);
        }
    };

    const handleSyncFilteredChannelsWithTmdb = async () => {
        if (isSyncingTmdbMetadata) return;

        const tmdbApiKey = settingsHook.tmdbApiKey.trim();
        if (!tmdbApiKey) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        if (displayChannels.length === 0) {
            alert('No hay canales filtrados para procesar en este momento.');
            return;
        }

        if (selectedChannels.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        const targetChannels = displayChannels.filter((ch) => selectedChannels.includes(ch.id));
        if (targetChannels.length === 0) {
            alert('No hay canales seleccionados en el listado filtrado.');
            return;
        }
        const total = targetChannels.length;
        const updates = new Map<string, { name?: string; tvgLogo?: string; rating?: string }>();

        let processed = 0;
        let noTmdbId = 0;
        let notFound = 0;
        let skippedLive = 0;
        let errors = 0;

        const concurrency = 3;

        setIsSyncingTmdbMetadata(true);
        setTmdbMetadataProgress({ processed: 0, total });

        try {
            for (let i = 0; i < targetChannels.length; i += concurrency) {
                const batch = targetChannels.slice(i, i + concurrency);

                await Promise.all(
                    batch.map(async (channel) => {
                        try {
                            const tmdbId = extractTmdbIdFromTvgId(channel.tvgId || '');
                            if (!tmdbId) {
                                noTmdbId += 1;
                                return;
                            }

                            const classification = detectGroupClassification(channel.groupTitle || '');
                            if (classification === 'live') {
                                skippedLive += 1;
                                return;
                            }

                            const primaryType: TmdbMediaType = classification === 'tv' ? 'tv' : 'movie';
                            const secondaryType: TmdbMediaType = primaryType === 'movie' ? 'tv' : 'movie';

                            const primaryResult = await fetchTmdbDetail(tmdbId, primaryType, tmdbApiKey);
                            const result = primaryResult || await fetchTmdbDetail(tmdbId, secondaryType, tmdbApiKey);

                            if (!result) {
                                notFound += 1;
                                return;
                            }

                            let nextName = result.localizedName?.trim();
                            if (nextName) {
                                const yearMatch = result.releaseDate?.match(/\b(\d{4})\b/);
                                const releaseYear = yearMatch ? yearMatch[1] : '';
                                if (releaseYear) {
                                    if (/\(\d{4}\)$/.test(nextName)) {
                                        nextName = nextName.replace(/\(\d{4}\)$/, `(${releaseYear})`);
                                    } else if (!nextName.includes(`(${releaseYear})`)) {
                                        nextName = `${nextName} (${releaseYear})`;
                                    }
                                }
                            }
                            const nextLogo = result.logoUrl?.trim();

                            const nextRating = result.rating?.trim();

                            if (nextName || nextLogo || nextRating) {
                                updates.set(channel.id, {
                                    ...(nextName ? { name: nextName } : {}),
                                    ...(nextLogo ? { tvgLogo: nextLogo } : {}),
                                    ...(nextRating ? { rating: nextRating } : {}),
                                });
                            } else {
                                notFound += 1;
                            }
                        } catch {
                            errors += 1;
                        } finally {
                            processed += 1;
                            setTmdbMetadataProgress({ processed, total });
                        }
                    })
                );
            }

            if (updates.size > 0) {
                channelsHook.setChannels((prev) =>
                    prev.map((ch) => {
                        const channelUpdate = updates.get(ch.id);
                        if (!channelUpdate) return ch;

                        return {
                            ...ch,
                            ...(channelUpdate.name ? { name: channelUpdate.name } : {}),
                            ...(channelUpdate.tvgLogo ? { tvgLogo: channelUpdate.tvgLogo } : {}),
                            ...(channelUpdate.rating ? { rating: channelUpdate.rating } : {}),
                        };
                    })
                );
                channelsHook.saveStateToHistory();
            }

            setTmdbMetadataRunSummary({
                scopeLabel: 'canales seleccionados',
                updated: updates.size,
                noTmdbId,
                notFound,
                skippedLive,
                errors,
            });
            setShowTmdbMetadataResultModal(true);
        } finally {
            setIsSyncingTmdbMetadata(false);
            setTmdbMetadataProgress(null);
        }
    };

    const getTmdbTargetChannels = () => channels.filter((ch) => ch.groupTitle === filterGroup && selectedChannels.includes(ch.id));

    const getChannelsForGroup = (groupName: string) => channels.filter((ch) => ch.groupTitle === groupName && selectedChannels.includes(ch.id));

    const buildTmdbPlanForAllGroups = (classification: Record<string, TmdbGroupClassification>): PendingTmdbPlan | null => {
        const allRealGroups = uniqueGroups.filter((group) => group !== 'Todos los canales');
        const seriesGroups = allRealGroups
            .filter((group) => classification[group] === 'tv')
            .map((groupName) => ({ groupName, mediaType: 'tv' as const }));
        const movieGroups = allRealGroups
            .filter((group) => !classification[group] || classification[group] === 'movie')
            .map((groupName) => ({ groupName, mediaType: 'movie' as const }));

        const executionGroups = [...seriesGroups, ...movieGroups].filter(
            ({ groupName }) => getChannelsForGroup(groupName).length > 0
        );

        if (executionGroups.length === 0) {
            return null;
        }

        const totalChannels = executionGroups.reduce((sum, group) => sum + getChannelsForGroup(group.groupName).length, 0);

        return {
            groups: executionGroups,
            totalChannels,
            label: 'todos los grupos seleccionados',
        };
    };

    const buildTmdbPlanForSingleGroup = (groupName: string, mediaType: TmdbMediaType): PendingTmdbPlan | null => {
        const targetChannels = getChannelsForGroup(groupName);
        if (targetChannels.length === 0) {
            return null;
        }

        return {
            groups: [{ groupName, mediaType }],
            totalChannels: targetChannels.length,
            label: `el grupo "${groupName}"`,
        };
    };

    const runAssignTmdbPlan = async (plan: PendingTmdbPlan) => {
        const tmdbApiKey = settingsHook.tmdbApiKey.trim();

        setIsAssigningTmdbIds(true);
        setTmdbProgress({ processed: 0, total: plan.totalChannels });

        const updates = new Map<string, Partial<Channel> & { tvgId: string }>();
        const seriesReorderMap = new Map<number, string>();
        const pendingLogoRetry: { channel: Channel; mediaType: TmdbMediaType }[] = [];
        let processed = 0;
        let noQueryCount = 0;
        let notFoundCount = 0;
        let errorCount = 0;
        let recoveredFromLogoCount = 0;
        let propagatedEpisodes = 0;
        const concurrency = 3;
        const processedSeriesBlocks = new Set<string>();

        try {
            for (const executionGroup of plan.groups) {
                const targetChannels = getChannelsForGroup(executionGroup.groupName);

                for (let i = 0; i < targetChannels.length; i += concurrency) {
                    const batch = targetChannels.slice(i, i + concurrency);

                    await Promise.all(
                        batch.map(async (channel) => {
                            const sourceTitle = (channel.tvgName || channel.name || '').trim();
                            const seriesEpisode = executionGroup.mediaType === 'tv'
                                ? getSeriesEpisodeTitle(sourceTitle)
                                : null;
                            const seriesTargets = seriesEpisode?.isEpisode
                                ? getConsecutiveSeriesEpisodes(channel)
                                : [channel];
                            const blockKey = seriesTargets[0].id;

                            if (seriesEpisode?.isEpisode && processedSeriesBlocks.has(blockKey)) {
                                processed += 1;
                                setTmdbProgress({ processed, total: plan.totalChannels });
                                return;
                            }
                            if (seriesEpisode?.isEpisode) processedSeriesBlocks.add(blockKey);

                            const query = seriesEpisode?.isEpisode ? seriesEpisode.title : sourceTitle;

                            if (!query) {
                                noQueryCount += 1;
                                processed += 1;
                                setTmdbProgress({ processed, total: plan.totalChannels });
                                return;
                            }

                            try {
                                const normalizedResults = await searchTmdbWithFallbacks(query, executionGroup.mediaType, tmdbApiKey);
                                const bestResult = getBestTmdbResult(normalizedResults, query);

                                if (bestResult?.id) {
                                    const tmdbDetail = await fetchTmdbDetail(bestResult.id, executionGroup.mediaType, tmdbApiKey);
                                    let targetGroupTitle: string | undefined = undefined;
                                    if (assignTmdbGroup) {
                                        const detectedPlatform = detectTmdbPlatform(channel, tmdbDetail);
                                        const detectedGenre = detectTmdbGenre(tmdbDetail);
                                        const formattedType = executionGroup.mediaType === 'movie' ? 'Movies' : 'Series';
                                        targetGroupTitle = `${formattedType} - ${detectedPlatform} | ${detectedGenre}`;
                                    }
                                    const customFieldUpdates = buildTmdbFieldUpdates(tmdbDetail, tmdbExtractionFields);

                                    if (executionGroup.mediaType === 'tv' && seriesTargets.length > 1) {
                                        const targetIndices = seriesTargets
                                            .map((t) => channels.findIndex((c) => c.id === t.id))
                                            .filter((idx) => idx !== -1)
                                            .sort((a, b) => a - b);

                                        const sortedTargets = [...seriesTargets].sort((a, b) => getEpisodeSortKey(a) - getEpisodeSortKey(b));

                                        targetIndices.forEach((pos, idx) => {
                                            seriesReorderMap.set(pos, sortedTargets[idx].id);
                                        });
                                    }

                                    seriesTargets.forEach((target) => {
                                        const inferredAudio = !target.audioLanguages
                                            ? detectAudioLanguages({ title: target.name, categoryName: target.groupTitle })
                                            : '';
                                        const targetUpdates: Partial<Channel> & { tvgId: string } = {
                                            tvgId: String(bestResult.id),
                                            rating: tmdbDetail?.rating || undefined,
                                            ...(inferredAudio ? { audioLanguages: inferredAudio } : {}),
                                            ...(targetGroupTitle ? { groupTitle: targetGroupTitle } : {}),
                                            ...customFieldUpdates,
                                        };

                                        if (executionGroup.mediaType === 'tv') {
                                            if (tmdbDetail?.poster) {
                                                targetUpdates.tvgLogo = tmdbDetail.poster;
                                                targetUpdates.poster = tmdbDetail.poster;
                                            } else {
                                                delete targetUpdates.tvgLogo;
                                            }

                                            const epInfo = parseEpisodeInfo(target.name, target.tvgName);
                                            if (epInfo) {
                                                const seriesName = tmdbDetail?.localizedName?.trim() || epInfo.cleanSeriesTitle || query;
                                                const formattedEpName = `${seriesName} ${epInfo.formattedSuffix}`;
                                                targetUpdates.name = formattedEpName;
                                            }
                                        } else {
                                            if (!tmdbDetail?.poster) {
                                                delete targetUpdates.tvgLogo;
                                            }
                                        }

                                        updates.set(target.id, targetUpdates);
                                    });
                                    propagatedEpisodes += Math.max(0, seriesTargets.length - 1);
                                } else {
                                    notFoundCount += 1;
                                    if (channel.tvgLogo?.trim()) {
                                        pendingLogoRetry.push({ channel, mediaType: executionGroup.mediaType });
                                    }
                                }
                            } catch {
                                errorCount += 1;
                            } finally {
                                processed += 1;
                                setTmdbProgress({ processed, total: plan.totalChannels });
                            }
                        })
                    );
                }
            }

            // Segunda pasada: para los no encontrados, intenta recuperar el ID desde la URL del logo (suele ser de TMDB)
            for (const { channel, mediaType } of pendingLogoRetry) {
                const candidateId = extractTmdbIdFromLogoUrl(channel.tvgLogo || '');
                if (!candidateId) continue;

                try {
                    const secondaryType: TmdbMediaType = mediaType === 'movie' ? 'tv' : 'movie';
                    const detail = (await fetchTmdbDetail(candidateId, mediaType, tmdbApiKey))
                        || (await fetchTmdbDetail(candidateId, secondaryType, tmdbApiKey));

                    const query = (channel.tvgName || channel.name || '').trim();
                    if (detail?.localizedName && isLikelyTmdbTitleMatch(detail.localizedName, query)) {
                        let targetGroupTitle: string | undefined = undefined;
                        if (assignTmdbGroup) {
                            const detectedPlatform = detectTmdbPlatform(channel, detail);
                            const detectedGenre = detectTmdbGenre(detail);
                            const formattedType = mediaType === 'movie' ? 'Movies' : 'Series';
                            targetGroupTitle = `${formattedType} - ${detectedPlatform} | ${detectedGenre}`;
                        }
                        const customFieldUpdates = buildTmdbFieldUpdates(detail, tmdbExtractionFields);
                        updates.set(channel.id, {
                            tvgId: String(candidateId),
                            rating: detail?.rating || undefined,
                            ...(targetGroupTitle ? { groupTitle: targetGroupTitle } : {}),
                            ...customFieldUpdates,
                        });
                        notFoundCount -= 1;
                        recoveredFromLogoCount += 1;
                    }
                } catch {
                    // Si falla la verificación por logo, el canal se mantiene como "sin coincidencia"
                }
            }

            if (updates.size > 0 || seriesReorderMap.size > 0) {
                channelsHook.setChannels((prev) => {
                    const updatedList = prev.map((ch) => {
                        if (!updates.has(ch.id)) return ch;
                        const update = updates.get(ch.id)!;
                        return {
                            ...ch,
                            ...update,
                            tvgId: update.tvgId || ch.tvgId,
                        };
                    });

                    if (seriesReorderMap.size > 0) {
                        const channelMap = new Map(updatedList.map((c) => [c.id, c]));
                        const reordered = [...updatedList];

                        seriesReorderMap.forEach((targetId, pos) => {
                            const targetChannel = channelMap.get(targetId);
                            if (targetChannel && pos < reordered.length) {
                                reordered[pos] = targetChannel;
                            }
                        });

                        return reordered.map((c, idx) => ({
                            ...c,
                            order: idx + 1,
                        }));
                    }

                    return updatedList;
                });
                channelsHook.saveStateToHistory();
            }

            setTmdbRunSummary({
                groupName: plan.label,
                mediaTypeLabel: plan.groups.length === 1
                    ? (plan.groups[0].mediaType === 'movie' ? 'Películas' : 'Series')
                    : 'Series y Películas',
                updated: updates.size,
                propagatedEpisodes,
                noQuery: noQueryCount,
                notFound: notFoundCount,
                errors: errorCount,
                recoveredFromLogo: recoveredFromLogoCount,
            });
            setShowTmdbResultModal(true);
        } finally {
            setIsAssigningTmdbIds(false);
            setTmdbProgress(null);
        }
    };

    const handleQuickAssignTmdbIdAndRating = async () => {
        if (isAssigningTmdbIds) return;

        const tmdbApiKey = settingsHook.tmdbApiKey.trim();
        if (!tmdbApiKey) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        const selectedChannelSet = new Set(selectedChannels);
        const selected = channels.filter((channel) => selectedChannelSet.has(channel.id));
        if (selected.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        const processedSeriesBlocks = new Set<string>();
        const tasks: Array<{ query: string; mediaType: TmdbMediaType; targets: Channel[] }> = [];
        let noQueryCount = 0;

        selected.forEach((channel) => {
            const classification = detectGroupClassification(channel.groupTitle || '');
            if (classification === 'live') return;

            const mediaType: TmdbMediaType = classification === 'tv' ? 'tv' : 'movie';
            const sourceTitle = (channel.tvgName || channel.name || '').trim();
            const seriesEpisode = mediaType === 'tv' ? getSeriesEpisodeTitle(sourceTitle) : null;
            const targets = seriesEpisode?.isEpisode ? getConsecutiveSeriesEpisodes(channel) : [channel];
            const blockKey = targets[0].id;

            if (seriesEpisode?.isEpisode && processedSeriesBlocks.has(blockKey)) return;
            if (seriesEpisode?.isEpisode) processedSeriesBlocks.add(blockKey);

            const query = seriesEpisode?.isEpisode ? seriesEpisode.title : sourceTitle;
            const hasExistingIdAndLogo = targets.some((t) => (
                Boolean(extractTmdbIdFromTvgId(t.tvgId || '')) && Boolean(extractImageFileName(t.tvgLogo || ''))
            ));
            if (!query && !hasExistingIdAndLogo) {
                noQueryCount += 1;
                return;
            }

            tasks.push({ query, mediaType, targets });
        });

        if (tasks.length === 0) {
            setTmdbRunSummary({
                groupName: 'canales seleccionados',
                mediaTypeLabel: 'detección automática',
                updated: 0,
                noQuery: noQueryCount,
                notFound: 0,
                errors: 0,
                recoveredFromLogo: 0,
            });
            setShowTmdbResultModal(true);
            return;
        }

        const updates = new Map<string, Partial<Channel> & { tvgId: string }>();
        const seriesReorderMap = new Map<number, string>();
        let processed = 0;
        let notFoundCount = 0;
        let errorCount = 0;
        let propagatedEpisodes = 0;
        const concurrency = 3;

        setIsAssigningTmdbIds(true);
        setTmdbProgress({ processed: 0, total: tasks.length });

        try {
            for (let index = 0; index < tasks.length; index += concurrency) {
                const batch = tasks.slice(index, index + concurrency);

                await Promise.all(batch.map(async ({ query, mediaType, targets }) => {
                    try {
                        const verifiedByLogo = await findVerifiedTmdbByExistingIdAndLogo(targets, mediaType, tmdbApiKey);

                        let resolvedId: number;
                        let resolvedMediaType: TmdbMediaType = mediaType;
                        let detail: Awaited<ReturnType<typeof fetchTmdbDetail>> = null;
                        let targetRating: string | undefined = undefined;

                        if (verifiedByLogo) {
                            resolvedId = verifiedByLogo.tmdbId;
                            resolvedMediaType = verifiedByLogo.mediaType;
                            detail = verifiedByLogo.detail;
                            targetRating = detail?.rating;
                        } else {
                            if (!query) {
                                noQueryCount += 1;
                                return;
                            }

                            const results = await searchTmdbWithFallbacks(query, mediaType, tmdbApiKey);
                            const bestResult = getBestTmdbResult(results, query);

                            if (!bestResult?.id) {
                                notFoundCount += 1;
                                return;
                            }

                            resolvedId = bestResult.id;
                            targetRating = bestResult.rating;
                            detail = await fetchTmdbDetail(resolvedId, resolvedMediaType, tmdbApiKey);
                            if (detail?.rating) {
                                targetRating = detail.rating;
                            }
                        }

                        let targetGroupTitle: string | undefined = undefined;
                        if (assignTmdbGroup && detail) {
                            const detectedPlatform = detectTmdbPlatform(targets[0], detail);
                            const detectedGenre = detectTmdbGenre(detail);
                            const formattedType = resolvedMediaType === 'movie' ? 'Movies' : 'Series';
                            targetGroupTitle = `${formattedType} - ${detectedPlatform} | ${detectedGenre}`;
                        }

                        const customFieldUpdates = buildTmdbFieldUpdates(detail, tmdbExtractionFields);

                        if (resolvedMediaType === 'tv' && targets.length > 1) {
                            const targetIndices = targets
                                .map((t) => channels.findIndex((c) => c.id === t.id))
                                .filter((idx) => idx !== -1)
                                .sort((a, b) => a - b);

                            const sortedTargets = [...targets].sort((a, b) => getEpisodeSortKey(a) - getEpisodeSortKey(b));

                            targetIndices.forEach((pos, idx) => {
                                seriesReorderMap.set(pos, sortedTargets[idx].id);
                            });
                        }

                        const seasonDetailsMap = new Map<number, Awaited<ReturnType<typeof fetchTmdbSeasonDetail>>>();
                        if (resolvedMediaType === 'tv') {
                            const uniqueSeasons: number[] = [];
                            targets.forEach((target) => {
                                const epInfo = parseEpisodeInfo(target.name, target.tvgName);
                                if (epInfo && !uniqueSeasons.includes(epInfo.season)) {
                                    uniqueSeasons.push(epInfo.season);
                                }
                            });

                            if (uniqueSeasons.length > 0) {
                                const seasonResults = await Promise.all(
                                    uniqueSeasons.map(async (seasonNum) => ({
                                        seasonNum,
                                        seasonData: await fetchTmdbSeasonDetail(resolvedId, seasonNum, tmdbApiKey),
                                    }))
                                );
                                seasonResults.forEach(({ seasonNum, seasonData }) => {
                                    seasonDetailsMap.set(seasonNum, seasonData);
                                });
                            }
                        }

                        targets.forEach((target) => {
                            const targetUpdates: Partial<Channel> & { tvgId: string } = {
                                tvgId: String(resolvedId),
                                ...(targetRating ? { rating: targetRating } : {}),
                                ...(targetGroupTitle ? { groupTitle: targetGroupTitle } : {}),
                                ...customFieldUpdates,
                            };

                            if (resolvedMediaType === 'tv') {
                                delete targetUpdates.tvgLogo;
                                delete targetUpdates.poster;

                                const epInfo = parseEpisodeInfo(target.name, target.tvgName);
                                if (epInfo) {
                                    const seriesName = detail?.localizedName?.trim() || epInfo.cleanSeriesTitle || query;
                                    const formattedEpName = `${seriesName} ${epInfo.formattedSuffix}`;
                                    targetUpdates.name = formattedEpName;

                                    const seasonData = seasonDetailsMap.get(epInfo.season);
                                    if (epInfo.episode === 1) {
                                        const ep1Poster = seasonData?.seasonPoster || detail?.poster || '';
                                        if (ep1Poster) {
                                            targetUpdates.tvgLogo = ep1Poster;
                                            targetUpdates.poster = ep1Poster;
                                        }
                                    } else {
                                        const episodeImage = seasonData?.episodeStills.get(epInfo.episode);
                                        if (episodeImage) {
                                            targetUpdates.tvgLogo = episodeImage;
                                            targetUpdates.poster = episodeImage;
                                        }
                                    }
                                }
                            } else {
                                if (!detail?.poster) {
                                    delete targetUpdates.tvgLogo;
                                }
                            }

                            updates.set(target.id, targetUpdates);
                        });
                        propagatedEpisodes += Math.max(0, targets.length - 1);
                    } catch {
                        errorCount += 1;
                    } finally {
                        processed += 1;
                        setTmdbProgress({ processed, total: tasks.length });
                    }
                }));
            }

            if (updates.size > 0 || seriesReorderMap.size > 0) {
                channelsHook.setChannels((previous) => {
                    const updatedList = previous.map((channel) => {
                        const update = updates.get(channel.id);
                        if (!update) return channel;

                        return {
                            ...channel,
                            ...update,
                        };
                    });

                    if (seriesReorderMap.size > 0) {
                        const channelMap = new Map(updatedList.map((c) => [c.id, c]));
                        const reordered = [...updatedList];

                        seriesReorderMap.forEach((targetId, pos) => {
                            const targetChannel = channelMap.get(targetId);
                            if (targetChannel && pos < reordered.length) {
                                reordered[pos] = targetChannel;
                            }
                        });

                        return reordered.map((c, idx) => ({
                            ...c,
                            order: idx + 1,
                        }));
                    }

                    return updatedList;
                });
                channelsHook.saveStateToHistory();
            }

            setTmdbRunSummary({
                groupName: 'canales seleccionados',
                mediaTypeLabel: 'detección automática',
                updated: updates.size,
                propagatedEpisodes,
                noQuery: noQueryCount,
                notFound: notFoundCount,
                errors: errorCount,
                recoveredFromLogo: 0,
            });
            setShowTmdbResultModal(true);
        } finally {
            setIsAssigningTmdbIds(false);
            setTmdbProgress(null);
        }
    };

    const openTmdbConfirmOrRun = (plan: PendingTmdbPlan) => {
        setPendingTmdbPlan(plan);

        if (skipTmdbConfirmInSession) {
            void runAssignTmdbPlan(plan);
            return;
        }

        setShowTmdbConfirmModal(true);
    };

    const handleAssignTmdbIdsByGroup = () => {
        if (isAssigningTmdbIds) return;

        if (!settingsHook.tmdbApiKey?.trim()) {
            alert('Configura primero la API key de TMDB en Ajustes > Verificación.');
            return;
        }

        if (!filterGroup) {
            alert('Selecciona un grupo válido antes de usar esta acción.');
            return;
        }

        if (selectedChannels.length === 0) {
            setShowTmdbNoSelectionModal(true);
            return;
        }

        if (filterGroup === 'Todos los canales') {
            const initialClassification = uniqueGroups
                .filter((group) => group !== 'Todos los canales')
                .reduce<Record<string, TmdbGroupClassification>>((acc, group) => {
                    acc[group] = allGroupsClassification[group] || detectGroupClassification(group);
                    return acc;
                }, {});

            setAllGroupsClassification(initialClassification);
            setShowTmdbAllGroupsModal(true);
            return;
        }

        const targetChannels = getTmdbTargetChannels();
        if (targetChannels.length === 0) {
            alert('No hay canales seleccionados en el grupo filtrado.');
            return;
        }

        setShowTmdbTypeModal(true);
    };

    const handleSelectTmdbMediaType = (mediaType: TmdbMediaType) => {
        setShowTmdbTypeModal(false);
        const plan = buildTmdbPlanForSingleGroup(filterGroup, mediaType);
        if (!plan) {
            alert('No hay canales en el grupo seleccionado.');
            return;
        }

        openTmdbConfirmOrRun(plan);
    };

    const handleCancelTmdbConfirmation = () => {
        setShowTmdbConfirmModal(false);
        setPendingTmdbPlan(null);
    };

    const handleConfirmTmdbAssign = () => {
        if (!pendingTmdbPlan) {
            handleCancelTmdbConfirmation();
            return;
        }

        const plan = pendingTmdbPlan;
        handleCancelTmdbConfirmation();
        void runAssignTmdbPlan(plan);
    };

    const handleAllGroupsClassificationChange = (groupName: string, classification: TmdbGroupClassification) => {
        setAllGroupsClassification((prev) => ({
            ...prev,
            [groupName]: classification,
        }));
    };

    const handleConfirmAllGroupsTmdb = () => {
        const plan = buildTmdbPlanForAllGroups(allGroupsClassification);
        if (!plan) {
            alert('No hay grupos configurados para procesar. Marca grupos como Películas o Series y deja fuera los Live.');
            return;
        }

        setShowTmdbAllGroupsModal(false);
        openTmdbConfirmOrRun(plan);
    };

    const gridTemplateColumns = useMemo(() => {
        const cols: string[] = [`${columnWidths.select}px`, `${columnWidths.order}px`];
        for (const col of ALL_EDITOR_COLUMNS) {
            if (isColumnVisible(col.key)) {
                cols.push(`${columnWidths[col.key]}px`);
            }
        }
        return cols.join(' ');
    }, [columnWidths, visibleColumns, isSencillo]);

    return (
        <>
            {channels.length > 0 && (
                <div className="bg-gray-800 p-4 rounded-lg mb-4 shadow-lg flex flex-col gap-4">
                    {/* Upper Row: Editing Tools (Attributes & Name Mods) */}
                    {!isSencillo && selectedChannels.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Col 1: Attributes */}
                            <div className="bg-gray-700/50 p-3 rounded-lg border border-gray-600">
                                <span className="text-xs text-gray-400 font-semibold mb-2 block uppercase tracking-wider">Edición de Atributos</span>
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        onClick={handleSwapIdName}
                                        className="bg-gray-600 hover:bg-gray-500 text-white font-medium py-1 px-3 rounded text-xs border border-gray-500"
                                        title="Intercambia tvg-id por tvg-name"
                                    >
                                        Intercambiar ID ↔ Name
                                    </button>
                                    <button
                                        onClick={handleCopyIdToName}
                                        className="bg-gray-600 hover:bg-gray-500 text-white font-medium py-1 px-3 rounded text-xs border border-gray-500"
                                        title="Copia tvg-id en tvg-name"
                                    >
                                        Copiar ID → Name
                                    </button>
                                    <button
                                        onClick={handleCopyNameToId}
                                        className="bg-gray-600 hover:bg-gray-500 text-white font-medium py-1 px-3 rounded text-xs border border-gray-500"
                                        title="Copia tvg-name en tvg-id"
                                    >
                                        Copiar Name → ID
                                    </button>
                                    <button
                                        onClick={handleCopyChannelNameToTvgName}
                                        className="bg-gray-600 hover:bg-gray-500 text-white font-medium py-1 px-3 rounded text-xs border border-gray-500"
                                        title="Copia Nombre del canal en tvg-name"
                                    >
                                        Copiar Nombre → tvg-name
                                    </button>
                                    <button
                                        onClick={handleCopyTvgNameToChannelName}
                                        className="bg-gray-600 hover:bg-gray-500 text-white font-medium py-1 px-3 rounded text-xs border border-gray-500"
                                        title="Copia tvg-name en Nombre del canal"
                                    >
                                        Copiar tvg-name → Nombre
                                    </button>
                                </div>
                                <div className="mt-3 pt-2.5 border-t border-gray-600/80">
                                    <span className="text-[11px] text-gray-400 font-semibold mb-2 block uppercase tracking-wider">
                                        Eliminar campos en {selectedChannels.length} seleccionados
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {CLEARABLE_CHANNEL_FIELDS.map((field) => {
                                            const populatedCount = channels.reduce((acc, ch) => {
                                                if (!selectedChannels.includes(ch.id)) return acc;
                                                const val = ch[field.key];
                                                return val && String(val).trim() ? acc + 1 : acc;
                                            }, 0);
                                            return (
                                                <button
                                                    key={field.key}
                                                    type="button"
                                                    onClick={() => handleClearField(field.key)}
                                                    disabled={populatedCount === 0}
                                                    className="inline-flex items-center gap-1.5 bg-red-900/50 hover:bg-red-800/75 text-red-100 font-medium py-1 px-2.5 rounded text-xs border border-red-700/60 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-900/50 transition-colors"
                                                    title={`Borra ${field.m3uTag} en los canales seleccionados`}
                                                >
                                                    <span>Eliminar {field.label}</span>
                                                    <span className={`text-[10px] px-1 py-0.2 rounded font-semibold leading-tight ${populatedCount > 0 ? 'bg-red-950/70 text-red-200' : 'bg-gray-700/80 text-gray-400'}`}>
                                                        {populatedCount}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                        <button
                                            type="button"
                                            onClick={handleClearAllExtraMetadata}
                                            className="inline-flex items-center bg-red-950/80 hover:bg-red-800 text-red-200 font-semibold py-1 px-2.5 rounded text-xs border border-red-600/70 transition-colors"
                                            title="Borra rating, idiomas y todos los metadatos TMDB/Xtream"
                                        >
                                            Limpiar todos los metadatos extra
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Col 2: Name Modifiers */}
                            <div className="bg-gray-700/50 p-3 rounded-lg border border-gray-600">
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <span className="text-xs text-gray-400 font-semibold block uppercase tracking-wider">
                                        Modificar {nameModifierTarget === 'name' ? 'Nombres' : nameModifierTarget === 'groupTitle' ? 'Grupos' : 'TVG-Name'}
                                    </span>
                                    <div className="inline-flex rounded-md border border-gray-600 bg-gray-800 p-0.5 text-[11px] font-semibold">
                                        <button
                                            type="button"
                                            onClick={() => setNameModifierTarget('name')}
                                            className={`px-2.5 py-1 rounded ${nameModifierTarget === 'name' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                                        >
                                            Nombre
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setNameModifierTarget('groupTitle')}
                                            className={`px-2.5 py-1 rounded ${nameModifierTarget === 'groupTitle' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                                        >
                                            Grupo
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setNameModifierTarget('tvgName')}
                                            className={`px-2.5 py-1 rounded ${nameModifierTarget === 'tvgName' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                                        >
                                            TVG-Name
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    {/* Prefijos */}
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={prefixInput}
                                            onChange={(e) => setPrefixInput(e.target.value)}
                                            placeholder={nameModifierTarget === 'name' ? 'Prefijo (ej: HD )' : nameModifierTarget === 'groupTitle' ? 'Prefijo para grupo (ej: NETFLIX )' : 'Prefijo para TVG-Name (ej: HD )'}
                                            className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-white text-xs flex-grow focus:ring-blue-500 focus:border-blue-500 h-7"
                                        />
                                        <div className="flex gap-1">
                                            <button
                                                onClick={handleRemovePrefix}
                                                disabled={!prefixInput.trim()}
                                                className="bg-red-900/40 hover:bg-red-800 text-red-200 border border-red-800 font-medium py-1 px-2 rounded text-xs disabled:opacity-30 disabled:cursor-not-allowed h-7"
                                            >
                                                Quitar
                                            </button>
                                            <button
                                                onClick={handleAddPrefix}
                                                disabled={!prefixInput.trim()}
                                                className="bg-green-900/40 hover:bg-green-800 text-green-200 border border-green-800 font-medium py-1 px-2 rounded text-xs disabled:opacity-30 disabled:cursor-not-allowed h-7"
                                            >
                                                Añadir
                                            </button>
                                        </div>
                                    </div>
                                    {/* Sufijos */}
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={suffixInput}
                                            onChange={(e) => setSuffixInput(e.target.value)}
                                            placeholder={nameModifierTarget === 'name' ? 'Sufijo (ej: 4K)' : nameModifierTarget === 'groupTitle' ? 'Sufijo para grupo (ej: SERIES)' : 'Sufijo para TVG-Name (ej: 4K)'}
                                            className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-white text-xs flex-grow focus:ring-blue-500 focus:border-blue-500 h-7"
                                        />
                                         <div className="flex gap-1">
                                            <button
                                                onClick={handleRemoveSuffix}
                                                disabled={!suffixInput.trim()}
                                                className="bg-red-900/40 hover:bg-red-800 text-red-200 border border-red-800 font-medium py-1 px-2 rounded text-xs disabled:opacity-30 disabled:cursor-not-allowed h-7"
                                            >
                                                Quitar
                                            </button>
                                            <button
                                                onClick={handleAddSuffix}
                                                disabled={!suffixInput.trim()}
                                                className="bg-green-900/40 hover:bg-green-800 text-green-200 border border-green-800 font-medium py-1 px-2 rounded text-xs disabled:opacity-30 disabled:cursor-not-allowed h-7"
                                            >
                                                Añadir
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Bottom Row: Controls & Stats */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-gray-700">
                        {/* Left Side: Filter & History */}
                        <div className="flex items-center gap-4 flex-wrap">
                            <div className="flex items-center">
                                <span className="text-xs text-gray-400 mr-2 uppercase tracking-wide font-semibold">Grupo</span>
                                <select
                                    id="group-filter"
                                    value={filterGroup}
                                    onChange={(e) => setFilterGroup(e.target.value)}
                                    className="bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 truncate"
                                >
                                    {uniqueGroups.map((group) => (
                                        <option key={group} value={group}>
                                            {group}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {!isSencillo && (
                                <div className="flex items-center">
                                    <span className="text-xs text-gray-400 mr-2 uppercase tracking-wide font-semibold">Dominio</span>
                                    <select
                                        id="domain-filter"
                                        value={mainDomainFilter}
                                        onChange={(e) => setMainDomainFilter(e.target.value)}
                                        className="bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 max-w-[220px] truncate"
                                    >
                                        {uniqueDomains.map((domain) => (
                                            <option key={domain} value={domain}>
                                                {domain}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="flex items-center">
                                <span className="text-xs text-gray-400 mr-2 uppercase tracking-wide font-semibold">Estado</span>
                                <select
                                    id="status-filter"
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 truncate"
                                >
                                    <option value="Todos">Todos</option>
                                    <option value="Operativos">Operativos</option>
                                    <option value="Fallidos">Fallidos</option>
                                    <option value="Verificando">Verificando</option>
                                    <option value="Pendientes">Pendientes</option>
                                </select>
                            </div>

                            <div className="flex items-center">
                                <span className="text-xs text-gray-400 mr-2 uppercase tracking-wide font-semibold">Idioma</span>
                                <select
                                    id="audio-language-filter"
                                    value={audioLanguageFilter}
                                    onChange={(e) => setAudioLanguageFilter(e.target.value)}
                                    className="bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 max-w-[180px] truncate"
                                >
                                    {uniqueAudioLanguages.map((lang) => (
                                        <option key={lang} value={lang}>
                                            {lang}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {!isSencillo && (history.length > 0 || redoHistory.length > 0) && (
                                <div className="flex items-center gap-1 bg-gray-700/50 rounded p-1 border border-gray-600">
                                    <button
                                        onClick={undo}
                                        disabled={history.length === 0}
                                        className="p-1.5 hover:bg-gray-600 rounded text-gray-300 hover:text-white disabled:opacity-30"
                                        title={`Deshacer (${history.length})`}
                                    >
                                        <Undo2 size={16} />
                                    </button>
                                    <div className="w-px h-4 bg-gray-600"></div>
                                    <button
                                        onClick={redo}
                                        disabled={redoHistory.length === 0}
                                        className="p-1.5 hover:bg-gray-600 rounded text-gray-300 hover:text-white disabled:opacity-30"
                                        title={`Rehacer (${redoHistory.length})`}
                                    >
                                        <Redo2 size={16} />
                                    </button>
                                </div>
                            )}

                             <span className={`text-sm ${selectedChannels.length > 0 ? 'text-yellow-400 font-semibold' : 'text-gray-500'}`}>
                                {selectedChannels.length} / {displayChannels.length} <span className="text-xs font-normal text-gray-500">seleccionados</span>
                                {(channelsHook.originalFileName || channelsHook.fileName) && (
                                     <span className="ml-2 pl-2 border-l border-gray-600 text-gray-400 font-normal italic">
                                        {channelsHook.originalFileName || channelsHook.fileName}
                                    </span>
                                )}
                            </span>
                        </div>

                        {/* Right Side: Actions */}
                        <div className="flex items-center justify-between gap-3 ml-auto flex-1 min-w-[320px]">
                            <div className="flex items-center gap-3 flex-wrap">
                            <button
                                onClick={handleOpenCreateModal}
                                className="bg-gray-700 hover:bg-gray-600 text-white font-medium py-1.5 px-3 rounded-md flex items-center text-sm border border-gray-600"
                            >
                                <Plus size={16} className="mr-2" /> Crear Canal
                            </button>

                            <div className="relative" ref={columnsDropdownRef}>
                                <button
                                    onClick={() => setShowColumnsDropdown(prev => !prev)}
                                    className="bg-gray-700 hover:bg-gray-600 text-white font-medium py-1.5 px-3 rounded-md flex items-center text-sm border border-gray-600"
                                    title="Seleccionar columnas visibles"
                                >
                                    <SlidersHorizontal size={16} className="mr-2" /> Columnas
                                </button>

                                {showColumnsDropdown && (
                                    <div className="absolute right-0 mt-2 w-72 bg-gray-800 border border-gray-600 rounded-md shadow-xl z-30 p-3">
                                        <div className="flex items-center justify-between mb-2">
                                            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Columnas visibles</p>
                                            <div className="flex items-center gap-2 text-[11px]">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const allOn = { ...visibleColumns };
                                                        visibleColumnOptions.forEach(c => { allOn[c.key] = true; });
                                                        setVisibleColumns(allOn);
                                                    }}
                                                    className="text-blue-400 hover:text-blue-300"
                                                >
                                                    Todas
                                                </button>
                                                <span className="text-gray-600">|</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setVisibleColumns({ ...DEFAULT_VISIBLE_COLUMNS })}
                                                    className="text-gray-400 hover:text-gray-200"
                                                >
                                                    Por defecto
                                                </button>
                                            </div>
                                        </div>
                                        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                                            {visibleColumnOptions.map((column) => (
                                                <label key={column.key} className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={visibleColumns[column.key]}
                                                        onChange={(e) => {
                                                            const isChecked = e.target.checked;
                                                            if (column.key === 'name' && !isChecked) {
                                                                return;
                                                            }
                                                            setVisibleColumns(prev => ({
                                                                ...prev,
                                                                [column.key]: isChecked,
                                                            }));
                                                        }}
                                                        className="form-checkbox h-4 w-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 shrink-0"
                                                    />
                                                    <span className="truncate">{column.label}</span>
                                                    {column.key === 'name' ? (
                                                        <span className="text-[10px] text-gray-500 ml-auto shrink-0">obligatoria</span>
                                                    ) : column.m3uTag ? (
                                                        <span className="text-[10px] text-gray-500 ml-auto shrink-0 font-mono">{column.m3uTag}</span>
                                                    ) : null}
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {selectedChannels.length > 0 && (
                                <button
                                    onClick={handleDeleteSelectedClick}
                                    className="bg-red-900/60 hover:bg-red-800 text-red-100 font-medium py-1.5 px-3 rounded-md flex items-center text-sm border border-red-800"
                                >
                                    <Trash2 size={16} className="mr-2" /> Eliminar ({selectedChannels.length})
                                </button>
                            )}

                            <button
                                onClick={() => {
                                    const next = !showNameSearch;
                                    setShowNameSearch(next);
                                    if (!next) setNameSearch('');
                                    else setTimeout(() => nameSearchRef.current?.focus(), 50);
                                }}
                                className={`p-2 rounded-full transition-colors ${showNameSearch ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-blue-400 hover:bg-gray-700'}`}
                                title="Buscar canal por nombre"
                            >
                                <Search size={20} />
                            </button>
                            </div>

                            <div className="flex items-center gap-3 flex-wrap ml-auto justify-end">
                                {!isSencillo && (
                                    <div className="relative flex flex-col items-end gap-1" ref={tmdbDropdownRef}>
                                        <div className="relative inline-flex items-center rounded-full border border-cyan-500/40 bg-gray-900 shadow-lg shadow-cyan-900/20">
                                            <button
                                                onClick={() => void handleFillFromTmdbByTvgId()}
                                                disabled={isAssigningTmdbIds || selectedChannels.length === 0}
                                                className="relative flex h-10 items-center gap-2 rounded-l-full px-3.5 text-[12px] font-semibold text-cyan-200 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                                                title="Toma el tvg-id como TMDB-id de los canales seleccionados y completa o reescribe los campos seleccionados (y el grupo con formato si está marcado). Nunca modifica tvg-name."
                                            >
                                                <img
                                                    src="/icons8-the-movie-database.svg"
                                                    alt="TMDB"
                                                    className="pointer-events-none h-5 w-auto object-contain shrink-0"
                                                />
                                                <span className="whitespace-nowrap">
                                                    {isAssigningTmdbIds ? 'Completando...' : 'Completar campos'}
                                                </span>
                                            </button>
                                            <div className="h-5 w-[1px] bg-cyan-500/30" />
                                            <button
                                                type="button"
                                                onClick={() => setShowTmdbFieldsDropdown((prev) => !prev)}
                                                disabled={isAssigningTmdbIds}
                                                className="flex h-10 w-9 items-center justify-center rounded-r-full px-1.5 text-cyan-400 hover:text-cyan-200 hover:bg-cyan-950/40 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                                title="Seleccionar campos a extraer de TMDB"
                                                aria-label="Seleccionar campos a extraer de TMDB"
                                                aria-expanded={showTmdbFieldsDropdown}
                                            >
                                                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${showTmdbFieldsDropdown ? 'rotate-180 text-cyan-300' : ''}`} />
                                            </button>
                                        </div>

                                        {showTmdbFieldsDropdown && (
                                            <div className="absolute top-12 right-0 z-50 w-80 rounded-xl border border-cyan-500/40 bg-gray-900/95 p-3.5 shadow-2xl backdrop-blur-md">
                                                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-gray-700/80">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-xs font-semibold text-white">Campos a extraer</span>
                                                        <span className="rounded-full bg-cyan-950/80 border border-cyan-500/30 px-1.5 py-0.2 text-[10px] font-mono text-cyan-300">
                                                            {Object.values(tmdbExtractionFields).filter(Boolean).length}/{TMDB_EXTRACTION_FIELDS.length}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-[11px]">
                                                        <button
                                                            type="button"
                                                            onClick={() => setAllTmdbExtractionFields(true)}
                                                            className="text-cyan-400 hover:text-cyan-300 transition-colors font-medium"
                                                        >
                                                            Marcar todos
                                                        </button>
                                                        <span className="text-gray-600">•</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setAllTmdbExtractionFields(false)}
                                                            className="text-gray-400 hover:text-gray-200 transition-colors font-medium"
                                                        >
                                                            Desmarcar
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="max-h-72 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                                                    {TMDB_EXTRACTION_FIELDS.map((field) => (
                                                        <label
                                                            key={field.key}
                                                            className="flex items-start gap-2.5 p-1.5 rounded-lg hover:bg-gray-800/70 cursor-pointer select-none transition-colors"
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                checked={!!tmdbExtractionFields[field.key]}
                                                                onChange={(e) => updateTmdbExtractionField(field.key, e.target.checked)}
                                                                className="form-checkbox mt-0.5 h-3.5 w-3.5 rounded border-gray-600 bg-gray-800 text-cyan-500 focus:ring-cyan-400"
                                                            />
                                                            <div className="flex flex-col">
                                                                <span className="text-xs font-medium text-gray-200">
                                                                    {field.label}
                                                                </span>
                                                                <span className="text-[10px] text-gray-400 leading-tight">
                                                                    {field.description}
                                                                </span>
                                                            </div>
                                                        </label>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        <label
                                            className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer select-none hover:text-white"
                                            title="Asigna también el grupo con formato: Tipo - PLATAFORMA | Género (ej: Movies - NETFLIX | Thriller)"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={assignTmdbGroup}
                                                onChange={(e) => {
                                                    const checked = e.target.checked;
                                                    setAssignTmdbGroup(checked);
                                                    try {
                                                        localStorage.setItem('tmdb_assign_group_format', String(checked));
                                                    } catch {}
                                                }}
                                                className="form-checkbox h-3.5 w-3.5 text-cyan-500 bg-gray-800 border-gray-600 rounded focus:ring-cyan-400"
                                            />
                                            <span>Asignar grupo con formato</span>
                                        </label>
                                        {tmdbProgress && (
                                            <p className="text-[11px] text-cyan-300">
                                                TMDB: {tmdbProgress.processed} / {tmdbProgress.total}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {!isSencillo && (
                                    <div className="flex flex-col items-end gap-1">
                                        <button
                                            onClick={() => void handleDeepTmdbReview()}
                                            disabled={isSyncingTmdbMetadata || selectedChannels.length === 0}
                                            className="flex h-10 items-center rounded-full border border-emerald-500/40 bg-gray-900 px-4 text-[12px] font-semibold text-emerald-200 shadow-lg shadow-emerald-900/20 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                                            title="Busca el TMDB-id usando los campos de cada fila seleccionada y lo cruza con tvg-logo para corroborar que coincide. Solo rellena tvg-id (nunca modifica tvg-name)."
                                        >
                                            {isSyncingTmdbMetadata ? 'Buscando TMDB-id...' : 'Encontrar TMDB-id'}
                                        </button>
                                        {tmdbMetadataProgress && (
                                            <p className="text-[11px] text-emerald-300">
                                                TMDB-id: {tmdbMetadataProgress.processed} / {tmdbMetadataProgress.total}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {!isSencillo && (
                                    <div className="flex flex-col items-end gap-1">
                                        <button
                                            onClick={() => void handleConvertImdbToTmdbId()}
                                            disabled={isConvertingImdbIds || selectedChannels.length === 0}
                                            className="flex h-10 items-center rounded-full border border-amber-500/40 bg-gray-900 px-4 text-[12px] font-semibold text-amber-200 shadow-lg shadow-amber-900/20 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                                            title="Comprueba si tvg-id contiene un IMDb-id (tt...) en los canales seleccionados, busca su TMDB-id equivalente de película o serie y sustituye tvg-id."
                                        >
                                            {isConvertingImdbIds ? 'Convirtiendo...' : 'IMDb → TMDB-id'}
                                        </button>
                                        {imdbConvertProgress && (
                                            <p className="text-[11px] text-amber-300">
                                                IMDb→TMDB: {imdbConvertProgress.processed} / {imdbConvertProgress.total}
                                            </p>
                                        )}
                                    </div>
                                )}

                                <button
                                onClick={() => setShowTutorialModal(true)}
                                className="text-gray-400 hover:text-blue-400 p-2 rounded-full hover:bg-gray-700 transition-colors"
                                title="¿Cómo ordenar los canales?"
                            >
                                <HelpCircle size={20} />
                            </button>
                            </div>
                        </div>
                    </div>

                    {/* Barra de búsqueda por nombre (Cambio #5) */}
                    {showNameSearch && (
                        <div className="flex items-center gap-2 pt-2 border-t border-gray-700">
                            <Search size={15} className="text-blue-400 flex-shrink-0" />
                            <input
                                ref={nameSearchRef}
                                type="text"
                                placeholder="Buscar por nombre de canal..."
                                value={nameSearch}
                                onChange={(e) => setNameSearch(e.target.value)}
                                className="flex-1 bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
                            />
                            {nameSearch && (
                                <span className="text-xs text-blue-300 whitespace-nowrap">{displayChannels.length} resultado{displayChannels.length !== 1 ? 's' : ''}</span>
                            )}
                            <button
                                onClick={() => { setNameSearch(''); setShowNameSearch(false); }}
                                className="text-gray-500 hover:text-white p-1 rounded transition-colors"
                                title="Cerrar búsqueda"
                            >
                                <XIcon size={16} />
                            </button>
                        </div>
                    )}
                </div>
            )}

            <div ref={tableContainerRef} className="overflow-auto rounded-lg shadow-lg max-h-[70vh] bg-gray-900 border border-gray-700">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                    {/* Header GRID */}
                     <div 
                        className="bg-gray-800 sticky top-0 z-10 border-b border-gray-600"
                        style={{
                            display: 'grid',
                            gridTemplateColumns: gridTemplateColumns,
                            width: `${tableWidth}px` // Ensure header matches body scroll width
                        }}
                    >
                        <div style={{ width: `${columnWidths.select}px` }} className="px-2 py-2 flex justify-center items-center border-b border-gray-600">
                             <input
                                type="checkbox"
                                ref={selectAllCheckboxRef}
                                checked={filteredChannels.length > 0 && selectedChannels.length === filteredChannels.length}
                                onChange={handleSelectAll}
                                className="form-checkbox h-4 w-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 cursor-pointer"
                            />
                        </div>
                        <ResizableHeader width={columnWidths.order} onResize={(w) => handleResize('order', w)} align="center">
                            <button
                                onClick={handleOrderHeaderClick}
                                className={`w-full h-full cursor-pointer select-none flex items-center justify-center gap-1 ${filterGroup && filterGroup !== 'Todos los canales' ? 'hover:text-blue-300' : ''}`}
                                title={filterGroup && filterGroup !== 'Todos los canales' ? (showRelativeOrder ? 'Mostrar posición general' : 'Mostrar posición en el grupo') : ''}
                            >
                                Orden
                                {filterGroup && filterGroup !== 'Todos los canales' && showRelativeOrder && (
                                    <span className="text-[9px] text-blue-400 font-bold ml-0.5">(grupo)</span>
                                )}
                            </button>
                        </ResizableHeader>
                        {isColumnVisible('status') && (
                            <ResizableHeader width={columnWidths.status} onResize={(w) => handleResize('status', w)} align="center">
                                <button
                                    onClick={() => handleHeaderSortToggle('status')}
                                    className="w-full h-full cursor-pointer select-none text-center hover:text-blue-300"
                                    title={tableSortMode === 'status' ? 'Volver al orden original' : 'Ordenar por estado y calidad'}
                                >
                                    Estado
                                    {tableSortMode === 'status' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(ON)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('tvgId') && (
                            <ResizableHeader width={columnWidths.tvgId} onResize={(w) => handleResize('tvgId', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('tvgId')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'tvgId' ? 'Volver al orden original' : 'Vacíos primero y luego A-Z'}
                                >
                                    tvg-id
                                    {tableSortMode === 'tvgId' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('tvgName') && (
                            <ResizableHeader width={columnWidths.tvgName} onResize={(w) => handleResize('tvgName', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('tvgName')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'tvgName' ? 'Volver al orden original' : 'Vacíos primero y luego A-Z'}
                                >
                                    tvg-name
                                    {tableSortMode === 'tvgName' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('tvgLogo') && (
                            <ResizableHeader width={columnWidths.tvgLogo} onResize={(w) => handleResize('tvgLogo', w)} align="center">
                                <button
                                    onClick={() => handleHeaderSortToggle('tvgLogo')}
                                    className="w-full h-full cursor-pointer select-none text-center hover:text-blue-300"
                                    title={tableSortMode === 'tvgLogo' ? 'Volver al orden original' : 'Sin logo primero'}
                                >
                                    Logo
                                    {tableSortMode === 'tvgLogo' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(sin logo)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('rating') && (
                            <ResizableHeader width={columnWidths.rating} onResize={(w) => handleResize('rating', w)} align="center">
                                <button
                                    onClick={handleRatingHeaderClick}
                                    className="w-full h-full cursor-pointer select-none text-center hover:text-blue-300 text-xs font-semibold uppercase tracking-wider"
                                    title={
                                        tableSortMode === 'rating-desc'
                                            ? 'Sin rating primero y luego de 0 a 10'
                                            : tableSortMode === 'rating-asc'
                                                ? 'Volver al orden original'
                                                : 'De mayor a menor y sin rating al final'
                                    }
                                >
                                    Rating
                                    {tableSortMode === 'rating-desc' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold lowercase">(↓)</span>
                                    )}
                                    {tableSortMode === 'rating-asc' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold lowercase">(↑)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('audioLanguages') && (
                            <ResizableHeader width={columnWidths.audioLanguages} onResize={(w) => handleResize('audioLanguages', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('audioLanguages')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300 text-xs font-semibold uppercase tracking-wider text-emerald-300"
                                    title={tableSortMode === 'audioLanguages' ? 'Volver al orden original' : 'Ordenar por idiomas (vacíos primero y luego A-Z)'}
                                >
                                    Idiomas
                                    {tableSortMode === 'audioLanguages' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('saveLogo') && (
                            <div
                                className="px-1 py-3 text-center text-xs font-semibold text-gray-400 uppercase tracking-wider"
                                style={{ width: `${columnWidths.saveLogo}px` }}
                                title="Guardar logo en Dropbox"
                            >
                                💾
                            </div>
                        )}
                        {isColumnVisible('groupTitle') && (
                            <ResizableHeader width={columnWidths.groupTitle} onResize={(w) => handleResize('groupTitle', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('groupTitle')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'groupTitle' ? 'Volver al orden original' : 'Ordenar grupos alfabéticamente (símbolos y números primero)'}
                                >
                                    Grupo
                                    {tableSortMode === 'groupTitle' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('name') && (
                            <ResizableHeader width={columnWidths.name} onResize={(w) => handleResize('name', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('name')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'name' ? 'Volver al orden original' : 'Ordenar por nombre (vacíos primero y luego A-Z)'}
                                >
                                    Nombre del Canal
                                    {tableSortMode === 'name' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('director') && (
                            <ResizableHeader width={columnWidths.director} onResize={(w) => handleResize('director', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('director')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'director' ? 'Volver al orden original' : 'Ordenar por director (vacíos primero y luego A-Z)'}
                                >
                                    Director
                                    {tableSortMode === 'director' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('releaseDate') && (
                            <ResizableHeader width={columnWidths.releaseDate} onResize={(w) => handleResize('releaseDate', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('releaseDate')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'releaseDate' ? 'Volver al orden original' : 'Ordenar por fecha de estreno (vacíos primero y luego cronológico)'}
                                >
                                    Estreno
                                    {tableSortMode === 'releaseDate' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(↑)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('genre') && (
                            <ResizableHeader width={columnWidths.genre} onResize={(w) => handleResize('genre', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('genre')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'genre' ? 'Volver al orden original' : 'Ordenar por género (vacíos primero y luego A-Z)'}
                                >
                                    Género
                                    {tableSortMode === 'genre' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('streamingPlatform') && (
                            <ResizableHeader width={columnWidths.streamingPlatform} onResize={(w) => handleResize('streamingPlatform', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('streamingPlatform')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'streamingPlatform' ? 'Volver al orden original' : 'Ordenar por plataforma (vacíos primero y luego A-Z)'}
                                >
                                    Plataforma
                                    {tableSortMode === 'streamingPlatform' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('cast') && (
                            <ResizableHeader width={columnWidths.cast} onResize={(w) => handleResize('cast', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('cast')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'cast' ? 'Volver al orden original' : 'Ordenar por reparto (vacíos primero y luego A-Z)'}
                                >
                                    Reparto
                                    {tableSortMode === 'cast' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('overview') && (
                            <ResizableHeader width={columnWidths.overview} onResize={(w) => handleResize('overview', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('overview')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'overview' ? 'Volver al orden original' : 'Ordenar por sinopsis (vacíos primero y luego A-Z)'}
                                >
                                    Sinopsis
                                    {tableSortMode === 'overview' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('duration') && (
                            <ResizableHeader width={columnWidths.duration} onResize={(w) => handleResize('duration', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('duration')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'duration' ? 'Volver al orden original' : 'Ordenar por duración (vacíos primero y luego menor a mayor)'}
                                >
                                    Duración
                                    {tableSortMode === 'duration' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(↑)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('poster') && (
                            <ResizableHeader width={columnWidths.poster} onResize={(w) => handleResize('poster', w)} align="center">
                                <button
                                    onClick={() => handleHeaderSortToggle('poster')}
                                    className="w-full h-full cursor-pointer select-none text-center hover:text-blue-300"
                                    title={tableSortMode === 'poster' ? 'Volver al orden original' : 'Sin póster primero'}
                                >
                                    Póster
                                    {tableSortMode === 'poster' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(sin póster)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('backdrop') && (
                            <ResizableHeader width={columnWidths.backdrop} onResize={(w) => handleResize('backdrop', w)} align="center">
                                <button
                                    onClick={() => handleHeaderSortToggle('backdrop')}
                                    className="w-full h-full cursor-pointer select-none text-center hover:text-blue-300"
                                    title={tableSortMode === 'backdrop' ? 'Volver al orden original' : 'Sin fondo primero'}
                                >
                                    Fondo
                                    {tableSortMode === 'backdrop' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(sin fondo)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('trailer') && (
                            <ResizableHeader width={columnWidths.trailer} onResize={(w) => handleResize('trailer', w)} align="left">
                                <button
                                    onClick={() => handleHeaderSortToggle('trailer')}
                                    className="w-full h-full cursor-pointer select-none text-left hover:text-blue-300"
                                    title={tableSortMode === 'trailer' ? 'Volver al orden original' : 'Ordenar por tráiler (vacíos primero y luego A-Z)'}
                                >
                                    Tráiler
                                    {tableSortMode === 'trailer' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('url') && (
                            <ResizableHeader width={columnWidths.url} onResize={(w) => handleResize('url', w)} align="left">
                                <button
                                    onClick={handleUrlHeaderClick}
                                    className="w-full h-full text-left cursor-pointer select-none hover:text-blue-300"
                                    title={
                                        urlSortMode === 'none'
                                            ? 'Orden original'
                                            : urlSortMode === 'alpha'
                                                ? 'Orden alfabético por URL'
                                                : `Rotación por dominio (${domainCycleStep}/${domainOrder.length})`
                                    }
                                >
                                    URL del Stream
                                    {urlSortMode === 'alpha' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(A-Z)</span>
                                    )}
                                    {urlSortMode === 'domain-cycle' && (
                                        <span className="ml-1 text-[9px] text-blue-400 font-bold">(dom {domainCycleStep}/{domainOrder.length})</span>
                                    )}
                                </button>
                            </ResizableHeader>
                        )}
                        {isColumnVisible('play') && (
                            <div
                                className="px-2 py-3 text-center text-xs font-semibold text-gray-400 uppercase tracking-wider"
                                style={{ width: `${columnWidths.play}px` }}
                            >
                                Probar
                            </div>
                        )}
                    </div>

                    {/* VIRTUALIZED BODY GRID */}
                    <SortableContext items={displayChannels.map(c => c.id)} strategy={verticalListSortingStrategy}>
                        <div 
                            style={{ 
                                height: `${totalSize}px`, 
                                width: `${tableWidth}px`, 
                                position: 'relative' 
                            }}
                        >
                            {virtualItems.map((virtualItem) => {
                                const channel = displayChannels[virtualItem.index];
                                if (!channel) return null;

                                return (
                                    <SortableChannelRow
                                        key={channel.id}
                                        id={channel.id}
                                        channel={channel}
                                        onOrderChange={handleEditorOrderChange}
                                        onUpdate={handleUpdateChannel}
                                        selectedChannels={selectedChannels}
                                        toggleChannelSelection={(id, isShiftClick) =>
                                            toggleChannelSelection(id, isShiftClick, displayChannels.map((c) => c.id))
                                        }
                                        statusIndicator={
                                            <StatusIndicator status={channel.status} />
                                        }
                                        gridTemplateColumns={gridTemplateColumns}
                                        visibleColumns={visibleColumns}
                                        relativeOrder={showRelativeOrder && filterGroup && filterGroup !== 'Todos los canales' ? relativeOrderMap.get(channel.id) : undefined}
                                        measureRef={rowVirtualizer.measureElement}
                                        suggestions={{ groupTitle: uniqueGroups }}
                                        onPlayWebClick={(url) => setWebPlayerUrl(url)}
                                        onSaveLogo={(ch) => setSaveLogoChannel(ch)}
                                        style={{
                                            position: 'absolute',
                                            top: `${virtualItem.start}px`, // Use top instead of transform for virtualization
                                            left: 0,
                                            width: '100%',
                                        }}
                                    />
                                );
                            })}
                        </div>
                    </SortableContext>
                    
                    <DragOverlay>
                        {activeChannel ? (
                             <SortableChannelRow
                                id={activeChannel.id}
                                channel={activeChannel}
                                isOverlay
                                onOrderChange={() => {}}
                                onUpdate={() => {}}
                                selectedChannels={[]}
                                toggleChannelSelection={() => {}}
                                statusIndicator={
                                    !isSencillo ? (
                                        <StatusIndicator status={activeChannel.status} />
                                    ) : null
                                }
                                gridTemplateColumns={gridTemplateColumns}
                                visibleColumns={visibleColumns}
                                suggestions={{ groupTitle: uniqueGroups }}
                                style={{ width: `${tableWidth}px` }} // Overlay matches table width
                            />
                        ) : null}
                    </DragOverlay>
                </DndContext>
            </div>
            {filteredChannels.length === 0 && channels.length > 0 && !isLoading && (
                <div className="text-center py-16 px-4 bg-gray-800 rounded-lg mt-6">
                    <h3 className="text-lg font-medium text-white">No hay canales en este grupo</h3>
                    <p className="mt-1 text-sm text-gray-400">
                        Ajusta los filtros de grupo, dominio o estado para ver más canales.
                    </p>
                </div>
            )}
            {channels.length === 0 && !isLoading && (
                <div className="text-center py-16 px-4 bg-gray-800 rounded-lg mt-6">
                    <h3 className="text-lg font-medium text-white">Tu lista está vacía</h3>
                    <p className="mt-1 text-sm text-gray-400">
                        Pega una URL o sube un archivo .m3u para empezar a gestionar tus canales.
                    </p>
                </div>
            )}

            {/* Modal Reproductor Web */}
            {webPlayerUrl && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50"
                    onClick={() => setWebPlayerUrl(null)}
                >
                    <div
                        className="relative w-full max-w-4xl mx-4"
                        style={{ aspectRatio: '16/9' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            onClick={() => setWebPlayerUrl(null)}
                            className="absolute -top-9 right-0 text-white bg-gray-700 hover:bg-gray-600 rounded px-3 py-1 text-sm flex items-center gap-1 z-10"
                        >
                            ✕ Cerrar
                        </button>
                        <iframe
                            src={'/player.html?url=' + encodeURIComponent(webPlayerUrl)}
                            className="w-full h-full rounded-lg border border-gray-700"
                            allow="autoplay; fullscreen"
                            allowFullScreen
                        />
                    </div>
                </div>
            )}

            {showTmdbNoSelectionModal && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={() => setShowTmdbNoSelectionModal(false)}
                >
                    <div
                        className="bg-gray-800 border border-yellow-700 rounded-lg p-5 w-full max-w-md"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Selecciona canales</h3>
                        <p className="text-sm text-gray-300 mb-5">
                            Marca en la casilla de la izquierda los canales para los que quieres buscar el código TMDB antes de pulsar este botón.
                        </p>
                        <div className="flex justify-end">
                            <button
                                onClick={() => setShowTmdbNoSelectionModal(false)}
                                className="bg-yellow-700 hover:bg-yellow-600 text-white px-4 py-2 rounded-md border border-yellow-500"
                            >
                                Entendido
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTmdbTypeModal && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={() => setShowTmdbTypeModal(false)}
                >
                    <div
                        className="bg-gray-800 border border-indigo-700 rounded-lg p-5 w-full max-w-md"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Tipo de contenido</h3>
                        <p className="text-sm text-gray-300 mb-5">
                            Elige si los {getTmdbTargetChannels().length} canales seleccionados del grupo "{filterGroup}" corresponden a películas o series.
                        </p>
                        <div className="flex flex-wrap gap-2 justify-end">
                            <button
                                onClick={() => setShowTmdbTypeModal(false)}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-md border border-gray-600"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={() => handleSelectTmdbMediaType('movie')}
                                className="bg-indigo-700 hover:bg-indigo-600 text-white px-4 py-2 rounded-md border border-indigo-500"
                            >
                                Películas
                            </button>
                            <button
                                onClick={() => handleSelectTmdbMediaType('tv')}
                                className="bg-blue-700 hover:bg-blue-600 text-white px-4 py-2 rounded-md border border-blue-500"
                            >
                                Series
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTmdbAllGroupsModal && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={() => setShowTmdbAllGroupsModal(false)}
                >
                    <div
                        className="bg-gray-800 border border-indigo-700 rounded-lg p-5 w-full max-w-3xl max-h-[85vh] overflow-hidden flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Clasificar grupos para TMDB</h3>
                        <p className="text-sm text-gray-300 mb-4">
                            Marca cada grupo como Películas, Series o Live. Los grupos detectados con “series” se marcan como Series y los que parezcan directos se marcan como Live.
                        </p>

                        <div className="flex items-center gap-2 mb-4 flex-wrap">
                            <button
                                onClick={() => setAllGroupsClassification(uniqueGroups.filter((group) => group !== 'Todos los canales').reduce<Record<string, TmdbGroupClassification>>((acc, group) => {
                                    acc[group] = 'movie';
                                    return acc;
                                }, {}))}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded-md border border-gray-600 text-sm"
                            >
                                Todo Películas
                            </button>
                            <button
                                onClick={() => setAllGroupsClassification(uniqueGroups.filter((group) => group !== 'Todos los canales').reduce<Record<string, TmdbGroupClassification>>((acc, group) => {
                                    acc[group] = 'tv';
                                    return acc;
                                }, {}))}
                                className="bg-blue-800 hover:bg-blue-700 text-white px-3 py-2 rounded-md border border-blue-600 text-sm"
                            >
                                Todo Series
                            </button>
                            <button
                                onClick={() => setAllGroupsClassification(uniqueGroups.filter((group) => group !== 'Todos los canales').reduce<Record<string, TmdbGroupClassification>>((acc, group) => {
                                    acc[group] = detectGroupClassification(group);
                                    return acc;
                                }, {}))}
                                className="bg-indigo-800 hover:bg-indigo-700 text-white px-3 py-2 rounded-md border border-indigo-600 text-sm"
                            >
                                Restaurar detección
                            </button>
                        </div>

                        <div className="overflow-y-auto pr-1 space-y-2">
                            {uniqueGroups.filter((group) => group !== 'Todos los canales').map((group) => (
                                <div key={group} className="flex items-center gap-3 justify-between bg-gray-900/70 border border-gray-700 rounded-lg px-3 py-2">
                                    <div className="min-w-0">
                                        <p className="text-sm text-white truncate">{group}</p>
                                        <p className="text-[11px] text-gray-400">
                                            {getChannelsForGroup(group).length} canales
                                        </p>
                                    </div>
                                    <select
                                        value={allGroupsClassification[group] || 'movie'}
                                        onChange={(e) => handleAllGroupsClassificationChange(group, e.target.value as TmdbGroupClassification)}
                                        className="bg-gray-800 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                    >
                                        <option value="movie">Películas</option>
                                        <option value="tv">Series</option>
                                        <option value="live">Live</option>
                                    </select>
                                </div>
                            ))}
                        </div>

                        <div className="flex flex-wrap gap-2 justify-end mt-5 pt-4 border-t border-gray-700">
                            <button
                                onClick={() => setShowTmdbAllGroupsModal(false)}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-md border border-gray-600"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleConfirmAllGroupsTmdb}
                                className="bg-green-700 hover:bg-green-600 text-white px-4 py-2 rounded-md border border-green-500"
                            >
                                Continuar con TMDB
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTmdbConfirmModal && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={handleCancelTmdbConfirmation}
                >
                    <div
                        className="bg-gray-800 border border-indigo-700 rounded-lg p-5 w-full max-w-md"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Confirmar asignación TMDB</h3>
                        <p className="text-sm text-gray-300 mb-5">
                            {pendingTmdbPlan?.groups.length === 1 ? (
                                <>
                                    Se procesarán {pendingTmdbPlan.totalChannels} canales del grupo "{pendingTmdbPlan.groups[0].groupName}" buscando solo en{' '}
                                    {pendingTmdbPlan.groups[0].mediaType === 'movie' ? 'Películas' : 'Series'}.
                                </>
                            ) : (
                                <>
                                    Se procesarán {pendingTmdbPlan?.totalChannels || 0} canales repartidos en {pendingTmdbPlan?.groups.length || 0} grupos.
                                    Primero se validarán los grupos marcados como Series, después los de Películas. Los Live quedan descartados.
                                </>
                            )}
                        </p>
                        <label className="flex items-center gap-2 mb-4 text-sm text-gray-300 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={skipTmdbConfirmInSession}
                                onChange={(e) => setSkipTmdbConfirmInSession(e.target.checked)}
                                className="form-checkbox h-4 w-4 text-indigo-600 bg-gray-700 border-gray-600 rounded focus:ring-indigo-500"
                            />
                            No volver a preguntar en esta sesión
                        </label>
                        <div className="flex flex-wrap gap-2 justify-end">
                            <button
                                onClick={handleCancelTmdbConfirmation}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-md border border-gray-600"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleConfirmTmdbAssign}
                                className="bg-green-700 hover:bg-green-600 text-white px-4 py-2 rounded-md border border-green-500"
                            >
                                Continuar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTmdbResultModal && tmdbRunSummary && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={() => setShowTmdbResultModal(false)}
                >
                    <div
                        className="bg-gray-800 border border-green-700 rounded-lg p-5 w-full max-w-md"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Asignación TMDB completada</h3>
                        <p className="text-sm text-gray-300 mb-4">
                            Grupo "{tmdbRunSummary.groupName}" ({tmdbRunSummary.mediaTypeLabel})
                        </p>

                        <div className="space-y-2 text-sm mb-5">
                            <p className="text-green-300">Actualizados: {tmdbRunSummary.updated}</p>
                            {tmdbRunSummary.propagatedEpisodes && tmdbRunSummary.propagatedEpisodes > 0 && (
                                <p className="text-sky-300">Episodios actualizados por serie: {tmdbRunSummary.propagatedEpisodes}</p>
                            )}
                            {tmdbRunSummary.recoveredFromLogo > 0 && (
                                <p className="text-cyan-300">↳ Recuperados por logo: {tmdbRunSummary.recoveredFromLogo}</p>
                            )}
                            <p className="text-gray-300">Sin búsqueda (sin nombre): {tmdbRunSummary.noQuery}</p>
                            <p className="text-yellow-300">Sin coincidencia: {tmdbRunSummary.notFound}</p>
                            <p className="text-red-300">Con error: {tmdbRunSummary.errors}</p>
                        </div>

                        <div className="flex justify-end">
                            <button
                                onClick={() => setShowTmdbResultModal(false)}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-md border border-gray-600"
                            >
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTmdbMetadataResultModal && tmdbMetadataRunSummary && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4"
                    onClick={() => setShowTmdbMetadataResultModal(false)}
                >
                    <div
                        className="bg-gray-800 border border-emerald-700 rounded-lg p-5 w-full max-w-md"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white mb-2">Sincronización TMDB completada</h3>
                        <p className="text-sm text-gray-300 mb-4">
                            Alcance: {tmdbMetadataRunSummary.scopeLabel}
                        </p>

                        <div className="space-y-2 text-sm mb-5">
                            <p className="text-emerald-300">Actualizados (nombre/logo): {tmdbMetadataRunSummary.updated}</p>
                            <p className="text-gray-300">Sin tvg-id TMDB válido: {tmdbMetadataRunSummary.noTmdbId}</p>
                            <p className="text-yellow-300">Sin coincidencia en TMDB: {tmdbMetadataRunSummary.notFound}</p>
                            <p className="text-sky-300">Omitidos por grupo Live: {tmdbMetadataRunSummary.skippedLive}</p>
                            <p className="text-red-300">Con error: {tmdbMetadataRunSummary.errors}</p>
                        </div>

                        <div className="flex justify-end">
                            <button
                                onClick={() => setShowTmdbMetadataResultModal(false)}
                                className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-md border border-gray-600"
                            >
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Guardar Logo en Dropbox */}
            {saveLogoChannel && (
                <SaveLogoModal
                    channel={saveLogoChannel}
                    dropboxAppKey={settingsHook.dropboxAppKey}
                    dropboxRefreshToken={settingsHook.dropboxRefreshToken}
                    onClose={() => setSaveLogoChannel(null)}
                />
            )}

            {/* Modal Crear Canal */}
            {showCreateModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-gray-800 rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-blue-500">
                        <h2 className="text-2xl font-bold text-white mb-6">Crear Nuevo Canal</h2>
                        
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">
                                    Orden <span className="text-gray-500">(posición en la lista)</span>
                                </label>
                                <input
                                    type="number"
                                    value={newChannelData.order}
                                    onChange={(e) => setNewChannelData({ ...newChannelData, order: e.target.value })}
                                    className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">
                                    Nombre del Canal <span className="text-red-400">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={newChannelData.name}
                                    onChange={(e) => setNewChannelData({ ...newChannelData, name: e.target.value })}
                                    className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                    placeholder="Nombre del canal"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">
                                    Grupo <span className="text-gray-500">(opcional)</span>
                                </label>
                                <input
                                    type="text"
                                    value={newChannelData.groupTitle}
                                    onChange={(e) => handleGroupInputChange(e.target.value)}
                                    className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                    placeholder="Nombre del grupo"
                                    list="groups-datalist"
                                />
                                {filteredGroups.length > 0 && (
                                    <div className="mt-2 bg-gray-700 border border-gray-600 rounded-md max-h-32 overflow-y-auto">
                                        {filteredGroups.map((group) => (
                                            <div
                                                key={group}
                                                onClick={() => {
                                                    setNewChannelData({ ...newChannelData, groupTitle: group });
                                                    setFilteredGroups([]);
                                                }}
                                                className="px-3 py-2 hover:bg-gray-600 cursor-pointer text-white text-sm"
                                            >
                                                {group}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">
                                    URL del Stream <span className="text-gray-500">(opcional)</span>
                                </label>
                                <input
                                    type="text"
                                    value={newChannelData.url}
                                    onChange={(e) => setNewChannelData({ ...newChannelData, url: e.target.value })}
                                    className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                    placeholder="https://..."
                                />
                            </div>

                            {!isSencillo && (
                                <>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-1">
                                            tvg-id <span className="text-gray-500">(opcional)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={newChannelData.tvgId}
                                            onChange={(e) => setNewChannelData({ ...newChannelData, tvgId: e.target.value })}
                                            className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-1">
                                            tvg-name <span className="text-gray-500">(opcional)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={newChannelData.tvgName}
                                            onChange={(e) => setNewChannelData({ ...newChannelData, tvgName: e.target.value })}
                                            className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-1">
                                            URL del Logo <span className="text-gray-500">(opcional)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={newChannelData.tvgLogo}
                                            onChange={(e) => setNewChannelData({ ...newChannelData, tvgLogo: e.target.value })}
                                            className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-white focus:ring-blue-500 focus:border-blue-500"
                                            placeholder="https://..."
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="flex gap-3 mt-6">
                            <button
                                onClick={handleCreateChannel}
                                className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-md transition-colors"
                            >
                                Crear Canal
                            </button>
                            <button
                                onClick={() => setShowCreateModal(false)}
                                className="flex-1 bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-4 rounded-md transition-colors"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Confirmar Eliminación */}
            {showDeleteModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-gray-800 rounded-lg p-8 max-w-md mx-4 border border-red-500">
                        <div className="text-center">
                            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 mb-4">
                                <Trash2 className="h-6 w-6 text-red-600" />
                            </div>
                            <h3 className="text-xl font-semibold text-white mb-4">
                                Vas a eliminar {selectedChannels.length} canal{selectedChannels.length !== 1 ? 'es' : ''}.
                            </h3>
                            <p className="text-gray-300 mb-6">¿Estás seguro?</p>
                            <div className="flex gap-3">
                                <button
                                    onClick={handleConfirmDelete}
                                    className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-md transition-colors"
                                >
                                    Sí, eliminar
                                </button>
                                <button
                                    onClick={() => setShowDeleteModal(false)}
                                    className="flex-1 bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-4 rounded-md transition-colors"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Tutorial de Ordenamiento */}
            {showTutorialModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-gray-800 rounded-lg p-8 max-w-2xl mx-4 border border-blue-500">
                        <h2 className="text-2xl font-bold text-white mb-6">¿Cómo ordenar los canales de mi lista?</h2>
                        
                        <div className="space-y-6 text-gray-300">
                            <div className="bg-gray-700 p-4 rounded-lg">
                                <h3 className="text-lg font-semibold text-blue-400 mb-2">1. Cambiar posición mediante número de orden</h3>
                                <p className="text-sm leading-relaxed">
                                    Haz doble clic en el número de orden asignado al canal y asígnale una nueva posición. 
                                    Si tienes varios canales seleccionados, los demás tomarán las siguientes posiciones a la nueva posición asignada.
                                </p>
                            </div>

                            <div className="bg-gray-700 p-4 rounded-lg">
                                <h3 className="text-lg font-semibold text-blue-400 mb-2">2. Arrastrar y soltar <span className="text-yellow-400 text-xs">(en pruebas)</span></h3>
                                <p className="text-sm leading-relaxed">
                                    Pulsa en los 6 puntitos a la izquierda del canal que quieres mover y arrástralo arriba o abajo hasta su nueva posición.
                                </p>
                            </div>

                            <div className="bg-gray-700 p-4 rounded-lg">
                                <h3 className="text-lg font-semibold text-blue-400 mb-2">3. Editar campos del canal</h3>
                                <p className="text-sm leading-relaxed">
                                    Puedes editar cada campo de un canal si haces doble clic sobre él (excepto el logo).
                                </p>
                            </div>
                        </div>

                        <div className="mt-8">
                            <button
                                onClick={() => setShowTutorialModal(false)}
                                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-md transition-colors"
                            >
                                Entendido
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default EditorTab;