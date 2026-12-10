import { useState } from 'react';

const defaultWidths = {
    select: 80,
    order: 70,
    status: 80,
    tvgId: 200,
    tvgName: 200,
    tvgLogo: 100,
    rating: 90,
    audioLanguages: 130,
    saveLogo: 50,
    groupTitle: 180,
    name: 250,
    director: 160,
    releaseDate: 130,
    genre: 140,
    streamingPlatform: 140,
    cast: 220,
    overview: 280,
    duration: 100,
    poster: 100,
    backdrop: 120,
    trailer: 220,
    url: 300,
    play: 60,
};

export const useColumnResizing = (initialWidths = defaultWidths) => {
    const [columnWidths, setColumnWidths] = useState(initialWidths);

    const handleResize = (key: string, newWidth: number) => {
        setColumnWidths(prev => ({ ...prev, [key]: newWidth }));
    };

    return { columnWidths, handleResize };
};
