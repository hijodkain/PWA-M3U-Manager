import React, { useRef, useEffect, useState } from 'react';
import { useSortable, defaultAnimateLayoutChanges } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Globe, Save } from 'lucide-react';
import { useAppMode } from './AppModeContext';
import EditableCell from './EditableCell';
import { Channel } from './index';

export type EditorColumnKey =
    | 'status'
    | 'tvgId'
    | 'tvgName'
    | 'tvgLogo'
    | 'rating'
    | 'audioLanguages'
    | 'saveLogo'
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
    | 'url'
    | 'play';

type ColumnKey = EditorColumnKey;

const ImageUrlCell: React.FC<{
    value: string;
    emptyLabel: string;
    alt: string;
    title: string;
    onSave: (val: string) => void;
}> = ({ value, emptyLabel, alt, title, onSave }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
    }, [value]);

    return (
        <div
            className="px-2 py-2 text-center flex items-center justify-center overflow-hidden h-full"
            onDoubleClick={() => setIsEditing(true)}
            title={value ? `${title} (${value})` : title}
        >
            {isEditing ? (
                <input
                    type="text"
                    defaultValue={value}
                    autoFocus
                    onBlur={(e) => {
                        onSave(e.target.value);
                        setIsEditing(false);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            onSave(e.currentTarget.value);
                            setIsEditing(false);
                        }
                        if (e.key === 'Escape') {
                            setIsEditing(false);
                        }
                    }}
                    className="w-full text-xs bg-gray-900 text-white border border-blue-500 rounded px-1 py-0.5"
                    onClick={(e) => e.stopPropagation()}
                />
            ) : value && !imgError ? (
                <img
                    src={value}
                    alt={alt}
                    className="h-8 w-auto object-contain rounded-sm cursor-pointer hover:opacity-80 transition-opacity"
                    onError={() => setImgError(true)}
                />
            ) : (
                <span className="text-gray-500 text-xs cursor-text select-text">{emptyLabel}</span>
            )}
        </div>
    );
};

// Celda con marquee al pasar el ratón, solo si el texto realmente desborda su ancho.
// Definida fuera de SortableChannelRow para no perder el estado de edición en cada re-render de la fila.
const MarqueeCell: React.FC<{ value: string; onSave: (val: string) => void; suggestionsList?: string[] }> = ({ value, onSave, suggestionsList }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const textRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = textRef.current;
        if (!el) return;

        const checkOverflow = () => setIsOverflowing(el.scrollWidth > el.clientWidth + 1);
        checkOverflow();

        const observer = new ResizeObserver(checkOverflow);
        observer.observe(el);
        return () => observer.disconnect();
    }, [value]);

    return (
        <div className="w-full overflow-hidden group relative" title={value || 'Doble clic para editar'}>
            <div ref={textRef} className="w-full truncate group-hover:overflow-visible">
                <div className={`w-full ${isOverflowing && !isEditing ? 'group-hover:animate-marquee' : ''}`}>
                    <EditableCell
                        value={value}
                        onSave={onSave}
                        className="w-full"
                        suggestions={suggestionsList}
                        onEditingChange={setIsEditing}
                    />
                </div>
            </div>
        </div>
    );
};

interface SortableChannelRowProps {
    id: string;
    channel: Channel;
    onOrderChange: (id: string, order: string) => void;
    onUpdate: (id: string, field: keyof Channel, value: any) => void;
    selectedChannels: string[];
    toggleChannelSelection: (id: string, isShiftClick: boolean) => void;
    statusIndicator: React.ReactNode;
    style?: React.CSSProperties;
    measureRef?: (node: HTMLElement | null) => void;
    isOverlay?: boolean;
    gridTemplateColumns: string;
    visibleColumns: Record<ColumnKey, boolean>;
    relativeOrder?: number;
    suggestions?: {
        groupTitle?: string[];
        // Add more suggestion types later if needed
    };
    onPlayWebClick?: (url: string) => void;
    onSaveLogo?: (channel: Channel) => void;
}

