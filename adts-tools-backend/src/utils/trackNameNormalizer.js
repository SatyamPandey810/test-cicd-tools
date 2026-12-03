const trackNameAliasMap = {
    'eight': 'eight',
    'english eight': 'eight',    
    'figure8': 'eight',
    'figure-8': 'eight',
    'figure 8': 'eight',

    // Reverse S variants
    'reverses': 'reverse s',
    'reverse-s': 'reverse s',
    'reverse_s': 'reverse s',
    'reverse s': 'reverse s',

    // Gradient variants
    'gradient': 'gradient',

    // Parallel parking variants
    'parallelparking': 'parallel parking',
    'parallel-parking': 'parallel parking',
    'parallel_parking': 'parallel parking',
    'parallel parking': 'parallel parking',

    // Serpentine variants
    'serpentine': 'serpentine',
};

export function normalizeTrackNameForQuery(input) {
    if (!input || typeof input !== 'string') return input;

    const cleaned = input.trim().toLowerCase().replace(/\s+/g, ' ');

    // Direct match
    if (trackNameAliasMap[cleaned]) {
        return trackNameAliasMap[cleaned];
    }

    const normalized = cleaned.replace(/[\s_-]+/g, '');
    for (const [key, value] of Object.entries(trackNameAliasMap)) {
        const keyNormalized = key.toLowerCase().replace(/[\s_-]+/g, '');  
        if (keyNormalized === normalized) {
            return value;
        }
    }
    return cleaned;
}