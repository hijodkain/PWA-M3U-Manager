import React, { useMemo, useRef, useState } from 'react';
import {
    Tv,
    Film,
    Clapperboard,
    Search,
    CheckSquare,
    Square,
    Sparkles,
    Cloud,
    Database,
    Download,
    RefreshCw,
    X,
    Radio,
    Check,
    AlertTriangle,
} from 'lucide-react';
import {
    XtreamCatalog,
    XtreamCategory,
    XtreamCategoryType,
    XtreamExtractionProgress,
    XtreamExtractionResult,
    extractXtreamSelection,
} from './utils/xtreamClient';

interface XtreamExtractorPanelProps {
    catalog: XtreamCatalog;
    listName: string;
    onListNameChange: (name: string) => void;
    mode: 'load' | 'add-repair';
    tmdbApiKey: string;
    hasDropbox: boolean;
    onOpenInEditor: (result: XtreamExtractionResult, listName: string) => void;
    onUploadToDropbox?: (result: XtreamExtractionResult, listName: string) => Promise<void>;
    onSaveLocally?: (result: XtreamExtractionResult, listName: string) => void;
    onAddEpgSource?: (name: string, epgUrl: string) => void;
    onFallbackToM3U: () => void;
    onCancel: () => void;
}

const XtreamExtractorPanel: React.FC<XtreamExtractorPanelProps> = ({
    catalog,
    listName,
    onListNameChange,
    mode,
    tmdbApiKey,
    hasDropbox,
    onOpenInEditor,
    onUploadToDropbox,
    onSaveLocally,
    onAddEpgSource,
    onFallbackToM3U,
    onCancel,
}) => {
    const [activeType, setActiveType] = useState<XtreamCategoryType>(() => {
        if (catalog.vodCategories.length > 0) return 'vod';
        if (catalog.seriesCategories.length > 0) return 'series';
        return 'live';
    });
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const [fetchVodDetails, setFetchVodDetails] = useState(false);
    const [enrichWithTmdb, setEnrichWithTmdb] = useState(Boolean(tmdbApiKey.trim()));
    const [isExtracting, setIsExtracting] = useState(false);
    const [progress, setProgress] = useState<XtreamExtractionProgress | null>(null);
    const [extractError, setExtractError] = useState('');
    const [epgSaved, setEpgSaved] = useState(false);

    const abortRef = useRef<AbortController | null>(null);

    const allCategories = useMemo(
        () => [...catalog.liveCategories, ...catalog.vodCategories, ...catalog.seriesCategories],
        [catalog]
    );

    const currentCategories = useMemo(() => {
        const list =
            activeType === 'live'
                ? catalog.liveCategories
                : activeType === 'vod'
                    ? catalog.vodCategories
                    : catalog.seriesCategories;
        const q = searchTerm.trim().toLowerCase();
        if (!q) return list;
        return list.filter((c) => c.name.toLowerCase().includes(q));
    }, [activeType, catalog, searchTerm]);

    const selectedByType = useMemo(() => {
        let live = 0;
        let vod = 0;
        let series = 0;
        selectedKeys.forEach((key) => {
            if (key.startsWith('live:')) live++;
            else if (key.startsWith('vod:')) vod++;
            else if (key.startsWith('series:')) series++;
        });
        return { live, vod, series, total: live + vod + series };
    }, [selectedKeys]);

    const toggleCategory = (cat: XtreamCategory) => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            if (next.has(cat.key)) next.delete(cat.key);
            else next.add(cat.key);
            return next;
        });
    };

    const selectAllCurrent = () => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            currentCategories.forEach((c) => next.add(c.key));
            return next;
        });
    };

    const clearCurrent = () => {
        setSelectedKeys((prev) => {
            const next = new Set(prev);
            currentCategories.forEach((c) => next.delete(c.key));
            return next;
        });
    };

    const runExtraction = async (action: 'editor' | 'dropbox' | 'local') => {
        const chosen = allCategories.filter((c) => selectedKeys.has(c.key));
        if (chosen.length === 0) {
            setExtractError('Selecciona al menos una categoría para extraer.');
            return;
        }

        setExtractError('');
        setIsExtracting(true);
        setProgress({ phase: 'Iniciando extracción Xtream...', processed: 0, total: chosen.length, extractedCount: 0 });

        const controller = new AbortController();
        abortRef.current = controller;

        try {
            const result = await extractXtreamSelection(
                catalog.credentials,
                chosen,
                {
                    fetchVodDetails,
                    enrichWithTmdb: Boolean(enrichWithTmdb && tmdbApiKey.trim()),
                    tmdbApiKey: tmdbApiKey.trim(),
                    includeYearInMovieName: true,
                },
                (p) => setProgress(p),
                controller.signal
            );

            if (result.channels.length === 0) {
                setExtractError('No se encontraron canales o episodios en las categorías seleccionadas.');
                return;
            }

            const finalName = listName.trim() || catalog.credentials.suggestedName;

            if (action === 'editor') {
                onOpenInEditor(result, finalName);
            } else if (action === 'dropbox' && onUploadToDropbox) {
                setProgress({
                    phase: 'Subiendo lista enriquecida a Dropbox...',
                    processed: 1,
                    total: 1,
                    extractedCount: result.channels.length,
                });
                await onUploadToDropbox(result, finalName);
            } else if (action === 'local' && onSaveLocally) {
                onSaveLocally(result, finalName);
            }
        } catch (err: any) {
            if (err?.name === 'AbortError') {
                setExtractError('Extracción cancelada.');
            } else {
                setExtractError(err instanceof Error ? err.message : 'Error durante la extracción Xtream.');
            }
        } finally {
            setIsExtracting(false);
            setProgress(null);
            abortRef.current = null;
        }
    };

    const handleCancelExtraction = () => {
        if (abortRef.current) {
            abortRef.current.abort();
        }
    };

    const progressPercent =
        progress && progress.total > 0
            ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
            : 0;

    return (
        <div className="bg-gray-800 rounded-xl p-4 sm:p-6 border border-emerald-700/50 shadow-xl space-y-5 animate-fadeIn">
            {/* Header & Account Info */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-700 pb-4">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 rounded">
                            Xtream API
                        </span>
                        <h3 className="text-lg font-bold text-white">Extracción Inteligente</h3>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                        Servidor: <span className="text-gray-200">{catalog.credentials.host}</span>
                        {' · '}Estado: <span className="text-emerald-400 font-medium">{catalog.account.status}</span>
                        {catalog.account.expDate ? ` · Caduca: ${catalog.account.expDate}` : ''}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        value={listName}
                        onChange={(e) => onListNameChange(e.target.value)}
                        disabled={isExtracting}
                        placeholder="Nombre de la lista"
                        className="bg-gray-900 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-white focus:ring-emerald-500 focus:border-emerald-500 w-44 sm:w-52"
                    />
                    <button
                        onClick={onCancel}
                        disabled={isExtracting}
                        className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-gray-700 disabled:opacity-40"
                        title="Cerrar"
                    >
                        <X size={18} />
                    </button>
                </div>
            </div>

            {/* EPG Status Banner */}
            {catalog.epgAvailable ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-blue-900/20 border border-blue-700/40 rounded-lg px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 text-blue-300">
                        <Radio size={15} className="shrink-0" />
                        <span>Este servidor ofrece una guía EPG activa (`xmltv.php`) para TV en directo.</span>
                    </div>
                    {onAddEpgSource && (
                        <button
                            onClick={() => {
                                onAddEpgSource(`EPG ${catalog.credentials.host}`, catalog.credentials.epgUrl);
                                setEpgSaved(true);
                            }}
                            disabled={epgSaved}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:bg-green-700 text-white font-medium flex items-center gap-1 shrink-0"
                        >
                            {epgSaved ? <Check size={13} /> : <Radio size={13} />}
                            {epgSaved ? 'Guardado en Fuentes EPG' : 'Añadir a Fuentes EPG'}
                        </button>
                    )}
                </div>
            ) : (
                <div className="flex items-center gap-2 bg-gray-900/60 border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-400">
                    <Radio size={14} className="shrink-0 text-gray-500" />
                    <span>El enlace `xmltv.php` de este servidor no contiene canales EPG (puedes asignar EPG externa en la pestaña EPG).</span>
                </div>
            )}

            {/* Category Type Tabs */}
            <div className="grid grid-cols-3 gap-2">
                <button
                    onClick={() => setActiveType('vod')}
                    disabled={isExtracting}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                        activeType === 'vod'
                            ? 'bg-purple-600/20 border-purple-500 text-purple-200'
                            : 'bg-gray-900 border-gray-700 text-gray-400 hover:text-white'
                    }`}
                >
                    <Film size={15} />
                    <span>Películas ({catalog.vodCategories.length})</span>
                    {selectedByType.vod > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-purple-600 text-white">
                            {selectedByType.vod}
                        </span>
                    )}
                </button>
                <button
                    onClick={() => setActiveType('series')}
                    disabled={isExtracting}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                        activeType === 'series'
                            ? 'bg-amber-600/20 border-amber-500 text-amber-200'
                            : 'bg-gray-900 border-gray-700 text-gray-400 hover:text-white'
                    }`}
                >
                    <Clapperboard size={15} />
                    <span>Series ({catalog.seriesCategories.length})</span>
                    {selectedByType.series > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-amber-600 text-white">
                            {selectedByType.series}
                        </span>
                    )}
                </button>
                <button
                    onClick={() => setActiveType('live')}
                    disabled={isExtracting}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                        activeType === 'live'
                            ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                            : 'bg-gray-900 border-gray-700 text-gray-400 hover:text-white'
                    }`}
                >
                    <Tv size={15} />
                    <span>Directo ({catalog.liveCategories.length})</span>
                    {selectedByType.live > 0 && (
                        <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-blue-600 text-white">
                            {selectedByType.live}
                        </span>
                    )}
                </button>
            </div>

            {/* Search & Quick Select */}
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        disabled={isExtracting}
                        placeholder="Filtrar categorías..."
                        className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-8 pr-3 py-1.5 text-sm text-white focus:border-emerald-500 outline-none"
                    />
                </div>
                <div className="flex items-center gap-3 text-xs">
                    <span className="text-gray-400">
                        Seleccionadas: <strong className="text-white">{selectedByType.total}</strong>
                    </span>
                    <button onClick={selectAllCurrent} disabled={isExtracting} className="text-blue-400 hover:text-blue-300">
                        Todas
                    </button>
                    <button onClick={clearCurrent} disabled={isExtracting} className="text-gray-400 hover:text-gray-200">
                        Ninguna
                    </button>
                </div>
            </div>

            {/* Category Grid */}
            <div className="max-h-56 overflow-y-auto bg-gray-900 rounded-lg p-3 border border-gray-700 grid grid-cols-1 sm:grid-cols-2 gap-1.5 custom-scrollbar">
                {currentCategories.length === 0 ? (
                    <div className="col-span-full text-center py-6 text-xs text-gray-500">
                        No hay categorías que coincidan con el filtro.
                    </div>
                ) : (
                    currentCategories.map((cat) => {
                        const checked = selectedKeys.has(cat.key);
                        return (
                            <div
                                key={cat.key}
                                onClick={() => !isExtracting && toggleCategory(cat)}
                                className={`flex items-center gap-2 p-2 rounded cursor-pointer transition-colors ${
                                    checked
                                        ? 'bg-emerald-900/30 border border-emerald-500/40'
                                        : 'hover:bg-gray-800 border border-transparent'
                                }`}
                            >
                                {checked ? (
                                    <CheckSquare size={15} className="text-emerald-400 shrink-0" />
                                ) : (
                                    <Square size={15} className="text-gray-600 shrink-0" />
                                )}
                                <span className={`text-xs sm:text-sm truncate ${checked ? 'text-white font-medium' : 'text-gray-400'}`}>
                                    {cat.name}
                                </span>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Extraction Options */}
            <div className="bg-gray-900/70 rounded-lg p-3 border border-gray-700 space-y-2.5">
                <label className={`flex items-start gap-2.5 select-none ${tmdbApiKey.trim() ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                    <input
                        type="checkbox"
                        checked={Boolean(enrichWithTmdb && tmdbApiKey.trim())}
                        onChange={(e) => setEnrichWithTmdb(e.target.checked)}
                        disabled={isExtracting || !tmdbApiKey.trim()}
                        className="mt-0.5 accent-emerald-500 w-4 h-4"
                    />
                    <div className="text-xs">
                        <span className="text-gray-200 font-medium flex items-center gap-1">
                            <Sparkles size={13} className="text-amber-400" />
                            TMDB ID, nombre y póster en español directo vía TMDB (Rápido)
                        </span>
                        <p className="text-gray-500">
                            {tmdbApiKey.trim()
                                ? 'Consulta TMDB en paralelo desde el navegador usando título + año + validación por carátula, sin saturar el servidor IPTV.'
                                : 'Configura tu API Key de TMDB en Ajustes para activarlo (sin ella se usan los títulos y carátulas de Xtream).'}
                        </p>
                    </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={fetchVodDetails}
                        onChange={(e) => setFetchVodDetails(e.target.checked)}
                        disabled={isExtracting}
                        className="mt-0.5 accent-emerald-500 w-4 h-4"
                    />
                    <div className="text-xs">
                        <span className="text-gray-300 font-medium">
                            Consultar `get_vod_info` en el servidor IPTV <span className="text-amber-400/90">(lento · opcional)</span>
                        </span>
                        <p className="text-gray-500">
                            Solo necesario si no tienes API Key de TMDB y quieres leer `tmdb_id` / pistas `ffprobe` directamente del servidor (1 petición extra por película).
                        </p>
                    </div>
                </label>
            </div>

            {/* Progress Bar */}
            {isExtracting && progress && (
                <div className="bg-gray-900 rounded-lg p-3 border border-emerald-700/50 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                        <span className="text-emerald-300 font-medium flex items-center gap-2">
                            <RefreshCw size={14} className="animate-spin" />
                            {progress.phase}
                        </span>
                        <span className="text-gray-400">
                            {progressPercent}% · {progress.extractedCount} elementos
                        </span>
                    </div>
                    <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-emerald-500 transition-all duration-200"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>
                    <div className="flex justify-end">
                        <button
                            onClick={handleCancelExtraction}
                            className="text-xs text-red-400 hover:text-red-300 underline"
                        >
                            Cancelar extracción
                        </button>
                    </div>
                </div>
            )}

            {/* Error */}
            {extractError && (
                <div className="p-2.5 bg-red-900/30 border border-red-800/50 rounded-lg text-red-300 text-xs flex items-center gap-2">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>{extractError}</span>
                </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2.5 border-t border-gray-700 pt-4">
                {mode === 'load' ? (
                    <button
                        onClick={() => runExtraction('editor')}
                        disabled={isExtracting || selectedByType.total === 0}
                        className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-600 text-white py-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 shadow-lg"
                    >
                        {isExtracting ? <RefreshCw size={16} className="animate-spin" /> : <Download size={16} />}
                        Extraer selección y abrir en el Editor ({selectedByType.total} cat.)
                    </button>
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {hasDropbox && onUploadToDropbox && (
                                <button
                                    onClick={() => runExtraction('dropbox')}
                                    disabled={isExtracting || selectedByType.total === 0}
                                    className="bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600 text-white py-2.5 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2"
                                >
                                    <Cloud size={16} />
                                    Extraer y Subir a Dropbox
                                </button>
                            )}
                            {onSaveLocally && (
                                <button
                                    onClick={() => runExtraction('local')}
                                    disabled={isExtracting || selectedByType.total === 0}
                                    className="bg-gray-700 hover:bg-gray-600 disabled:bg-gray-700/50 text-white py-2.5 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2"
                                >
                                    <Database size={16} />
                                    Extraer y Guardar en Local
                                </button>
                            )}
                        </div>
                        <button
                            onClick={() => runExtraction('editor')}
                            disabled={isExtracting || selectedByType.total === 0}
                            className="w-full bg-emerald-700/80 hover:bg-emerald-600 disabled:bg-gray-700/50 text-white py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2"
                        >
                            <Download size={15} />
                            Extraer y abrir directamente en el Editor
                        </button>
                    </>
                )}

                <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                        onClick={onFallbackToM3U}
                        disabled={isExtracting}
                        className="text-gray-400 hover:text-blue-300 underline disabled:opacity-40"
                    >
                        Usar descarga M3U clásica (`get.php`)
                    </button>
                    <button
                        onClick={onCancel}
                        disabled={isExtracting}
                        className="text-gray-500 hover:text-white disabled:opacity-40"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
        </div>
    );
};

export default XtreamExtractorPanel;