const SortableChannelRow: React.FC<SortableChannelRowProps> = ({
    channel,
    onOrderChange,
    onUpdate,
    selectedChannels,
    toggleChannelSelection,
    statusIndicator,
    style: virtualizerStyle,
    measureRef,
    isOverlay,
    gridTemplateColumns,
    visibleColumns,
    relativeOrder,
    suggestions,
    onPlayWebClick,
    onSaveLogo,
}) => {
    const { isSencillo } = useAppMode();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: channel.id,
        disabled: isOverlay,
        animateLayoutChanges: (args) => defaultAnimateLayoutChanges({ ...args, wasDragging: true }),
    });

    const combinedRef = (node: HTMLElement | null) => {
        setNodeRef(node);
        if (measureRef) measureRef(node);
    };

    const dndKitTransform = transform ? CSS.Transform.toString(transform) : undefined;

    // Fix for "disappearing items":
    // Combine virtualizer style (positioning) with dnd-kit style (transform).
    // If we used translateY in virtualizerStyle, dndKitTransform would overwrite it.
    // Now EditorTab passes 'top' instead of 'transform' for virtualization, so we can use transform safely.
    // Also ensuring zIndex management is correct.

    const style: React.CSSProperties = {
        ...virtualizerStyle,
        transform: dndKitTransform && !isOverlay ? dndKitTransform : virtualizerStyle?.transform,
        transition: isDragging ? transition : undefined,
        opacity: isDragging && !isOverlay ? 0.3 : 1, // Slight visibility for the placeholder
        zIndex: isDragging && !isOverlay ? 1 : 'auto',
        display: 'grid',
        gridTemplateColumns: gridTemplateColumns,
        alignItems: 'center',
        // Visual indicator that this is the placeholder space
        border: isDragging && !isOverlay ? '1px dashed #4b5563' : undefined,
    };

    const rowListeners = isOverlay ? {} : listeners;
    const isSelected = selectedChannels.includes(channel.id);

    const isColumnVisible = (key: ColumnKey) => {
        if (isSencillo && (key === 'status' || key === 'tvgId' || key === 'tvgName' || key === 'url')) {
            return false;
        }
        return visibleColumns[key];
    };

    // State for local editing of Logo
    const [isEditingLogo, setIsEditingLogo] = React.useState(false);
    const [logoError, setLogoError] = React.useState(false);

    // Reiniciar el error si cambia la URL del canal
    useEffect(() => {
        setLogoError(false);
    }, [channel.tvgLogo]);

    return (
        <div 
            ref={combinedRef} 
            style={style} 
            className={`transition-colors border-b border-gray-700 ${isSelected ? 'bg-blue-900/50' : 'bg-gray-800'} ${!isOverlay ? 'hover:bg-gray-700' : ''}`}
        >
            {/* Handle & Checkbox */}
            <div className="flex items-center justify-center space-x-2 px-2 py-2">
                <div {...attributes} {...rowListeners} className={`${isOverlay ? '' : 'cursor-grab touch-none'} p-1 text-gray-400`}>
                     <GripVertical size={16} />
                 </div>
                <input
                    type="checkbox"
                    checked={isSelected}
                    onClick={(e: React.MouseEvent<HTMLInputElement>) => toggleChannelSelection(channel.id, e.shiftKey)}
                    onChange={() => {}}
                    className="form-checkbox h-4 w-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 cursor-pointer"
                />
            </div>

            {/* Order */}
            <div className="px-2 py-2 text-center text-sm text-gray-300">
                {relativeOrder !== undefined ? (
                    <span className="text-xs text-blue-300 font-medium" title={`Posición real: ${channel.order}`}>{relativeOrder}</span>
                ) : (
                    <EditableCell value={channel.order.toString()} onSave={(val) => onOrderChange(channel.id, val)} />
                )}
            </div>

            {/* Status (Pro only) */}
            {isColumnVisible('status') && (
                <div className="px-2 py-2 text-center flex items-center justify-center">
                    {statusIndicator}
                </div>
            )}

            {/* TvgID (Pro only) */}
            {isColumnVisible('tvgId') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.tvgId || ''} onSave={(val) => onUpdate(channel.id, 'tvgId', val)} />
                </div>
            )}

             {/* TvgName (Pro only) */}
            {isColumnVisible('tvgName') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.tvgName || ''} onSave={(val) => onUpdate(channel.id, 'tvgName', val)} />
                </div>
            )}

            {/* Logo */}
            {isColumnVisible('tvgLogo') && (
                <div 
                    className="px-2 py-2 text-center flex items-center justify-center overflow-hidden h-full"
                    onDoubleClick={() => setIsEditingLogo(true)}
                    title="Doble clic para editar URL del logo"
                >
                     {isEditingLogo ? (
                        <input 
                            type="text" 
                            defaultValue={channel.tvgLogo}
                            autoFocus
                            onBlur={(e) => {
                                onUpdate(channel.id, 'tvgLogo', e.target.value);
                                setIsEditingLogo(false);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    onUpdate(channel.id, 'tvgLogo', e.currentTarget.value);
                                    setIsEditingLogo(false);
                                }
                                if (e.key === 'Escape') {
                                    setIsEditingLogo(false);
                                }
                            }}
                            className="w-full text-xs bg-gray-900 text-white border border-blue-500 rounded px-1 py-0.5"
                            onClick={(e) => e.stopPropagation()}
                        />
                     ) : (channel.tvgLogo && !logoError) ? (
                        <img
                            src={channel.tvgLogo}
                            alt="logo"
                            className="h-8 w-auto object-contain rounded-sm cursor-pointer hover:opacity-80 transition-opacity"
                            onError={() => setLogoError(true)}
                        />
                    ) : (
                        <span className="text-gray-500 text-xs cursor-text select-text">Sin Logo</span>
                    )}
                </div>
            )}

            {/* Rating */}
            {isColumnVisible('rating') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.rating || ''} onSave={(val) => onUpdate(channel.id, 'rating', val)} />
                </div>
            )}

            {/* Idiomas de audio (tvg-audio) */}
            {isColumnVisible('audioLanguages') && (
                <div className="px-2 py-2 text-sm text-emerald-300 overflow-hidden">
                    <MarqueeCell value={channel.audioLanguages || ''} onSave={(val) => onUpdate(channel.id, 'audioLanguages', val)} />
                </div>
            )}

            {/* Guardar Logo en Dropbox (solo Pro) */}
            {!isSencillo && isColumnVisible('saveLogo') && (
                <div className="px-1 py-2 flex items-center justify-center">
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            if (onSaveLogo) onSaveLogo(channel);
                        }}
                        disabled={!channel.tvgLogo}
                        className="bg-green-900/60 hover:bg-green-800 disabled:opacity-30 disabled:cursor-not-allowed text-green-300 p-1.5 rounded-full transition-colors"
                        title={channel.tvgLogo ? 'Guardar logo en Dropbox' : 'Este canal no tiene logo'}
                    >
                        <Save size={14} />
                    </button>
                </div>
            )}

            {/* Group */}
            {isColumnVisible('groupTitle') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                     <MarqueeCell 
                        value={channel.groupTitle || ''} 
                        onSave={(val) => onUpdate(channel.id, 'groupTitle', val)} 
                        suggestionsList={suggestions?.groupTitle}
                    />
                </div>
            )}

             {/* Name */}
            {isColumnVisible('name') && (
                <div className="px-2 py-2 text-sm text-white font-medium overflow-hidden">
                     <MarqueeCell value={channel.name} onSave={(val) => onUpdate(channel.id, 'name', val)} />
                </div>
            )}

            {/* Director */}
            {isColumnVisible('director') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.director || ''} onSave={(val) => onUpdate(channel.id, 'director', val)} />
                </div>
            )}

            {/* Fecha de estreno */}
            {isColumnVisible('releaseDate') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.releaseDate || ''} onSave={(val) => onUpdate(channel.id, 'releaseDate', val)} />
                </div>
            )}

            {/* Género */}
            {isColumnVisible('genre') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.genre || ''} onSave={(val) => onUpdate(channel.id, 'genre', val)} />
                </div>
            )}

            {/* Plataforma */}
            {isColumnVisible('streamingPlatform') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.streamingPlatform || ''} onSave={(val) => onUpdate(channel.id, 'streamingPlatform', val)} />
                </div>
            )}

            {/* Reparto */}
            {isColumnVisible('cast') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.cast || ''} onSave={(val) => onUpdate(channel.id, 'cast', val)} />
                </div>
            )}

            {/* Sinopsis */}
            {isColumnVisible('overview') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.overview || ''} onSave={(val) => onUpdate(channel.id, 'overview', val)} />
                </div>
            )}

            {/* Duración */}
            {isColumnVisible('duration') && (
                <div className="px-2 py-2 text-sm text-gray-300 overflow-hidden">
                    <MarqueeCell value={channel.duration || ''} onSave={(val) => onUpdate(channel.id, 'duration', val)} />
                </div>
            )}

            {/* Póster */}
            {isColumnVisible('poster') && (
                <ImageUrlCell
                    value={channel.poster || ''}
                    emptyLabel="Sin póster"
                    alt="póster"
                    title="Doble clic para editar URL del póster"
                    onSave={(val) => onUpdate(channel.id, 'poster', val)}
                />
            )}

            {/* Imagen de fondo */}
            {isColumnVisible('backdrop') && (
                <ImageUrlCell
                    value={channel.backdrop || ''}
                    emptyLabel="Sin fondo"
                    alt="fondo"
                    title="Doble clic para editar URL de la imagen de fondo"
                    onSave={(val) => onUpdate(channel.id, 'backdrop', val)}
                />
            )}

            {/* Tráiler */}
            {isColumnVisible('trailer') && (
                <div className="px-2 py-2 text-sm text-blue-300 overflow-hidden">
                    <MarqueeCell value={channel.trailer || ''} onSave={(val) => onUpdate(channel.id, 'trailer', val)} />
                </div>
            )}

             {/* URL (Pro only) */}
            {isColumnVisible('url') && (
                <div className="px-2 py-2 text-sm text-gray-400 overflow-hidden">
                     <MarqueeCell value={channel.url} onSave={(val) => onUpdate(channel.id, 'url', val)} />
                </div>
            )}

            {/* Probar: abrir stream en reproductor web (modal inline) */}
            {isColumnVisible('play') && (
                <div className="px-2 py-2 flex items-center justify-center">
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            if (channel.url) {
                                if (onPlayWebClick) {
                                    onPlayWebClick(channel.url);
                                } else {
                                    window.open('/player.html?url=' + encodeURIComponent(channel.url), '_blank', 'noopener,noreferrer');
                                }
                            }
                        }}
                        disabled={!channel.url}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white p-1.5 rounded-full transition-colors"
                        title="Probar stream en el reproductor"
                    >
                        <Globe size={14} />
                    </button>
                </div>
            )}
        </div>
    );
};

export default SortableChannelRow;
